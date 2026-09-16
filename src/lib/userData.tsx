import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, type HistoryEntry, type PlaybackSettings, type Playlist, type UserData } from './types';

const STORAGE_KEY = 'metube.userdata.v1';

const EMPTY: UserData = {
  history: {},
  liked: [],
  disliked: [],
  watchLater: [],
  playlists: [],
  settings: DEFAULT_SETTINGS,
};

type UserDataApi = {
  data: UserData;
  ready: boolean;
  recordPlay: (id: string, duration: number) => void;
  savePosition: (id: string, position: number, duration: number) => void;
  removeFromHistory: (id: string) => void;
  clearHistory: () => void;
  toggleLike: (id: string) => void;
  toggleDislike: (id: string) => void;
  toggleWatchLater: (id: string) => void;
  updateSettings: (patch: Partial<PlaybackSettings>) => void;
  isLiked: (id: string) => boolean;
  isDisliked: (id: string) => boolean;
  isWatchLater: (id: string) => boolean;
  historyFor: (id: string) => HistoryEntry | undefined;
  /** Sorted newest first */
  historyList: HistoryEntry[];
  // Playlists
  createPlaylist: (name: string, videoIds?: string[]) => string;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  /** Adds (or removes, if present) a video to a playlist */
  togglePlaylistVideo: (playlistId: string, videoId: string) => void;
  /** Moves a video one step up (-1) or down (+1) inside a playlist */
  movePlaylistVideo: (playlistId: string, videoId: string, direction: -1 | 1) => void;
  playlistsWith: (videoId: string) => Set<string>;
};

const UserDataContext = createContext<UserDataApi | null>(null);

function toggleInList(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [id, ...list];
}

