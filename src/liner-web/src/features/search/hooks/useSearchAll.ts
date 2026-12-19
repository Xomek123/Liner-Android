import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type ApiSearchItem,
  type PublicPlaylistSearchItem,
  type PublicProfileSearchItem,
} from "@/shared/api";

export interface LinerProfileSearchResultItem {
  type: "profile";
  id: string;
  username: string | null;
  displayName: string | null;
  title: string;
  coverUrl: string;
  bio: string | null;
}

export interface LinerPlaylistSearchResultItem {
  type: "playlist";
  isLinerPlaylist: true;
  id: string;
  title: string;
  coverUrl: string;
  totalTracks: number;
  durationMs: number;
  owner: string;
  ownerUsername: string | null;
}

export type MixedSearchAllItem =
  ApiSearchItem | LinerProfileSearchResultItem | LinerPlaylistSearchResultItem;

export interface UseSearchAllOptions {
  enabled: boolean;
  limit: number;
  debounceMs: number;
}

export interface UseSearchAllResult {
  items: MixedSearchAllItem[];
  loading: boolean;
  hasLoaded: boolean;
  issue?: "partial" | "unavailable";
  runNow: () => void;
}

function toProfileItem(
  profile: PublicProfileSearchItem,
): LinerProfileSearchResultItem {
  return {
    type: "profile",
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    title:
      profile.displayName || (profile.username ? `@${profile.username}` : ""),
    coverUrl: profile.avatarUrl ?? "",
    bio: profile.bio,
  };
}

export function toLinerPlaylistItem(
  entry: PublicPlaylistSearchItem,
): LinerPlaylistSearchResultItem {
  const owner =
    entry.owner.displayName ||
    (entry.owner.username ? `@${entry.owner.username}` : "");
  return {
    type: "playlist",
    isLinerPlaylist: true,
    id: entry.playlist.id,
    title: entry.playlist.title,
    coverUrl: entry.playlist.coverUrls[0] ?? "",
    totalTracks: entry.playlist.trackCount,
    durationMs: entry.playlist.durationMs,
    owner,
    ownerUsername: entry.owner.username,
  };
}

function mixAllResults(
  q: string,
  catalogItems: ApiSearchItem[],
  profiles: LinerProfileSearchResultItem[],
  linerPlaylists: LinerPlaylistSearchResultItem[],
): MixedSearchAllItem[] {
  const cleanQuery = q.trim().replace(/^@+/, "").toLowerCase();
  const isHandleQuery = q.trim().startsWith("@");
  const hasExactUser = profiles.some(
    (p) => p.username?.toLowerCase() === cleanQuery,
  );

  // If the user explicitly typed @handle or matched an exact username, surface profiles at the top
  if (isHandleQuery || hasExactUser) {
    return [
      ...profiles.slice(0, 3),
      ...catalogItems.slice(0, 4),
      ...linerPlaylists.slice(0, 2),
      ...catalogItems.slice(4),
      ...profiles.slice(3),
      ...linerPlaylists.slice(2),
    ];
  }

  // Otherwise interleave top Liner users & public playlists naturally after top catalog hits
  return [
    ...catalogItems.slice(0, 3),
    ...profiles.slice(0, 2),
    ...linerPlaylists.slice(0, 2),
    ...catalogItems.slice(3),
    ...profiles.slice(2),
    ...linerPlaylists.slice(2),
  ];
}

export function useSearchAll(
  query: string,
  options: UseSearchAllOptions,
): UseSearchAllResult {
  const [result, setResult] = useState<
    Omit<UseSearchAllResult, "runNow"> & { query: string }
  >();
  const latestRequestId = useRef(0);
  const lastCompleteQuery = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const trimmed = query.trim();
  const shouldRunSearch = options.enabled && trimmed.length >= 2;

  const runRequest = useCallback((q: string) => {
    const requestId = ++latestRequestId.current;
    lastCompleteQuery.current = "";
    let pending = 3;
    let failed = 0;
    let catalogPartial = false;
    let catalog: ApiSearchItem[] = [];
    let profiles: LinerProfileSearchResultItem[] = [];
    let playlists: LinerPlaylistSearchResultItem[] = [];

    const publish = () => {
      if (requestId !== latestRequestId.current) return;
      if (!pending && !failed && !catalogPartial) lastCompleteQuery.current = q;
      setResult({
        query: q,
        items: mixAllResults(q, catalog, profiles, playlists),
        loading: pending > 0,
        hasLoaded: pending === 0,
        issue:
          failed === 3
            ? "unavailable"
            : failed || catalogPartial
              ? "partial"
              : undefined,
      });
    };

    const collect = async (load: () => Promise<void>) => {
      try {
        await load();
      } catch {
        failed += 1;
      } finally {
        pending -= 1;
        publish();
      }
    };

    publish();
    void collect(async () => {
      const response = await api.search(q, "all");
      catalog = response.items;
      catalogPartial = Boolean(response.partial);
    });
    void collect(async () => {
      const response = await api.searchProfiles(q, 5);
      profiles = (response.items ?? []).map(toProfileItem);
    });
    void collect(async () => {
      const response = await api.searchPublicPlaylists(q, 5);
      playlists = (response.items ?? []).map(toLinerPlaylistItem);
    });
  }, []);

  useEffect(() => {
    if (trimmed.length < 2) {
      lastCompleteQuery.current = "";
      setResult(undefined);
    }
    if (!shouldRunSearch) return;

    if (lastCompleteQuery.current !== trimmed) {
      setResult(undefined);
      timer.current = setTimeout(() => runRequest(trimmed), options.debounceMs);
    }
    return () => {
      clearTimeout(timer.current);
      latestRequestId.current += 1;
    };
  }, [options.debounceMs, runRequest, shouldRunSearch, trimmed]);

  const runNow = useCallback(() => {
    if (!shouldRunSearch) return;
    clearTimeout(timer.current);
    runRequest(trimmed);
  }, [runRequest, shouldRunSearch, trimmed]);

  const current =
    shouldRunSearch && result?.query === trimmed ? result : undefined;
  return {
    items: current?.items ?? [],
    loading: current?.loading ?? shouldRunSearch,
    hasLoaded: current?.hasLoaded ?? false,
    issue: current?.issue,
    runNow,
  };
}
