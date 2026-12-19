import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSearchAll, type UseSearchAllResult } from "./useSearchAll";

const api = vi.hoisted(() => ({
  search: vi.fn(),
  searchProfiles: vi.fn(),
  searchPublicPlaylists: vi.fn(),
}));
vi.mock("@/shared/api", () => ({ api }));

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const artist = { type: "artist", id: "artist", name: "Artist" };
const debounceMs = 50;
let root: ReturnType<typeof createRoot>;
let current: UseSearchAllResult;

function Probe({ query, enabled }: { query: string; enabled: boolean }) {
  current = useSearchAll(query, { enabled, limit: 20, debounceMs });
  return null;
}

async function render(query: string, enabled = true) {
  await act(async () => root.render(<Probe query={query} enabled={enabled} />));
}

async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(debounceMs);
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  api.search.mockResolvedValue({ items: [artist] });
  api.searchProfiles.mockResolvedValue({ items: [] });
  api.searchPublicPlaylists.mockResolvedValue({ items: [] });
  root = createRoot(document.createElement("div"));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
});

describe("useSearchAll", () => {
  it("publishes fast results without waiting for a slower source, then reports a partial failure", async () => {
    const profiles = deferred<never>();
    api.searchProfiles.mockReturnValue(profiles.promise);
    await render("artist");
    await tick();

    expect(current).toMatchObject({
      items: [artist],
      loading: true,
      hasLoaded: false,
    });
    await act(async () => profiles.reject(new Error("profiles unavailable")));
    expect(current).toMatchObject({
      items: [artist],
      loading: false,
      hasLoaded: true,
      issue: "partial",
    });
    expect(api.search).toHaveBeenCalledTimes(1);
  });

  it("distinguishes total failure, partial catalog results, and a normal empty result", async () => {
    const failure = new Error("unavailable");
    api.search.mockRejectedValueOnce(failure);
    api.searchProfiles.mockRejectedValueOnce(failure);
    api.searchPublicPlaylists.mockRejectedValueOnce(failure);
    await render("artist");
    await tick();
    expect(current).toMatchObject({
      items: [],
      hasLoaded: true,
      issue: "unavailable",
    });

    api.search.mockResolvedValueOnce({ items: [], partial: true });
    await act(async () => current.runNow());
    expect(current).toMatchObject({
      items: [],
      hasLoaded: true,
      issue: "partial",
    });

    api.search.mockResolvedValueOnce({ items: [] });
    await act(async () => current.runNow());
    expect(current).toMatchObject({ items: [], hasLoaded: true });
    expect(current.issue).toBeUndefined();
  });

  it("ignores superseded results and does not fire its debounce again after runNow", async () => {
    const first = deferred<{ items: (typeof artist)[] }>();
    api.search.mockReturnValueOnce(first.promise);
    await render("first");
    await tick();
    await render("second");
    await act(async () => current.runNow());
    await act(async () =>
      first.resolve({ items: [{ ...artist, id: "stale" }] }),
    );
    await tick();

    expect(current.items).toEqual([artist]);
    expect(api.search.mock.calls).toEqual([
      ["first", "all"],
      ["second", "all"],
    ]);
  });
});
