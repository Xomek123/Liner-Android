import type { SearchResult } from "@/shared/contracts";
import {
  isSameRecording,
  recordingProfile,
  type RecordingProfile,
} from "@/shared/media/matching";
import type { SoundCloudSearchHit } from "@/shared/media/soundcloud";
import {
  isExactSearchHit,
  isRelevantSearchHit,
  searchRelevance,
} from "./searchRelevance";
import { soundCloudHitScore } from "./soundCloudHitScore";

type TrackResult = Extract<SearchResult, { type: "track" }>;

interface ScoredTrack {
  track: TrackResult;
  publisherArtist?: string;
  exact: boolean;
  score: number;
}

function isTrack(item: SearchResult): item is TrackResult {
  return item.type === "track";
}

function placeTracks(
  primary: SearchResult[],
  tracks: TrackResult[],
): SearchResult[] {
  const trackSlots = primary.filter(isTrack).length;
  if (trackSlots === 0) {
    const anchor = Math.min(1, primary.length);
    return [...primary.slice(0, anchor), ...tracks, ...primary.slice(anchor)];
  }
  let index = 0;
  return primary.flatMap((item): SearchResult[] => {
    if (!isTrack(item)) return [item];
    const start = index++;
    return tracks.slice(start, index === trackSlots ? undefined : index);
  });
}

export function mergeSoundCloudTracks(
  query: string,
  primary: SearchResult[],
  soundcloud: SoundCloudSearchHit[],
): SearchResult[] {
  if (soundcloud.length === 0) return primary;
  const ranked: ScoredTrack[] = primary.filter(isTrack).map((track, rank) => ({
    track,
    exact: isExactSearchHit(query, track),
    score: searchRelevance(query, track, rank),
  }));
  soundcloud.forEach((hit, rank) => {
    const { track, publisherArtist } = hit;
    if (!isRelevantSearchHit(query, track, publisherArtist)) return;
    ranked.push({
      track,
      publisherArtist,
      exact: isExactSearchHit(query, track, publisherArtist),
      score: soundCloudHitScore(query, hit, rank),
    });
  });
  // Compare all tracks together; a result later in one provider's list can
  // still be a better match than the first result from either provider.
  ranked.sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score);
  const kept: RecordingProfile[] = [];
  const unique = ranked.filter(({ track, publisherArtist }) => {
    const profile = recordingProfile(track, publisherArtist);
    if (kept.some((other) => isSameRecording(profile, other))) return false;
    kept.push(profile);
    return true;
  });
  return placeTracks(
    primary,
    unique.map(({ track }) => track),
  );
}
