import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { scanSelection } from "./lib/engine/client";
import { savePreferences, CONSENT_VERSION } from "./lib/prefs";
import type { ScanResult } from "./lib/engine/types";

const { start } = vi.hoisted(() => ({ start: vi.fn(async () => null) }));
vi.mock("./lib/engine/useJobs", () => ({
  useJobs: () => ({ start, recovered: [], job: null, starting: false }),
}));
vi.mock("./lib/engine/useEngine", () => ({ useEngine: () => ({}) }));
vi.mock("./lib/engine/useAuth", () => ({
  useAuth: () => ({ status: { connected: true } }),
}));
vi.mock("./lib/native", () => ({
  pickFolders: async () => ["/A", "/AB"],
  pickFiles: vi.fn(async () => ["/extra.jpg"]),
}));
vi.mock("./lib/engine/client", () => ({ scanSelection: vi.fn() }));

function scan(paths: string[]): ScanResult {
  return {
    root: "/",
    mediaCount: paths.length,
    totalBytes: paths.length * 100,
    directoryCount: 2,
    skippedCount: 0,
    skipped: [],
    warnings: [],
    partial: false,
    files: paths.map((path) => ({
      absPath: "/" + path,
      path,
      size: 100,
      mtime: 1,
      state: "pending",
      remoteId: null,
      lastError: null,
      mediaType: path.endsWith("mov") ? "video" : "image",
    })),
  };
}

const paths = ["A/sub/a.heic", "AB/b.jpg", "AB/c.mov"];
beforeEach(() => {
  savePreferences({ consentVersion: CONSENT_VERSION, onboardingSeen: true });
  vi.clearAllMocks();
  vi.mocked(scanSelection).mockResolvedValue(scan(paths));
  render(<App />);
});

async function click(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }));
}

it("keeps exclusions across views, navigation and additions, and sends only reviewed files", async () => {
  await click("Choose folders");
  await click("Remove folder /A");
  expect(screen.queryByText("a.heic")).toBeNull();
  await click("Remove AB/b.jpg from backup");
  await click("Undo");
  await click("List view");
  await click("Remove AB/c.mov from backup");
  await click("Back");
  expect(screen.queryByText("c.mov")).toBeNull();
  await click("Review 1 item");
  vi.mocked(scanSelection).mockResolvedValueOnce(scan(["extra.jpg"]));
  await click("Add files");
  await click("Upload 2 items");
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({
      files: [
        expect.objectContaining({ absPath: "/AB/b.jpg" }),
        expect.objectContaining({ absPath: "/extra.jpg" }),
      ],
    }),
  );
});

it("allows an empty review, undo and cancelling the entire draft", async () => {
  vi.mocked(scanSelection).mockResolvedValueOnce(scan(["A/sub/a.heic"]));
  await click("Choose folders");
  await click("Remove A/sub/a.heic from backup");
  expect(screen.getByRole("button", { name: "Upload 0 items" })).toBeDisabled();
  await click("Undo");
  expect(screen.getByText("a.heic")).toBeVisible();
  await click("Cancel");
  expect(screen.getByRole("button", { name: "Choose folders" })).toBeVisible();
  expect(start).not.toHaveBeenCalled();
});

it("ignores a cancelled scan even when its response arrives after a new one", async () => {
  let finish!: (value: ScanResult) => void;
  vi.mocked(scanSelection).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await click("Choose folders");
  await click("Cancel");
  await click("Choose folders");
  await screen.findByText("b.jpg");
  await act(async () => finish(scan(["stale.jpg"])));
  expect(screen.getByText("b.jpg")).toBeVisible();
  await click("Back");
  await click("Clear selection");
  expect(screen.queryByText("b.jpg")).toBeNull();
});

it("adds only the files picked, including a file inside a removed folder", async () => {
  await click("Choose folders");
  await click("Remove folder /A");
  const { pickFiles } = await import("./lib/native");
  vi.mocked(pickFiles).mockResolvedValueOnce(["/A/new.jpg"]);
  vi.mocked(scanSelection).mockResolvedValueOnce(scan(["A/new.jpg"]));
  await click("Add files");
  expect(scanSelection).toHaveBeenLastCalledWith(["/A/new.jpg"]);
  await click("Upload 3 items");
  expect(start).toHaveBeenCalledWith(
    expect.objectContaining({
      paths: ["/AB", "/A/new.jpg"],
      files: [
        expect.objectContaining({ absPath: "/AB/b.jpg" }),
        expect.objectContaining({ absPath: "/AB/c.mov" }),
        expect.objectContaining({ absPath: "/A/new.jpg" }),
      ],
    }),
  );
});

it("preserves the album when returning to an edited draft", async () => {
  await click("Choose folders");
  fireEvent.change(
    await screen.findByRole("combobox", { name: "Destination" }),
    { target: { value: "per_job" } },
  );
  fireEvent.change(screen.getByRole("textbox", { name: "Album name" }), {
    target: { value: "Weekend" },
  });
  await click("Remove AB/b.jpg from backup");
  await click("Back");
  await click("Review 2 items");
  expect(screen.getByRole("textbox", { name: "Album name" })).toHaveValue(
    "Weekend",
  );
});
