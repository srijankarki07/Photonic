import { memo } from "react";
import { Film, Image as ImageIcon } from "lucide-react";
import { formatBytes } from "../lib/format";
import { MediaPreview } from "./MediaPreview";
import type { MediaRowProps } from "./MediaRow";
import { StatusDot } from "./StatusDot";

export const MediaTile = memo(function MediaTile(item: MediaRowProps) {
  const Icon = item.mediaType === "video" ? Film : ImageIcon;
  return (
    <figure className="group min-w-0">
      <div className="relative aspect-square overflow-hidden rounded-[11px] bg-ink-850 ring-1 ring-inset ring-white/[0.08]">
        <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-ink-800 to-ink-900 text-stone-500">
          <Icon className="size-6" strokeWidth={1.4} />
        </div>
        {item.absPath && (
          <MediaPreview
            path={item.absPath}
            size={item.size}
            mtime={item.mtime}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
          />
        )}
        {item.mediaType === "video" && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-[6px] border border-white/10 bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-stone-100 backdrop-blur-xs">
            <Film className="size-3" strokeWidth={1.8} />
            Video
          </span>
        )}
        {item.trailing}
      </div>
      <figcaption className="mt-2 min-w-0">
        <p className="truncate text-[13px] font-medium text-stone-200">
          {item.name}
        </p>
        {item.state && (
          <StatusDot
            {...item.state}
            className="mt-0.5 flex gap-1.5 whitespace-nowrap text-[12px]"
          />
        )}
        <p className="mt-0.5 truncate text-[12px] tabular-nums text-stone-400">
          {[
            item.meta,
            typeof item.size === "number" && formatBytes(item.size),
            item.parent,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </figcaption>
    </figure>
  );
});
