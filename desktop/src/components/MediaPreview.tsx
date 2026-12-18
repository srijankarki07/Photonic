import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

// Keep only small, recently used data URLs. Never store previews on disk.
const cache = new Map<string, string>();
let characters = 0;
function forget(key: string) {
  characters -= cache.get(key)?.length ?? 0;
  cache.delete(key);
}

function remember(key: string, src: string) {
  forget(key);
  cache.set(key, src);
  characters += src.length;
  while (cache.size > 192 || characters > 8 * 1024 * 1024) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    forget(oldest);
  }
}

type Listener = (src: string | null) => void;
type Request = { path: string; listeners: Set<Listener> };
const queued = new Map<string, Request>();
const active = new Map<string, Request>();

function drain() {
  for (const [key, request] of queued) {
    if (active.size >= 2) break;
    queued.delete(key);
    active.set(key, request);
    void decode(key, request);
  }
}

async function decode(key: string, request: Request) {
  let src: string | null = null;
  for (let attempt = 0; attempt < 2 && request.listeners.size; attempt++) {
    try {
      src = await invoke<string | null>("media_thumbnail", {
        path: request.path,
      });
      if (src) remember(key, src);
      break;
    } catch {
      // Retry a transient IPC error once while the tile is still mounted.
      if (!attempt)
        await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
  }
  active.delete(key);
  for (const listener of request.listeners) listener(src);
  drain();
}

export function MediaPreview({
  path,
  size,
  mtime,
  className,
}: {
  path: string;
  size?: number;
  mtime?: number;
  className: string;
}) {
  const key = JSON.stringify([path, size, mtime]);
  const [image, setImage] = useState<{ key: string; src: string | null }>(
    () => ({ key, src: cache.get(key) ?? null }),
  );

  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    const show = (src: string | null) => setImage({ key, src });
    let request: Request | undefined;
    const subscribe = () => {
      const cached = cache.get(key);
      if (cached) {
        remember(key, cached);
        show(cached);
        return;
      }
      request = active.get(key) ?? queued.get(key);
      if (!request) {
        request = { path, listeners: new Set() };
        queued.set(key, request);
      }
      request.listeners.add(show);
      drain();
    };
    // Skip tiles crossed during a fling. Reattach immediately on a cache hit
    // or while the native worker is still decoding this file.
    const timer =
      cache.has(key) || active.has(key)
        ? subscribe()
        : window.setTimeout(subscribe, 60);
    return () => {
      if (typeof timer === "number") window.clearTimeout(timer);
      request?.listeners.delete(show);
      if (request && !request.listeners.size && queued.get(key) === request) {
        queued.delete(key);
      }
    };
  }, [key, path]);

  if (image.key !== key || !image.src) return null;
  return (
    <img
      src={image.src}
      alt=""
      decoding="async"
      className={className}
      onError={() => {
        forget(key);
        setImage({ key, src: null });
      }}
    />
  );
}
