import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { DEFAULT_SETTINGS, type HistoryEntry, type PlaybackSettings, type UserData } from './types';

const STORAGE_KEY = 'metube.userdata.v1';

const EMPTY: UserData = {
  history: {},
  liked: [],
  disliked: [],
  watchLater: [],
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
    }),
    [data, ready, historyList, recordPlay, savePosition, removeFromHistory, clearHistory, toggleLike, toggleDislike, toggleWatchLater, updateSettings],
  );

  return <UserDataContext.Provider value={api}>{children}</UserDataContext.Provider>;
}

export function useUserData(): UserDataApi {
  const ctx = useContext(UserDataContext);
  if (!ctx) throw new Error('useUserData must be used inside UserDataProvider');
  return ctx;
}
