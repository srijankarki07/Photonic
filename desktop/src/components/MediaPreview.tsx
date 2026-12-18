import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

// A fast fling can cross thousands of files. Only start decoding previews
// that survive a short pause, and remove queued entries when their tiles leave.
const pending = new Set<() => Promise<void>>();
let active = 0;

function drain() {
  for (const run of pending) {
    if (active >= 2) break;
    pending.delete(run);
    active++;
    void run().finally(() => {
      active--;
      drain();
    });
  }
}

export function MediaPreview({
  path,
  className,
}: {
  path: string;
  className: string;
}) {
  const [image, setImage] = useState<{ path: string; src: string } | null>(
    null,
  );
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return;
    let disposed = false;
    const load = async () => {
      try {
        const src = await invoke<string | null>("media_thumbnail", { path });
        if (src && !disposed) setImage({ path, src });
      } catch {
        // The file may have moved or the format may lack a decoder.
      }
    };
    const timer = window.setTimeout(() => {
      pending.add(load);
      drain();
    }, 60);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      pending.delete(load);
    };
  }, [path]);

  if (image?.path !== path) return null;
  return (
    <img
      src={image.src}
      alt=""
      decoding="async"
      className={className}
      onError={() => setImage(null)}
    />
  );
}
