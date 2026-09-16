import { Directory, File, Paths } from 'expo-file-system';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { makeFilename, saveToFolder } from './store';
import type { DownloadJob, DownloadedVideo } from './types';
import { useUserData } from './userData';
import { resolveStream, type YtSearchResult } from './youtube';

/**
 * YouTube download queue. The MP4 ends up in the user-visible MeTube folder
 * (see store.ts); what stays app-private is the metadata that a bare file
 * can't carry — real title, channel, poster:
 *   <documents>/metube/downloads.json
 *   <documents>/metube/thumbs/<youtubeId>.jpg
 * Jobs run one at a time. `version` ticks whenever the folder contents change
 * so the library provider knows to rescan.
 */

type DownloadsApi = {
  ready: boolean;
  /** Metadata by YouTube id */
  manifest: Record<string, DownloadedVideo>;
  /** Increments whenever a file is added to / removed from the MeTube folder */
  version: number;
  jobs: DownloadJob[];
  enqueue: (video: YtSearchResult) => void;
  cancel: (youtubeId: string) => void;
  retry: (youtubeId: string) => void;
  dismissJob: (youtubeId: string) => void;
  /** Drops metadata (and poster) for a video that's no longer in the folder */
  forget: (youtubeId: string) => void;
  /** Call after deleting a file so the library rescans */
  notifyChanged: () => void;
  jobFor: (youtubeId: string) => DownloadJob | undefined;
};

const DownloadsContext = createContext<DownloadsApi | null>(null);
const IS_WEB = Platform.OS === 'web';

function root() {
  return new Directory(Paths.document, 'metube');
}
function thumbsDir() {
  return new Directory(root(), 'thumbs');
}
function tempDir() {
  return new Directory(Paths.cache, 'metube-downloads');
}
function manifestFile() {
  return new File(root(), 'downloads.json');
}

function ensureDirs() {
  for (const d of [root(), thumbsDir(), tempDir()]) {
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
  }
}

function readManifest(): DownloadedVideo[] {
  try {
    const f = manifestFile();
    if (!f.exists) return [];
    const parsed = JSON.parse(f.textSync());
    return Array.isArray(parsed) ? (parsed as DownloadedVideo[]) : [];
  } catch {
    return [];
  }
}

function writeManifest(map: Record<string, DownloadedVideo>) {
  try {
    ensureDirs();
    manifestFile().write(JSON.stringify(Object.values(map)));
  } catch {
    // Non-fatal: the next successful download rewrites it.
  }
}

/**
 * Pre-1.1 builds kept the MP4s inside the app container. Move any that still
 * exist into the MeTube folder so nothing the parent downloaded disappears.
 */
async function migrateLegacyFiles(entries: DownloadedVideo[]): Promise<DownloadedVideo[]> {
  const out: DownloadedVideo[] = [];
  for (const e of entries) {
    if (!e.fileUri) {
      out.push(e);
      continue;
    }
    try {
      const legacy = new File(e.fileUri);
      if (legacy.exists) {
        const filename = makeFilename(e.title, e.youtubeId);
        const stored = await saveToFolder(legacy, filename);
        out.push({ ...e, filename, size: stored.size || e.size, fileUri: undefined });
        continue;
      }
    } catch {
      // Couldn't move it — fall through and keep whatever metadata we have.
    }
    if (e.filename) out.push({ ...e, fileUri: undefined });
  }
  return out;
}