export function UserDataProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<UserData>(EMPTY);
  const [ready, setReady] = useState(false);
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw && !cancelled) {
          const parsed = JSON.parse(raw) as Partial<UserData>;
          setData({
            history: parsed.history ?? {},
            liked: parsed.liked ?? [],
            disliked: parsed.disliked ?? [],
            watchLater: parsed.watchLater ?? [],
            playlists: parsed.playlists ?? [],
            settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          });
        }
      } catch {
        // Corrupt store — start fresh rather than crash.
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced persistence: position updates arrive several times a second.
  useEffect(() => {
    if (!ready) return;
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
    }, 400);
    return () => {
      if (persistTimer.current) clearTimeout(persistTimer.current);
    };
  }, [data, ready]);

  const recordPlay = useCallback((id: string, duration: number) => {
    setData((d) => {
      const prev = d.history[id];
      return {
        ...d,
        history: {
          ...d.history,
          [id]: {
            id,
            watchedAt: Date.now(),
            position: prev?.position ?? 0,
            duration: duration || prev?.duration || 0,
            plays: (prev?.plays ?? 0) + 1,
          },
        },
      };
    });
  }, []);

  const savePosition = useCallback((id: string, position: number, duration: number) => {
    setData((d) => {
      const prev = d.history[id];
      // Treat the last few seconds as "finished" so the resume bar resets, like YouTube.
      const finished = duration > 0 && duration - position < 5;
      const nextPos = finished ? 0 : position;
      if (prev && Math.abs(prev.position - nextPos) < 1 && prev.duration === duration) return d;
      return {
        ...d,
        history: {
          ...d.history,
          [id]: {
            id,
            watchedAt: prev?.watchedAt ?? Date.now(),
            position: nextPos,
            duration: duration || prev?.duration || 0,
            plays: prev?.plays ?? 1,
          },
        },
      };
    });
  }, []);

  const removeFromHistory = useCallback((id: string) => {
    setData((d) => {
      const { [id]: _removed, ...rest } = d.history;
      return { ...d, history: rest };
    });
  }, []);

  const clearHistory = useCallback(() => setData((d) => ({ ...d, history: {} })), []);

  const toggleLike = useCallback((id: string) => {
    setData((d) => ({
      ...d,
      liked: toggleInList(d.liked, id),
      disliked: d.disliked.filter((x) => x !== id),
    }));
  }, []);

  const toggleDislike = useCallback((id: string) => {
    setData((d) => ({
      ...d,
      disliked: toggleInList(d.disliked, id),
      liked: d.liked.filter((x) => x !== id),
    }));
  }, []);

  const toggleWatchLater = useCallback((id: string) => {
    setData((d) => ({ ...d, watchLater: toggleInList(d.watchLater, id) }));
  }, []);

  const updateSettings = useCallback((patch: Partial<PlaybackSettings>) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  }, []);

  const createPlaylist = useCallback((name: string, videoIds: string[] = []) => {
    const id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();
    const playlist: Playlist = { id, name: name.trim() || 'New playlist', videoIds: Array.from(new Set(videoIds)), createdAt: now, updatedAt: now };
    setData((d) => ({ ...d, playlists: [playlist, ...d.playlists] }));
    return id;
  }, []);

  const patchPlaylist = useCallback((id: string, fn: (p: Playlist) => Playlist) => {
    setData((d) => ({ ...d, playlists: d.playlists.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p)) }));
  }, []);

  const renamePlaylist = useCallback((id: string, name: string) => patchPlaylist(id, (p) => ({ ...p, name: name.trim() || p.name })), [patchPlaylist]);

  const deletePlaylist = useCallback((id: string) => {
    setData((d) => ({ ...d, playlists: d.playlists.filter((p) => p.id !== id) }));
  }, []);

  const togglePlaylistVideo = useCallback(
    (playlistId: string, videoId: string) =>
      patchPlaylist(playlistId, (p) => ({
        ...p,
        videoIds: p.videoIds.includes(videoId) ? p.videoIds.filter((v) => v !== videoId) : [...p.videoIds, videoId],
      })),
    [patchPlaylist],
  );

  const movePlaylistVideo = useCallback(
    (playlistId: string, videoId: string, direction: -1 | 1) =>
      patchPlaylist(playlistId, (p) => {
        const from = p.videoIds.indexOf(videoId);
        const to = from + direction;
        if (from === -1 || to < 0 || to >= p.videoIds.length) return p;
        const ids = p.videoIds.slice();
        [ids[from], ids[to]] = [ids[to], ids[from]];
        return { ...p, videoIds: ids };
      }),
    [patchPlaylist],
  );

  const historyList = useMemo(
    () => Object.values(data.history).sort((a, b) => b.watchedAt - a.watchedAt),
    [data.history],
  );

  const api = useMemo<UserDataApi>(
    () => ({
      data,
      ready,
      recordPlay,
      savePosition,
      removeFromHistory,
      clearHistory,
      toggleLike,
      toggleDislike,
      toggleWatchLater,
      updateSettings,
      isLiked: (id) => data.liked.includes(id),
      isDisliked: (id) => data.disliked.includes(id),
      isWatchLater: (id) => data.watchLater.includes(id),
      historyFor: (id) => data.history[id],
      historyList,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      togglePlaylistVideo,
      movePlaylistVideo,
      playlistsWith: (videoId) => new Set(data.playlists.filter((p) => p.videoIds.includes(videoId)).map((p) => p.id)),
    }),
    [data, ready, historyList, recordPlay, savePosition, removeFromHistory, clearHistory, toggleLike, toggleDislike, toggleWatchLater, updateSettings, createPlaylist, renamePlaylist, deletePlaylist, togglePlaylistVideo, movePlaylistVideo],
  );

  return <UserDataContext.Provider value={api}>{children}</UserDataContext.Provider>;
}

export function useUserData(): UserDataApi {
  const ctx = useContext(UserDataContext);
  if (!ctx) throw new Error('useUserData must be used inside UserDataProvider');
  return ctx;
}
