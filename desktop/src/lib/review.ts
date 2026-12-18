import type { ScanResult } from "./engine/types";

// Paths are absolute. Check whole parent names so excluding /Trips does
// not affect /Trips-old. Avoid comparing every photo to every selection.
function matches(path: string, paths: Set<string>): boolean {
  if (!paths.size) return false;
  if (paths.has(path)) return true;
  for (let i = path.lastIndexOf("/"); i > 0; i = path.lastIndexOf("/", i - 1)) {
    if (paths.has(path.slice(0, i))) return true;
  }
  return paths.has("/");
}

export function reviewSelection(
  original: ScanResult | null,
  sources: string[],
  exclusions: string[],
) {
  const removed = new Set(exclusions);
  const selection = sources.filter((path) => !matches(path, removed));
  const label =
    selection.length === 1
      ? selection[0]
      : selection.length
        ? `${selection.length} selected locations`
        : "No items selected";
  if (!original) return { scan: null, selection, label, folders: [] };

  const files = removed.size
    ? original.files.filter((file) => !matches(file.absPath, removed))
    : original.files;
  const scan = removed.size
    ? {
        ...original,
        files,
        mediaCount: files.length,
        totalBytes: files.reduce((sum, file) => sum + file.size, 0),
      }
    : original;

  // A picker can return tens of thousands of individual files. Only expose
  // actual folder sources here. Individual files already have virtual rows.
  const ancestors = new Set<string>();
  for (const { absPath } of files) {
    for (
      let i = absPath.lastIndexOf("/");
      i >= 0;
      i = absPath.lastIndexOf("/", i - 1)
    ) {
      const folder = absPath.slice(0, i) || "/";
      if (ancestors.has(folder)) break;
      ancestors.add(folder);
      if (!i) break;
    }
  }
  const folders = selection.filter((path) => ancestors.has(path));
  return { scan, selection, label, folders };
}

// Add only the newly picked files, never rescan the folders in an edited
// draft. In particular, a removed folder must not consume the scan limit.
export function appendFiles(
  reviewed: ScanResult,
  addition: ScanResult,
): ScanResult {
  const files = [...reviewed.files];
  const seen = new Set(files.map((file) => file.absPath));
  let partial = reviewed.partial || addition.partial;
  let totalBytes = reviewed.totalBytes;
  for (const file of addition.files) {
    if (seen.has(file.absPath)) continue;
    if (files.length >= 50_000) {
      partial = true;
      break;
    }
    seen.add(file.absPath);
    files.push(file);
    totalBytes += file.size;
  }
  // Both scans use paths relative to their own root. Rebase display names
  // when the new files came from another folder, including duplicate names.
  let root = reviewed.root || addition.root || "/";
  while (
    root !== "/" &&
    addition.root !== root &&
    !addition.root.startsWith(root + "/")
  ) {
    root = root.slice(0, root.lastIndexOf("/")) || "/";
  }
  return {
    ...reviewed,
    root,
    files:
      reviewed.root === addition.root
        ? files
        : files.map((file) => ({
            ...file,
            path: file.absPath.slice(root === "/" ? 1 : root.length + 1),
          })),
    mediaCount: files.length,
    totalBytes,
    partial,
    skippedCount: reviewed.skippedCount + addition.skippedCount,
    skipped: [...reviewed.skipped, ...addition.skipped].slice(0, 200),
    warnings: [...reviewed.warnings, ...addition.warnings].slice(0, 200),
  };
}
