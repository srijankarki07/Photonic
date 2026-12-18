import { useDeferredValue, useMemo, useState } from "react";
import {
  ArrowLeft,
  Folder,
  FolderOpen,
  Plus,
  Search,
  Undo2,
  X,
} from "lucide-react";
import { Button, ErrorNotice } from "../components/ui";
import { Disclosure } from "../components/Disclosure";
import { MediaFiles } from "../components/MediaFiles";
import type { EngineError, ScanResult } from "../lib/engine/types";
import type { AuthState } from "../lib/engine/useAuth";
import { formatBytes, formatCount, shortenPath } from "../lib/format";
import { skipReason } from "../lib/messages";
import { isAuthExpired } from "../lib/authExpiry";

export type Destination = {
  policy: "timeline" | "per_job" | "per_folder";
  name: string;
};

export function Review({
  selection,
  destination,
  onDestination,
  folders,
  removedCount,
  onRemove,
  onCancel,
  onUndo,
  selectionLabel,
  scan,
  scanning,
  error,
  auth,
  uploading,
  onChooseFolder,
  onChooseFiles,
  onRetry,
  onBack,
  onConnect,
  onUpload,
}: {
  selection: string[];
  destination: Destination;
  onDestination: (next: Destination) => void;
  folders: string[];
  removedCount: number;
  onRemove: (path: string) => void;
  onCancel: () => void;
  onUndo: () => void;
  selectionLabel: string;
  scan: ScanResult | null;
  scanning: boolean;
  error: EngineError | null;
  auth: AuthState;
  uploading: boolean;
  onChooseFolder: () => void;
  onChooseFiles: () => void;
  onRetry: () => void;
  onBack: () => void;
  onConnect: () => void;
  onUpload: (
    policy: Destination["policy"],
    albumName: string | null,
  ) => Promise<boolean>;
}) {
  const [folderLimit, setFolderLimit] = useState(4);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const { policy: albumPolicy, name: albumName } = destination;
  const expired = isAuthExpired(auth.status);
  const connected = Boolean(auth.status?.connected) && !expired;
  const defaultAlbumName =
    folders.length === 1 && selection.length === 1
      ? (folders[0].split("/").filter(Boolean).pop() ?? "")
      : "Photonic selection";

  const filtered = useMemo(() => {
    const files = scan?.files ?? [];
    const needle = deferredQuery.trim().toLowerCase();
    if (!needle) return files;
    return files.filter((file) => file.path.toLowerCase().includes(needle));
  }, [scan, deferredQuery]);

  const photos = useMemo(
    () => scan?.files.filter((file) => file.mediaType === "image").length ?? 0,
    [scan],
  );
  const videos = (scan?.files.length ?? 0) - photos;
  const warningCount = (scan?.skippedCount ?? 0) + (scan?.warnings.length ?? 0);

  const items = scan?.mediaCount ?? 0;
  const count = `${formatCount(items)} ${items === 1 ? "item" : "items"}`;
  const cancel = (
    <Button onClick={onCancel} disabled={uploading}>
      Cancel
    </Button>
  );

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col px-8 pt-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          disabled={uploading}
          onClick={onBack}
          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-[6px] text-[13px] font-medium text-stone-300 transition hover:text-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-photon-400"
        >
          <ArrowLeft className="size-4" />
          Back
        </button>
        {(scanning || error) && cancel}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[34px] leading-tight text-stone-50">
          Review backup
        </h1>
        {!scanning && !error && (
          <div className="flex gap-2">
            <Button size="sm" onClick={onChooseFiles} disabled={uploading}>
              <Plus className="size-4" /> Add files
            </Button>
            <Button size="sm" onClick={onChooseFolder} disabled={uploading}>
              <FolderOpen className="size-4" /> Change folders
            </Button>
          </div>
        )}
      </div>
      {folders.length > 0 ? (
        <div className="mt-1 flex max-h-28 flex-wrap items-center gap-x-4 overflow-y-auto py-1">
          {folders.slice(0, folderLimit).map((path) => (
            <div
              key={path}
              className="flex min-w-0 items-center gap-2 text-stone-300"
            >
              <Folder className="size-4 shrink-0" />
              <span className="truncate font-mono text-[13px]" title={path}>
                {shortenPath(path)}
              </span>
              <button
                type="button"
                disabled={uploading}
                aria-label={`Remove folder ${path}`}
                title="Remove folder from this backup"
                className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-stone-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-photon-400"
                onClick={() => onRemove(path)}
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
          {selection.length > folders.length && (
            <span className="text-[13px] text-stone-400">
              + {formatCount(selection.length - folders.length)} individual{" "}
              {selection.length - folders.length === 1 ? "file" : "files"}
            </span>
          )}
          {folders.length > folderLimit && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setFolderLimit(folderLimit + 20)}
            >
              Show more folders
            </Button>
          )}
        </div>
      ) : (
        <p
          className="mt-2 truncate font-mono text-[13px] text-stone-400"
          title={selectionLabel}
        >
          {shortenPath(selectionLabel)}
        </p>
      )}

      {scanning && (
        <section className="mt-8">
          <h2 className="text-sm font-medium text-stone-200">
            Looking through your folders…
          </h2>
          <p className="mt-1 text-[13px] text-stone-400">
            Nothing is uploading. We're counting photos and videos first.
          </p>
          <div className="mt-5 grid grid-cols-4 gap-2">
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className="aspect-square animate-pulse rounded-[10px] bg-white/[0.04]"
                style={{ animationDelay: `${index * 70}ms` }}
              />
            ))}
          </div>
          <div className="mt-4 space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="h-12 animate-pulse rounded-[10px] bg-white/[0.03]"
                style={{ animationDelay: `${index * 80}ms` }}
              />
            ))}
          </div>
        </section>
      )}

      {!scanning && error && (
        <div className="mt-8 space-y-3">
          <ErrorNotice
            error={error}
            onRetry={onRetry}
            retryLabel="Scan again"
          />
          <Button variant="secondary" onClick={onChooseFolder}>
            <FolderOpen className="size-4" />
            Choose another folder
          </Button>
        </div>
      )}

      {!scanning && !error && scan && (
        <>
          <div className="surface-panel mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] px-4 py-3">
            <p className="text-[14px] font-medium tabular-nums text-stone-100">
              {formatCount(photos)} {photos === 1 ? "photo" : "photos"} ·{" "}
              {formatCount(videos)} {videos === 1 ? "video" : "videos"} ·{" "}
              {formatBytes(scan.totalBytes)}
            </p>
            <label className="flex items-center gap-3 text-[13px] text-stone-300">
              Destination
              <select
                value={albumPolicy}
                disabled={uploading}
                className="cursor-pointer rounded-[8px] border border-white/15 bg-ink-900 px-3 py-2 text-stone-100 hover:border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-photon-400"
                onChange={(event) => {
                  const policy = event.currentTarget
                    .value as Destination["policy"];
                  onDestination({
                    policy,
                    name:
                      policy === "per_job"
                        ? albumName || defaultAlbumName
                        : albumName,
                  });
                }}
              >
                <option value="timeline">Timeline</option>
                <option value="per_job">One album</option>
                <option value="per_folder">Album per folder</option>
              </select>
            </label>
            {albumPolicy === "per_job" && (
              <label className="flex w-full items-center gap-3 text-[13px] text-stone-300">
                Album name
                <input
                  value={albumName}
                  disabled={uploading}
                  onChange={(event) =>
                    onDestination({
                      ...destination,
                      name: event.currentTarget.value,
                    })
                  }
                  placeholder={defaultAlbumName || "Vacation 2026"}
                  maxLength={120}
                  className="min-w-0 flex-1 rounded-[8px] border border-white/15 bg-ink-900 px-3 py-2 text-sm text-stone-100 outline-none placeholder:text-stone-400 focus:border-photon-400 focus:ring-2 focus:ring-photon-400/20"
                />
              </label>
            )}
            {albumPolicy === "per_folder" && (
              <p className="w-full text-[13px] text-stone-300">
                Each file goes into an album named after its parent folder.
              </p>
            )}
          </div>
          {scan.partial && (
            <p role="status" className="mt-3 text-sm text-photon-300">
              Only the first batch is shown. Choose a smaller folder to review
              the rest.
            </p>
          )}

          {warningCount > 0 && (
            <div className="mt-4 rounded-[14px] border border-white/[0.08] bg-white/[0.025] px-4 py-1">
              <Disclosure
                title={`${formatCount(warningCount)} file${warningCount === 1 ? "" : "s"} won't be uploaded or need attention`}
              >
                <ul className="max-h-48 space-y-1.5 overflow-y-auto py-1">
                  {scan.skipped.slice(0, 50).map((item) => (
                    <li
                      key={item.path}
                      className="flex items-center justify-between gap-3 text-[12px]"
                    >
                      <span
                        className="truncate font-mono text-stone-300"
                        title={item.path}
                      >
                        {shortenPath(item.path)}
                      </span>
                      <span className="shrink-0 text-stone-400">
                        {skipReason(item.reason)}
                      </span>
                    </li>
                  ))}
                  {scan.warnings.slice(0, 20).map((item, index) => (
                    <li
                      key={`${item.path}-${index}`}
                      className="flex items-center justify-between gap-3 text-[12px]"
                    >
                      <span
                        className="truncate font-mono text-stone-300"
                        title={item.path}
                      >
                        {shortenPath(item.path)}
                      </span>
                      <span className="shrink-0 text-stone-400">
                        {skipReason(item.reason)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </div>
          )}

          <section className="mt-2 flex-1">
            <MediaFiles
              files={filtered}
              onRemove={onRemove}
              disabled={uploading}
              total={scan.mediaCount}
              resetKey={deferredQuery}
              search={
                <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-white/15 bg-ink-900 px-3 py-1.5 transition-colors focus-within:border-photon-400/45 focus-within:ring-2 focus-within:ring-photon-400/15 sm:w-72 sm:flex-none">
                  <Search className="size-3.5 shrink-0 text-stone-400" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    placeholder="Search files"
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-stone-100 outline-none placeholder:text-stone-400"
                    aria-label="Search files"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      className="cursor-pointer rounded text-stone-300 hover:text-white focus-visible:outline-2 focus-visible:outline-photon-400"
                      onClick={() => setQuery("")}
                    >
                      <X className="size-4" />
                    </button>
                  )}
                </div>
              }
              empty={
                <p className="py-10 text-center text-sm text-stone-400">
                  {!items && removedCount
                    ? "All items removed. Undo a removal or add files to continue."
                    : query
                      ? `No files match “${query}”.`
                      : "No photos or videos found."}
                </p>
              }
            />
          </section>

          <div className="sticky bottom-0 z-10 -mx-8 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.1] bg-ink-950 px-8 py-4">
            <div className="min-w-0 flex-1">
              <p
                role="status"
                className="text-sm font-semibold tabular-nums text-stone-100"
              >
                {count} ready
              </p>
              {removedCount ? (
                <div className="flex items-center gap-2 text-[13px] text-stone-300">
                  {formatCount(removedCount)} removed
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={uploading}
                    className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded px-1 font-medium text-photon-300 hover:bg-photon-400/10 focus-visible:outline-2 focus-visible:outline-photon-400"
                  >
                    <Undo2 className="size-3.5" /> Undo
                  </button>
                </div>
              ) : (
                <p className="mt-0.5 text-[13px] text-stone-400">
                  Removing items keeps the originals on your device.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {cancel}
              {connected ? (
                <Button
                  variant="primary"
                  onClick={() =>
                    void onUpload(
                      albumPolicy,
                      albumPolicy === "per_job"
                        ? albumName.trim() || null
                        : null,
                    )
                  }
                  loading={uploading}
                  disabled={!items}
                >
                  Upload {count}
                </Button>
              ) : (
                <Button variant="primary" onClick={onConnect} disabled={!items}>
                  {expired ? "Reconnect to upload" : "Connect to upload"}
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