export function DownloadsProvider({ children }: { children: React.ReactNode }) {
  const user = useUserData();
  const [manifest, setManifest] = useState<Record<string, DownloadedVideo>>({});
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [ready, setReady] = useState(IS_WEB);
  const [version, setVersion] = useState(0);
  const queue = useRef<YtSearchResult[]>([]);
  const running = useRef(false);
  const aborters = useRef(new Map<string, AbortController>());
  const safeSearch = useRef(user.data.settings.safeSearch);
  useEffect(() => {
    safeSearch.current = user.data.settings.safeSearch;
  }, [user.data.settings.safeSearch]);

  useEffect(() => {
    if (IS_WEB) return;
    let alive = true;
    (async () => {
      const entries = readManifest();
      const needsMigration = entries.some((e) => e.fileUri);
      const finalEntries = needsMigration ? await migrateLegacyFiles(entries) : entries;
      const map: Record<string, DownloadedVideo> = {};
      for (const e of finalEntries) map[e.youtubeId] = e;
      if (needsMigration) writeManifest(map);
      if (!alive) return;
      setManifest(map);
      setReady(true);
      if (needsMigration) setVersion((v) => v + 1);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const patchJob = useCallback((youtubeId: string, patch: Partial<DownloadJob>) => {
    setJobs((list) => list.map((j) => (j.youtubeId === youtubeId ? { ...j, ...patch } : j)));
  }, []);

  const notifyChanged = useCallback(() => setVersion((v) => v + 1), []);

  // The queue runner re-invokes itself when a job finishes; go through a ref so the
  // callback doesn't have to reference its own binding.
  const runNextRef = useRef<() => Promise<void>>(async () => {});

  const runNext = useCallback(async () => {
    if (running.current) return;
    const next = queue.current.shift();
    if (!next) return;
    running.current = true;
    const id = next.id;
    const aborter = new AbortController();
    aborters.current.set(id, aborter);

    const partFile = new File(tempDir(), `${id}.part.mp4`);
    const thumbFile = new File(thumbsDir(), `${id}.jpg`);

    try {
      ensureDirs();
      patchJob(id, { status: 'resolving' });
      const stream = await resolveStream(id, safeSearch.current);
      if (aborter.signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      patchJob(id, { status: 'downloading', totalBytes: stream.contentLength, title: stream.title, channel: stream.channel || next.channel });
      if (partFile.exists) partFile.delete();
      let lastEmit = 0;
      const task = File.createDownloadTask(stream.url, partFile, {
        signal: aborter.signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          const now = Date.now();
          if (now - lastEmit < 250 && bytesWritten < totalBytes) return;
          lastEmit = now;
          const total = totalBytes || stream.contentLength || 0;
          patchJob(id, { bytesWritten, totalBytes: total, progress: total > 0 ? Math.min(1, bytesWritten / total) : 0 });
        },
      });
      const result = await task.downloadAsync();
      if (!result) throw new DOMException('Cancelled', 'AbortError');

      const title = stream.title || next.title;
      const filename = makeFilename(title, id);
      const stored = await saveToFolder(partFile, filename);

      try {
        if (thumbFile.exists) thumbFile.delete();
        await File.downloadFileAsync(stream.thumbnailUrl || next.thumbnailUrl, thumbFile, { idempotent: true });
      } catch {
        // Poster is optional; a frame from the file is used instead.
      }

      const entry: DownloadedVideo = {
        youtubeId: id,
        title,
        channel: stream.channel || next.channel,
        duration: stream.durationSeconds || next.durationSeconds,
        width: stream.width,
        height: stream.height,
        filename: stored.filename,
        thumbUri: thumbFile.exists ? thumbFile.uri : '',
        size: stored.size || stream.contentLength,
        downloadedAt: Date.now(),
        quality: stream.qualityLabel,
      };
      setManifest((map) => {
        const nextMap = { ...map, [id]: entry };
        writeManifest(nextMap);
        return nextMap;
      });
      setVersion((v) => v + 1);
      patchJob(id, { status: 'done', progress: 1 });
    } catch (e) {
      try {
        if (partFile.exists) partFile.delete();
      } catch {
        // ignore
      }
      const cancelled = aborter.signal.aborted || (e instanceof Error && e.name === 'AbortError');
      patchJob(id, {
        status: cancelled ? 'cancelled' : 'error',
        error: cancelled ? undefined : e instanceof Error ? e.message : String(e),
      });
    } finally {
      aborters.current.delete(id);
      running.current = false;
      void runNextRef.current();
    }
  }, [patchJob]);

  useEffect(() => {
    runNextRef.current = runNext;
  }, [runNext]);

  const enqueue = useCallback(
    (video: YtSearchResult) => {
      const id = video.id;
      setJobs((list) => [
        {
          youtubeId: id,
          title: video.title,
          channel: video.channel,
          thumbnailUrl: video.thumbnailUrl,
          status: 'queued',
          progress: 0,
          bytesWritten: 0,
          totalBytes: 0,
          startedAt: Date.now(),
        },
        ...list.filter((j) => j.youtubeId !== id),
      ]);
      queue.current = [...queue.current.filter((q) => q.id !== id), video];
      void runNext();
    },
    [runNext],
  );

  const cancel = useCallback(
    (youtubeId: string) => {
      queue.current = queue.current.filter((q) => q.id !== youtubeId);
      const aborter = aborters.current.get(youtubeId);
      if (aborter) aborter.abort();
      else patchJob(youtubeId, { status: 'cancelled' });
    },
    [patchJob],
  );

  const retry = useCallback(
    (youtubeId: string) => {
      const job = jobs.find((j) => j.youtubeId === youtubeId);
      if (!job) return;
      enqueue({
        id: youtubeId,
        title: job.title,
        channel: job.channel,
        thumbnailUrl: job.thumbnailUrl,
        durationSeconds: 0,
        durationText: '',
        viewsText: '',
        publishedText: '',
        isLive: false,
      });
    },
    [jobs, enqueue],
  );

  const dismissJob = useCallback((youtubeId: string) => {
    setJobs((list) => list.filter((j) => j.youtubeId !== youtubeId));
  }, []);

  const forget = useCallback((youtubeId: string) => {
    setManifest((map) => {
      if (!map[youtubeId]) return map;
      const entry = map[youtubeId];
      try {
        if (entry.thumbUri) {
          const f = new File(entry.thumbUri);
          if (f.exists) f.delete();
        }
      } catch {
        // ignore
      }
      const { [youtubeId]: _removed, ...rest } = map;
      writeManifest(rest);
      return rest;
    });
    setJobs((list) => list.filter((j) => j.youtubeId !== youtubeId || j.status !== 'done'));
  }, []);

  const api = useMemo<DownloadsApi>(
    () => ({
      ready,
      manifest,
      version,
      jobs,
      enqueue,
      cancel,
      retry,
      dismissJob,
      forget,
      notifyChanged,
      jobFor: (id) => jobs.find((j) => j.youtubeId === id),
    }),
    [ready, manifest, version, jobs, enqueue, cancel, retry, dismissJob, forget, notifyChanged],
  );

  return <DownloadsContext.Provider value={api}>{children}</DownloadsContext.Provider>;
}

export function useDownloads(): DownloadsApi {
  const ctx = useContext(DownloadsContext);
  if (!ctx) throw new Error('useDownloads must be used inside DownloadsProvider');
  return ctx;
}
