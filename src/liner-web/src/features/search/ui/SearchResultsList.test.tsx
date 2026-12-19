import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { SearchResultsList } from "./SearchResultsList";

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: () => ({
    // Only the first rows are rendered, but they can queue tracks below them.
    getVirtualItems: () =>
      [0, 1, 2].map((index) => ({ index, key: index, start: 70 * index })),
    getTotalSize: () => 210,
  }),
}));

vi.mock("@/features/player/ui/SongCardWithMenu", () => ({
  default: ({
    title,
    onPlay,
    trailingAction,
  }: {
    title: string;
    onPlay: () => void;
    trailingAction?: React.ReactNode;
  }) => (
    <button type="button" data-title={title} onClick={onPlay}>
      {trailingAction}
    </button>
  ),
}));

vi.mock("@/languages", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function track(id: string, title: string) {
  return {
    id,
    title,
    _type: "track" as const,
    artists: "Artist",
    coverUrl: "",
    durationMs: 120_000,
    playCount: 0,
  };
}

const before = track("before", "Previous result");
const selected = track("sc:123", "Selected result");
const album = { id: "album", _type: "album", title: "An album" };
const next = track("next", "Following result");
const last = track("last", "Last result");
const results = [
  before,
  selected,
  album,
  next,
  { ...next },
  { ...track("upcoming", "Unavailable result"), unavailable: true },
  { ...selected },
  last,
];

describe("SearchResultsList", () => {
  let host: HTMLDivElement;
  let root: Root;
  const onPlayFromSearch = vi.fn();
  const onNavigateItem = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    usePlayerStore.setState({ currentTrack: null, status: "idle" });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () =>
      root.render(
        <SearchResultsList
          items={results}
          isArtistSearchFilter={false}
          isPlaylistSearchFilter={false}
          onPlayFromSearch={onPlayFromSearch}
          onNavigateItem={onNavigateItem}
        />,
      ),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  const row = (host: HTMLDivElement, title: string) =>
    host.querySelector<HTMLButtonElement>(`[data-title="${title}"]`)!;

  it("queues only the selected and following playable, distinct track results", () => {
    row(host, selected.title).click();
    expect(onPlayFromSearch).toHaveBeenCalledExactlyOnceWith(selected, [
      selected,
      next,
      last,
    ]);
  });

  it("navigates non-track results without replacing the queue or playback", async () => {
    await act(async () =>
      usePlayerStore.setState({ currentTrack: selected, status: "playing" }),
    );
    row(host, album.title).click();
    expect(onNavigateItem).toHaveBeenCalledExactlyOnceWith(album);
    expect(onPlayFromSearch).not.toHaveBeenCalled();
    expect(usePlayerStore.getState().currentTrack).toBe(selected);
  });

  it("marks only the active result and distinguishes paused playback", async () => {
    const indicator = () => host.querySelector('[role="img"]');
    await act(async () =>
      usePlayerStore.setState({ currentTrack: selected, status: "playing" }),
    );
    expect(indicator()?.closest("button")).toBe(row(host, selected.title));
    expect(indicator()?.getAttribute("aria-label")).toBe(
      "profile.now_playing_title",
    );
    await act(async () => usePlayerStore.setState({ status: "paused" }));
    expect(indicator()?.getAttribute("aria-label")).toBe("now_playing.paused");
    await act(async () => usePlayerStore.setState({ currentTrack: last }));
    expect(indicator()).toBeNull();
  });
});
