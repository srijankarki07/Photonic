import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MediaRow } from "./MediaRow";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("only requests bounded thumbnails and drops queued work when files scroll away", async () => {
  vi.useFakeTimers();
  const resolve: ((src: string) => void)[] = [];
  const invoke = vi.fn(() => new Promise<string>((done) => resolve.push(done)));
  const convertFileSrc = vi.fn(() => "asset://original");
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke, convertFileSrc });
  const { rerender } = render(
    <>
      {Array.from({ length: 30 }, (_, i) => (
        <MediaRow
          key={i}
          name={String(i)}
          absPath={`/${i}.jpg`}
          mediaType="image"
        />
      ))}
    </>,
  );
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(convertFileSrc).not.toHaveBeenCalled();
  expect(invoke).toHaveBeenCalledTimes(2);
  rerender(<MediaRow name="last" absPath="/last.jpg" mediaType="image" />);
  await act(() => vi.advanceTimersByTimeAsync(100));
  await act(async () => {
    resolve[0]("data:image/jpeg;base64,old");
    resolve[1]("data:image/jpeg;base64,old");
  });
  expect(invoke).toHaveBeenCalledTimes(3);
  expect(invoke.mock.calls[2]?.slice(0, 2)).toEqual([
    "media_thumbnail",
    { path: "/last.jpg" },
  ]);
  expect(screen.queryByRole("presentation")).toBeNull();
  await act(async () => resolve[2]("data:image/jpeg;base64,new"));
  expect(screen.getByRole("presentation")).toHaveAttribute(
    "src",
    "data:image/jpeg;base64,new",
  );
});
