import type { Track } from "@/shared/contracts";
import { cleanSearchTitle } from "./junk";
import { normalizeTrackString } from "./phonetic";

const MAX_DURATION_DELTA_MS = 2_000;
const UPLOAD_SUFFIX = /\s*[([]\s*free\s*(?:dl|download)\s*[)\]]\s*$/i;
const CREDIT_SEPARATOR = /(?:\s+-\s+|\s*[–—]\s*)/;

export interface RecordingProfile {
  id: string;
  title: string;
  artists: string;
  durationMs: number;
}

export function recordingProfile(
  track: Track,
  publisherArtist?: string,
): RecordingProfile {
  const title = cleanSearchTitle(track.title).replace(UPLOAD_SUFFIX, "");
  const publisher = publisherArtist && normalizeTrackString(publisherArtist);
  const credits = publisher
    ? [publisher]
    : track.artists.map((artist) => normalizeTrackString(artist.name));
  const artists = [...new Set(credits.filter(Boolean))].sort().join("\n");
  const split = CREDIT_SEPARATOR.exec(title);
  // A title prefix is ambiguous unless it agrees with the credited artist.
  const hasArtistPrefix =
    split &&
    artists &&
    normalizeTrackString(title.slice(0, split.index)) === artists;
  return {
    id: track.id,
    title: normalizeTrackString(
      hasArtistPrefix ? title.slice(split.index + split[0].length) : title,
    ),
    artists,
    durationMs: track.durationMs ?? 0,
  };
}

export function isSameRecording(
  left: RecordingProfile,
  right: RecordingProfile,
): boolean {
  return (
    left.id === right.id ||
    (left.title !== "" &&
      left.title === right.title &&
      left.artists !== "" &&
      left.artists === right.artists &&
      left.durationMs > 0 &&
      right.durationMs > 0 &&
      Math.abs(left.durationMs - right.durationMs) <= MAX_DURATION_DELTA_MS)
  );
}
