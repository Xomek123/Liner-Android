import { memo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { usePlayerStore } from "@/features/player/store/playerStore";
import SongCardWithMenu from "@/features/player/ui/SongCardWithMenu";
import { useTranslation } from "@/languages";
import type { Track } from "@/shared/types";

type SearchTrack = Track & { _type: "track" };

function queueFromResults(
  items: SearchResultsListProps["items"],
  index: number,
) {
  const selected: SearchTrack = items[index];
  const queue: Track[] = [selected];
  const seen = new Set([selected.id]);
  for (const item of items.slice(index + 1)) {
    if (item._type !== "track" || !item.id || item.unavailable) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    queue.push(item);
  }
  return queue;
}
import { ProfileAvatar } from "./ProfileAvatar";

export interface SearchResultsListProps {
  items: any[];
  isArtistSearchFilter: boolean;
  isPlaylistSearchFilter: boolean;
  isUserSearchFilter?: boolean;
  onPlayFromSearch: (track: Track, queue: Track[]) => void;
  onNavigateItem: (item: any) => void;
  onScroll?: () => void;
  maskStyle?: React.CSSProperties;
  partialWarning?: string | null;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

export const SearchResultsList = memo(function SearchResultsList({
  items,
  isArtistSearchFilter,
  isPlaylistSearchFilter,
  isUserSearchFilter = false,
  onPlayFromSearch,
  onNavigateItem,
  onScroll,
  maskStyle,
  partialWarning,
  scrollRef,
}: SearchResultsListProps) {
  const { t } = useTranslation();
  const currentTrackId = usePlayerStore((state) => state.currentTrack?.id);
  const playbackStatus = usePlayerStore((state) => state.status);
  const internalRef = useRef<HTMLDivElement>(null);
  const containerRef = scrollRef ?? internalRef;

  // accurate 64px card estimate with 6px gap prevents overlap and restores spacing
  const rowVirtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => containerRef.current,
    estimateSize: () => 64,
    getItemKey: (index) => items[index]?.id || index,
    gap: 6,
    overscan: 5,
  });

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="h-full overflow-y-auto px-[14px] pt-[8px] pb-[14px]"
      style={maskStyle}
    >
      <div
        className="relative w-full"
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
        }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const it = items[virtualRow.index];
          if (!it) return null;

          const isProfile = isUserSearchFilter || it._type === "profile";
          const isArtist =
            !isProfile &&
            (isArtistSearchFilter ||
              it._type === "artist" ||
              it.followers !== undefined);
          const isAlbumOrPlaylist =
            !isProfile &&
            (isPlaylistSearchFilter ||
              it._type === "playlist" ||
              it._type === "album");

          const trackCount = it.totalTracks ?? it.total_tracks;
          const subtitle = isProfile
            ? it.username && it.displayName
              ? `@${it.username}`
              : it.bio || (it.username ? `@${it.username}` : "")
            : isArtist && it.followers
              ? t("common.followers", { count: it.followers.toLocaleString() })
              : it.isLinerPlaylist
                ? [
                    it.owner || "",
                    trackCount !== undefined
                      ? `${trackCount} ${t("common.tracks")}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : isAlbumOrPlaylist && trackCount !== undefined
                  ? `${trackCount} ${t("common.tracks")}`
                  : it.artists || it.artist || it.owner || "";

          const isTrack = it._type === "track";
          const isPlaying = playbackStatus === "playing";
          const showPlayback =
            isTrack &&
            it.id === currentTrackId &&
            (isPlaying || playbackStatus === "paused");
          const durationMs = it.durationMs ?? it.duration_ms;
          const durationStr = durationMs
            ? `${Math.floor(durationMs / 60000)}:${Math.floor(
                (durationMs % 60000) / 1000,
              )
                .toString()
                .padStart(2, "0")}`
            : "";

          return (
            <div
              key={virtualRow.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${virtualRow.start}px)`,
              }}
            >
              {isProfile ? (
                <button
                  type="button"
                  onClick={() => onNavigateItem(it)}
                  className="flex h-[64px] w-full cursor-pointer items-center gap-[12px] rounded-item border-0 bg-transparent px-[8px] text-left transition-colors duration-150 hover:bg-fill-subtle active:scale-[0.99]"
                >
                  <ProfileAvatar
                    displayName={it.displayName}
                    username={it.username}
                    title={it.title || it.name}
                    avatarUrl={it.coverUrl || it.imageUrl}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-[2px] leading-tight">
                    <span className="truncate text-title font-[500] text-text-primary">
                      {it.title || it.name || it.displayName || ""}
                    </span>
                    {subtitle ? (
                      <span className="truncate text-body text-text-secondary">
                        {subtitle}
                      </span>
                    ) : null}
                  </div>
                </button>
              ) : (
                <SongCardWithMenu
                  id={it.id}
                  title={it.title || it.name || ""}
                  artistId={it.artistId ?? it.artist_id}
                  artistList={it.artistList}
                  artists={subtitle}
                  coverUrl={it.coverUrl || it.imageUrl || ""}
                  explicit={it.explicit}
                  imageShape={isArtist ? "circle" : "square"}
                  duration={durationStr}
                  durationMs={durationMs}
                  searchType={it._type}
                  showSource={isTrack}
                  totalTracks={trackCount}
                  unavailable={isTrack && it.unavailable}
                  trailingAction={
                    showPlayback ? (
                      <span
                        role="img"
                        aria-label={t(
                          isPlaying
                            ? "profile.now_playing_title"
                            : "now_playing.paused",
                        )}
                        className={`flex h-[14px] w-[14px] shrink-0 items-center justify-center ${isPlaying ? "text-accent-primary" : "text-text-tertiary"}`}
                      >
                        <span
                          aria-hidden
                          className={
                            isPlaying
                              ? "h-[8px] w-[3px] rounded-full bg-current shadow-[5px_2px_0_currentColor,-5px_1px_0_currentColor]"
                              : "h-[8px] w-[8px] border-x-[2px] border-current"
                          }
                        />
                      </span>
                    ) : undefined
                  }
                  onPlay={
                    isTrack
                      ? () =>
                          onPlayFromSearch(
                            it,
                            queueFromResults(items, virtualRow.index),
                          )
                      : () => onNavigateItem(it)
                  }
                  onNavigate={() => onNavigateItem(it)}
                />
              )}
            </div>
          );
        })}
      </div>
      {partialWarning ? (
        <div className="text-accent-tertiary text-caption px-[8px] py-[6px] mt-[6px]">
          {partialWarning}
        </div>
      ) : null}
    </div>
  );
});

export default SearchResultsList;
