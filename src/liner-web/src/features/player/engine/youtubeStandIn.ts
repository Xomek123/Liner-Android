import { searchRaw, toVideoId } from "@/shared/youtube";
import { findCatalogMatch } from "@/shared/media/matching";
import { normalizeTrackString } from "@/shared/media/matching/phonetic";
import { toSoundCloudTrackId } from "@/shared/media/soundcloud";
import type { PlayableTrack } from "./playbackStream";

const matchedVideoIds = new Map<string, string>();

export function clearYoutubeStandInCache(): void {
  matchedVideoIds.clear();
}

function titleWithoutArtist(title: string, artist: string): string {
  const prefix = title.match(/^(.+?)\s+[-–—]\s+/);
  return prefix && normalizeTrackString(prefix[1]) === artist
    ? title.slice(prefix[0].length)
    : title;
}

async function findVerifiedSoundCloudStandIn(
  track: PlayableTrack,
  signal?: AbortSignal,
): Promise<string | null> {
  const artist = track.artistList?.[0]?.name || track.artists;
  const artistKey = normalizeTrackString(artist);
  const title = titleWithoutArtist(track.title, artistKey);
  const titleKey = normalizeTrackString(title);
  if (!artistKey || !titleKey || !(track.durationMs > 0)) return null;

  // Playback must not use the import matcher's title-only or fuzzy artist rules.
  const key = JSON.stringify([track.id, artistKey, titleKey, track.durationMs]);
  const remembered = matchedVideoIds.get(key);
  if (remembered) return remembered;
  const candidates = await searchRaw(
    `${artist} ${title}`.trim(),
    "track",
    signal,
  );
  signal?.throwIfAborted();
  for (const candidate of candidates) {
    if (candidate.type !== "track" || candidate.audioVariant) continue;
    const durationMs = candidate.durationMs ?? 0;
    if (
      normalizeTrackString(candidate.artists[0]?.name ?? "") !== artistKey ||
      normalizeTrackString(titleWithoutArtist(candidate.title, artistKey)) !==
        titleKey ||
      !(durationMs > 0) ||
      Math.abs(durationMs - track.durationMs) > 3_000
    )
      continue;
    const videoId = toVideoId(candidate.id);
    if (!videoId) continue;
    matchedVideoIds.set(key, videoId);
    return videoId;
  }
  return null;
}

export async function findYoutubeStandIn(
  track: PlayableTrack,
  signal?: AbortSignal,
): Promise<string | null> {
  signal?.throwIfAborted();
  if (toSoundCloudTrackId(track.id))
    return findVerifiedSoundCloudStandIn(track, signal);
  const remembered = matchedVideoIds.get(track.id);
  if (remembered) return remembered;
  const artist = track.artists.trim();
  if (!track.title.trim()) return null;
  const outcome = await findCatalogMatch(
    {
      sourceId: track.id,
      title: track.title,
      artists: artist ? [artist] : [],
      ...(track.durationMs > 0 ? { durationMs: track.durationMs } : {}),
    },
    signal,
  );
  if (outcome.status !== "approved") return null;
  const videoId = toVideoId(outcome.track.id);
  if (videoId) matchedVideoIds.set(track.id, videoId);
  return videoId;
}
