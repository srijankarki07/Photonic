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

it("reuses a finished thumbnail immediately after scrolling back", async () => {
  vi.useFakeTimers();
  const invoke = vi.fn(async () => "data:image/jpeg;base64,cached");
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  const row = <MediaRow name="lake" absPath="/lake.heic" mediaType="image" />;
  const { rerender } = render(row);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByRole("presentation")).toBeVisible();
  rerender(<></>);
  rerender(row);
  expect(screen.getByRole("presentation")).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(invoke).toHaveBeenCalledTimes(1);
});

it("shares an in-flight decode across unmounts and retries transient failure", async () => {
  vi.useFakeTimers();
  let finish!: (src: string) => void;
  const invoke = vi
    .fn()
    .mockRejectedValueOnce(new Error("busy"))
    .mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
  const row = <MediaRow name="movie" absPath="/movie.mov" mediaType="video" />;
  const { rerender } = render(row);
  await act(() => vi.advanceTimersByTimeAsync(1000));
  expect(invoke).toHaveBeenCalledTimes(2);
  rerender(<></>);
  rerender(row);
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(invoke).toHaveBeenCalledTimes(2);
  await act(async () => finish("data:image/jpeg;base64,movie"));
  expect(screen.getByRole("presentation")).toBeVisible();
});
