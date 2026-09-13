import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { shuffle } from './format';

/**
 * The playback queue mirrors YouTube's "Up next" list: opening a video from any
 * list makes that list the queue, so previous/next walk through what the user
 * was looking at.
 */
type QueueState = {
  ids: string[];
  index: number;
};

type QueueApi = {
  ids: string[];
  index: number;
  currentId: string | null;
  hasNext: boolean;
  hasPrev: boolean;
  /** Replace the queue and start at `startId` (or index 0) */
  start: (ids: string[], startId?: string) => void;
  next: () => string | null;
  prev: () => string | null;
  jumpTo: (id: string) => void;
  shuffleRemaining: () => void;
  /** Ids after the current one, in order */
  upNext: string[];
};

const QueueContext = createContext<QueueApi | null>(null);

export function QueueProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<QueueState>({ ids: [], index: -1 });

  const start = useCallback((ids: string[], startId?: string) => {
    const index = startId ? Math.max(0, ids.indexOf(startId)) : 0;
    setState({ ids, index });
  }, []);

  const next = useCallback((): string | null => {
    if (state.index + 1 >= state.ids.length) return null;
    const id = state.ids[state.index + 1];
    setState({ ids: state.ids, index: state.index + 1 });
    return id;
  }, [state]);

  const prev = useCallback((): string | null => {
    if (state.index <= 0) return null;
    const id = state.ids[state.index - 1];
    setState({ ids: state.ids, index: state.index - 1 });
    return id;
  }, [state]);

  const jumpTo = useCallback((id: string) => {
    setState((s) => {
      const i = s.ids.indexOf(id);
      if (i === -1) return { ids: [...s.ids, id], index: s.ids.length };
      return { ...s, index: i };
    });
  }, []);

  const shuffleRemaining = useCallback(() => {
    setState((s) => {
      if (s.index < 0) return s;
      const head = s.ids.slice(0, s.index + 1);
      const tail = shuffle(s.ids.slice(s.index + 1));
      return { ids: [...head, ...tail], index: s.index };
    });
  }, []);

  const api = useMemo<QueueApi>(() => {
    const currentId = state.index >= 0 ? (state.ids[state.index] ?? null) : null;
    return {
      ids: state.ids,
      index: state.index,
      currentId,
      hasNext: state.index + 1 < state.ids.length,
      hasPrev: state.index > 0,
      start,
      next,
      prev,
      jumpTo,
      shuffleRemaining,
      upNext: state.index >= 0 ? state.ids.slice(state.index + 1) : [],
    };
  }, [state, start, next, prev, jumpTo, shuffleRemaining]);

  return <QueueContext.Provider value={api}>{children}</QueueContext.Provider>;
}

export function useQueue(): QueueApi {
  const ctx = useContext(QueueContext);
  if (!ctx) throw new Error('useQueue must be used inside QueueProvider');
  return ctx;
}
