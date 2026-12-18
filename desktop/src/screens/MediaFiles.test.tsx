import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JobFile, JobSnapshot } from "../lib/engine/types";
import { ActivityJob } from "./ActivityJob";
import { Review } from "./Review";

beforeEach(() => {
  // jsdom has no layout. Model content moving inside the main scrollport.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(
        0,
        this.tagName === "MAIN" ? 0 : -(this.closest("main")?.scrollTop ?? 0),
        704,
        780,
      );
    },
  );
});
afterEach(() => {
  vi.restoreAllMocks();
});

function file(index: number): JobFile {
  const video = index % 5 === 0;
  const path = `folder/photo-${String(index).padStart(5, "0")}.${video ? "mp4" : "jpg"}`;
  return {
    path,
    absPath: "/" + path,
    fileId: String(index),
    mediaType: video ? "video" : "image",
    state: "pending",
    attempts: 0,
    size: 100,
    bytesCompleted: 0,
    bytesTotal: 100,
    error: null,
    code: null,
    hint: null,
    phase: null,
    processingHint: null,
    remoteId: null,
    updatedAt: 1,
  };
}

const files = Array.from({ length: 2000 }, (_, i) => file(i));
const job: JobSnapshot = {
  id: "live",
  root: "/folder",
  files,
  status: "uploading",
  albumPolicy: "timeline",
  albumName: null,
  createdAt: 1,
  updatedAt: 1,
  finishedAt: null,
  lastError: null,
  totalFiles: 3000,
  filesTruncated: true,
  completedFiles: 0,
  skippedFiles: 0,
  processingVideos: 0,
  uploadingFiles: 0,
  pendingFiles: 3000,
  retryableFiles: 0,
  failedFiles: 0,
  uncertainFiles: 0,
  percent: 0,
  bytesCompleted: 0,
  totalBytes: 300000,
};

function activity(snapshot: JobSnapshot) {
  return (
    <main>
      <ActivityJob
        job={snapshot}
        active
        authRequired={false}
        onCancel={vi.fn()}
        onReconnect={vi.fn()}
        onRetry={vi.fn()}
        onResume={vi.fn()}
      />
    </main>
  );
}

it("bounds the live queue, keeps the selected view and updates scrolled files", () => {
  const { rerender } = render(activity(job));
  expect(screen.getAllByText(/^photo-/).length).toBeLessThan(50);
  expect(screen.getByRole("button", { name: "Grid view" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByText("photo-00000.mp4")).toBeVisible();
  expect(screen.getByText(/Showing the first/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "List view" }));
  expect(screen.getAllByText(/^photo-/).length).toBeLessThan(50);
  const main = screen.getByRole("main");
  fireEvent.scroll(main, { target: { scrollTop: 132000 } });
  expect(screen.queryByText("photo-00000.mp4")).toBeNull();
  expect(screen.getByText("photo-01999.jpg")).toBeVisible();

  const updated = files.slice();
  updated[1999] = { ...file(1999), state: "uploading", bytesCompleted: 42 };
  rerender(activity({ ...job, files: updated }));
  expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const last = screen.getByText("photo-01999.jpg").closest("li")!;
  expect(within(last).getByText(/42%/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Grid view" }));
  expect(screen.getByText(/42%/)).toBeVisible();
});

it("searches the whole review and keeps the upload selection intact", () => {
  const scan = {
    root: "/folder",
    mediaCount: files.length,
    totalBytes: 200000,
    directoryCount: 1,
    partial: false,
    skippedCount: 0,
    skipped: [],
    warnings: [],
    files: files.map((f) => ({
      ...f,
      absPath: "/" + f.path,
      mtime: 0,
      lastError: null,
    })),
  };
  render(
    <main>
      <Review
        selection={["/folder"]}
        folders={["/folder"]}
        onCancel={vi.fn()}
        destination={{ policy: "timeline", name: "" }}
        onDestination={vi.fn()}
        removedCount={0}
        onRemove={vi.fn()}
        onUndo={vi.fn()}
        selectionLabel="folder"
        scan={scan}
        scanning={false}
        uploading={false}
        error={null}
        auth={{
          status: null,
          device: null,
          phase: null,
          message: null,
          error: null,
          hint: null,
          busy: false,
          loading: false,
          refresh: vi.fn(),
          checkDevice: vi.fn(),
          startCapture: vi.fn(),
          cancelCapture: vi.fn(),
          disconnect: vi.fn(),
        }}
        onChooseFolder={vi.fn()}
        onChooseFiles={vi.fn()}
        onRetry={vi.fn()}
        onBack={vi.fn()}
        onConnect={vi.fn()}
        onUpload={vi.fn()}
      />
    </main>,
  );
  expect(screen.getAllByText(/^photo-/).length).toBeLessThan(50);
  fireEvent.click(screen.getByRole("button", { name: "List view" }));
  const main = screen.getByRole("main");
  fireEvent.scroll(main, { target: { scrollTop: 80000 } });
  const input = screen.getByRole("textbox", { name: "Search files" });
  fireEvent.change(input, { target: { value: "01999" } });
  expect(screen.getByText("photo-01999.jpg")).toBeVisible();
  expect(main.scrollTop).toBe(0);
  expect(screen.getByText(/2,000 items ready/)).toBeVisible();
  fireEvent.change(input, { target: { value: "missing" } });
  expect(screen.getByText(/No files match/)).toBeVisible();
});
