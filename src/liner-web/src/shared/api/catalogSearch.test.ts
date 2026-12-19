import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchResponse } from "@/shared/contracts";
import {
  searchSoundCloudTracks,
  type SoundCloudSearchHit,
} from "@/shared/media/soundcloud";
import { withSoundCloudTracks } from "./catalogSearch";

vi.mock("@/shared/media/soundcloud", () => ({
  searchSoundCloudTracks: vi.fn(),
}));

const soundcloud = vi.mocked(searchSoundCloudTracks);
const hit: SoundCloudSearchHit = {
  track: {
    type: "track",
    id: "sc:100",
    title: "Love Potions",
    artists: [{ id: "sc_user_1", name: "Artist" }],
    durationMs: 173_000,
  },
  uploader: "Artist",
  plays: 100,
};
const primary: SearchResponse = {
  items: [{ ...hit.track, id: "4NRXx6U8ABQ" }],
};

beforeEach(() => {
  soundcloud.mockReset();
});

describe("withSoundCloudTracks", () => {
  it("keeps primary results and flags the SoundCloud failure", async () => {
    soundcloud.mockRejectedValue(new Error("SoundCloud unavailable"));

    await expect(
      withSoundCloudTracks("Love Potions", "all", Promise.resolve(primary)),
    ).resolves.toEqual({ ...primary, partial: true });
  });

  it("returns SoundCloud results as partial when the primary catalog fails", async () => {
    soundcloud.mockResolvedValue([hit]);

    await expect(
      withSoundCloudTracks(
        "Love Potions",
        "track",
        Promise.reject(new Error("unavailable")),
      ),
    ).resolves.toEqual({ items: [hit.track], partial: true });
  });

  it("distinguishes an empty successful search from provider failure", async () => {
    soundcloud.mockResolvedValue([]);
    await expect(
      withSoundCloudTracks("query", "all", Promise.resolve({ items: [] })),
    ).resolves.toEqual({ items: [] });
    await expect(
      withSoundCloudTracks(
        "query",
        "all",
        Promise.reject(new Error("unavailable")),
      ),
    ).resolves.toEqual({ items: [], partial: true });

    soundcloud.mockRejectedValue(new Error("SoundCloud unavailable"));
    await expect(
      withSoundCloudTracks(
        "query",
        "all",
        Promise.reject(new Error("Primary unavailable")),
      ),
    ).rejects.toThrow("Primary unavailable");
  });

  it("times out a stalled SoundCloud search without discarding primary results", async () => {
    vi.useFakeTimers();
    try {
      soundcloud.mockImplementation(
        (_, signal) =>
          new Promise((_, reject) => {
            signal?.addEventListener("abort", () => reject(signal.reason), {
              once: true,
            });
          }),
      );
      const result = withSoundCloudTracks(
        "Love Potions",
        "all",
        Promise.resolve(primary),
      );
      await vi.advanceTimersByTimeAsync(2500);
      await expect(result).resolves.toEqual({ ...primary, partial: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not look up SoundCloud tracks for other filters", async () => {
    const result = { items: [] };
    await expect(
      withSoundCloudTracks("query", "album", Promise.resolve(result)),
    ).resolves.toBe(result);
    expect(soundcloud).not.toHaveBeenCalled();
  });
});
