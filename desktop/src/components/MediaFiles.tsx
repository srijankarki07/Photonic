import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LayoutGrid, List, X } from "lucide-react";
import { cn } from "../lib/cn";
import { basename, formatCount, parentFolder } from "../lib/format";
import { MediaTile } from "./MediaTile";
import { MediaRow, type MediaRowProps } from "./MediaRow";

type View = "grid" | "list";
type FileEntry = {
  path: string;
  absPath?: string;
  fileId?: string;
  mediaType: "image" | "video";
  size: number;
  mtime?: number;
};

const GAP = 14;
const LIST_HEIGHT = 66;
const MIN_TILE_WIDTH = 170;
// Two caption lines in Review, plus a status line in Activity.
const CAPTION_HEIGHT = 52;
const STATUS_HEIGHT = 22;
const VIEWS = [
  { id: "grid", label: "Grid view", icon: LayoutGrid },
  { id: "list", label: "List view", icon: List },
] as const;

function layout(width: number, view: View, status: boolean) {
  if (view === "list") return { columns: 1, stride: LIST_HEIGHT };
  const columns = Math.max(
    1,
    Math.floor((width + GAP) / (MIN_TILE_WIDTH + GAP)),
  );
  const side = (width - GAP * (columns - 1)) / columns;
  return {
    columns,
    stride:
      Math.ceil(side) + GAP + CAPTION_HEIGHT + (status ? STATUS_HEIGHT : 0),
  };
}

/** Use the page's scrollport so the toolbar, files and footer scroll together. */
function useFileWindow(
  count: number,
  view: View,
  status: boolean,
  resetKey: string,
) {
  const container = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const previous = useRef<{
    columns: number;
    stride: number;
    resetKey: string;
  } | null>(null);
  const [range, setRange] = useState({
    ...layout(704, view, status),
    start: 0,
    end: 12,
    top: 0,
  });

  useLayoutEffect(() => {
    const node = container.current;
    const bar = toolbar.current;
    const main = node?.closest("main");
    if (!node || !main || !bar) return;
    let offset = 0;
    let height = 0;
    let columns = 1;
    let stride = 1;
    const overscan = view === "grid" ? 1 : 3;

    const update = () => {
      const y = main.scrollTop - offset;
      const rows = Math.ceil(count / columns);
      const first = Math.max(
        0,
        Math.min(rows - 1, Math.floor(y / stride)) - overscan,
      );
      const last = Math.min(
        rows,
        Math.max(0, Math.ceil((y + height) / stride)) + overscan,
      );
      const start = first * columns;
      const end = Math.min(count, last * columns);
      setRange((old) =>
        old.start === start &&
        old.end === end &&
        old.stride === stride &&
        old.columns === columns
          ? old
          : { start, end, columns, stride, top: first * stride },
      );
    };

    const measure = () => {
      const rect = node.getBoundingClientRect();
      const barHeight = bar.offsetHeight;
      offset =
        rect.top -
        main.getBoundingClientRect().top +
        main.scrollTop -
        barHeight;
      height = (main.clientHeight || 780) - barHeight;
      ({ columns, stride } = layout(rect.width || 704, view, status));
      const old = previous.current;
      const y = main.scrollTop - offset;
      // Set the scroll extent before restoring the first visible file. Otherwise
      // switching to a shorter layout can clamp scrollTop prematurely.
      node.style.height = `${Math.ceil(count / columns) * stride}px`;
      if (old && y > 0 && resetKey !== old.resetKey) {
        main.scrollTop = offset;
      } else if (
        old &&
        y > 0 &&
        (columns !== old.columns || stride !== old.stride)
      ) {
        const anchor = Math.floor(y / old.stride) * old.columns;
        main.scrollTop = offset + Math.floor(anchor / columns) * stride;
      }
      previous.current = { columns, stride, resetKey };
      update();
    };

    measure();
    main.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(measure);
    observer?.observe(main);
    observer?.observe(bar);
    // Content above the files can grow as errors and progress arrive.
    if (main.firstElementChild) observer?.observe(main.firstElementChild);
    return () => {
      observer?.disconnect();
      main.removeEventListener("scroll", update);
    };
  }, [count, view, status, resetKey]);

  return { container, toolbar, ...range };
}

export function MediaFiles<T extends FileEntry>({
  files,
  total,
  describe,
  search,
  onRemove,
  disabled,
  resetKey = "",
  empty,
}: {
  files: T[];
  total: number;
  describe?: (file: T) => Pick<MediaRowProps, "state" | "meta">;
  search?: ReactNode;
  onRemove?: (path: string) => void;
  disabled?: boolean;
  resetKey?: string;
  empty?: ReactNode;
}) {
  const [view, setView] = useState<View>("grid");
  const { container, toolbar, columns, stride, start, end, top } =
    useFileWindow(files.length, view, Boolean(describe), resetKey);

  return (
    <>
      <div
        ref={toolbar}
        className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-ink-950 py-3"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-semibold text-stone-100">Files</h2>
          <span className="rounded-full bg-photon-400/15 px-2 py-0.5 text-[12px] font-medium tabular-nums text-photon-300">
            {search &&
              files.length !== total &&
              `${formatCount(files.length)} of `}
            {formatCount(total)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {search}
          <div
            role="group"
            aria-label="File view"
            className="flex shrink-0 items-center gap-0.5 rounded-[10px] border border-white/[0.08] bg-ink-900 p-0.5"
          >
            {VIEWS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                aria-pressed={view === id}
                aria-label={label}
                title={label}
                className={cn(
                  "grid size-8 cursor-pointer place-items-center rounded-[8px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-photon-400",
                  view === id
                    ? "bg-ink-700 text-photon-400 ring-1 ring-white/[0.08]"
                    : "text-stone-400 hover:text-stone-200",
                )}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div ref={container} className="relative mt-3 [overflow-anchor:none]">
        <ul
          aria-label="Files"
          className="absolute inset-x-0 grid"
          style={{
            top,
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridAutoRows: stride,
            columnGap: GAP,
          }}
        >
          {files.slice(start, end).map((file, index) => {
            const absPath = file.absPath;
            const props = {
              name: basename(file.path),
              parent: parentFolder(file.path),
              mediaType: file.mediaType,
              absPath,
              size: file.size,
              mtime: file.mtime,
              trailing:
                onRemove && absPath ? (
                  <button
                    type="button"
                    aria-label={`Remove ${file.path} from backup`}
                    title="Remove from this backup"
                    disabled={disabled}
                    onClick={(event) => {
                      const row = event.currentTarget.closest("li");
                      const next =
                        row?.nextElementSibling ?? row?.previousElementSibling;
                      const target =
                        next?.querySelector("button") ??
                        toolbar.current?.querySelector("input");
                      target?.focus({ preventScroll: true });
                      onRemove(absPath);
                    }}
                    className={cn(
                      "grid size-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-photon-400 disabled:opacity-50",
                      view === "grid"
                        ? "absolute top-2 right-2 bg-black/70 text-white ring-1 ring-white/20 hover:bg-black/90"
                        : "text-stone-300 hover:bg-white/10 hover:text-stone-50",
                    )}
                  >
                    <X className="size-4" />
                  </button>
                ) : undefined,
              ...describe?.(file),
            };
            return (
              <li
                key={file.fileId ?? file.absPath ?? file.path}
                aria-posinset={start + index + 1}
                aria-setsize={files.length}
                title={[file.path, props.meta].filter(Boolean).join(" · ")}
                className={cn(
                  "min-w-0 scroll-mt-20 scroll-mb-24",
                  view === "list" && "border-b border-white/[0.05]",
                )}
              >
                {view === "grid" ? (
                  <MediaTile {...props} />
                ) : (
                  <MediaRow {...props} />
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {!files.length && empty}
    </>
  );
}
