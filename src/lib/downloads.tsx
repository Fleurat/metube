import { Directory, File, Paths } from 'expo-file-system';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import type { DownloadJob, DownloadedVideo } from './types';
import { useUserData } from './userData';
import { resolveStream, type YtSearchResult } from './youtube';

/**
 * Parent-approved YouTube downloads live in the app's own documents folder
 * (not the camera roll) with a JSON manifest carrying the real title/channel:
 *   <documents>/metube/downloads.json
 *   <documents>/metube/videos/<youtubeId>.mp4
 *   <documents>/metube/thumbs/<youtubeId>.jpg
 * Jobs run one at a time; the library provider merges finished downloads.
 */

type DownloadsApi = {
  ready: boolean;
  downloads: DownloadedVideo[];
  jobs: DownloadJob[];
  totalBytes: number;
  enqueue: (video: YtSearchResult) => void;
  cancel: (youtubeId: string) => void;
  retry: (youtubeId: string) => void;
  dismissJob: (youtubeId: string) => void;
  remove: (youtubeId: string) => Promise<void>;
  isDownloaded: (youtubeId: string) => boolean;
  jobFor: (youtubeId: string) => DownloadJob | undefined;
};

const DownloadsContext = createContext<DownloadsApi | null>(null);
const IS_WEB = Platform.OS === 'web';

function root() {
  return new Directory(Paths.document, 'metube');
}
function videosDir() {
  return new Directory(root(), 'videos');
}
function thumbsDir() {
  return new Directory(root(), 'thumbs');
}
function manifestFile() {
  return new File(root(), 'downloads.json');
}

function ensureDirs() {
  for (const d of [root(), videosDir(), thumbsDir()]) {
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
  }
}

function readManifest(): DownloadedVideo[] {
  try {
    const f = manifestFile();
    if (!f.exists) return [];
    const parsed = JSON.parse(f.textSync()) as DownloadedVideo[];
    // Drop entries whose file disappeared (e.g. cleared by the OS).
    return parsed.filter((d) => {
      try {
        return new File(d.fileUri).exists;
      } catch {
        return false;
      }
    });
  } catch {
    return [];
  }
}

function writeManifest(list: DownloadedVideo[]) {
  try {
    ensureDirs();
    manifestFile().write(JSON.stringify(list));
  } catch {
    // Non-fatal: the next successful download rewrites it.
  }
}

export function DownloadsProvider({ children }: { children: React.ReactNode }) {
  const user = useUserData();
  const [downloads, setDownloads] = useState<DownloadedVideo[]>([]);
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [ready, setReady] = useState(IS_WEB);
  const queue = useRef<YtSearchResult[]>([]);
  const running = useRef(false);
  const aborters = useRef(new Map<string, AbortController>());
  const safeSearch = useRef(user.data.settings.safeSearch);
  useEffect(() => {
    safeSearch.current = user.data.settings.safeSearch;
  }, [user.data.settings.safeSearch]);

  useEffect(() => {
    if (IS_WEB) return;
    // Manifest read is synchronous file IO; defer so first paint isn't blocked.
    const t = setTimeout(() => {
      setDownloads(readManifest());
      setReady(true);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const patchJob = useCallback((youtubeId: string, patch: Partial<DownloadJob>) => {
    setJobs((list) => list.map((j) => (j.youtubeId === youtubeId ? { ...j, ...patch } : j)));
  }, []);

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

    const videoFile = new File(videosDir(), `${id}.mp4`);
    const partFile = new File(videosDir(), `${id}.part.mp4`);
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
      if (videoFile.exists) videoFile.delete();
      partFile.moveSync(videoFile, { overwrite: true });

      try {
        if (thumbFile.exists) thumbFile.delete();
        await File.downloadFileAsync(stream.thumbnailUrl || next.thumbnailUrl, thumbFile, { idempotent: true });
      } catch {
        // Poster is optional; the player still works without it.
      }

      const entry: DownloadedVideo = {
        youtubeId: id,
        title: stream.title || next.title,
        channel: stream.channel || next.channel,
        duration: stream.durationSeconds || next.durationSeconds,
        width: stream.width,
        height: stream.height,
        fileUri: videoFile.uri,
        thumbUri: thumbFile.exists ? thumbFile.uri : '',
        size: videoFile.size ?? stream.contentLength,
        downloadedAt: Date.now(),
        quality: stream.qualityLabel,
      };
      setDownloads((list) => {
        const nextList = [entry, ...list.filter((d) => d.youtubeId !== id)];
        writeManifest(nextList);
        return nextList;
      });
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

  const remove = useCallback(async (youtubeId: string) => {
    setDownloads((list) => {
      const target = list.find((d) => d.youtubeId === youtubeId);
      if (target) {
        for (const uri of [target.fileUri, target.thumbUri]) {
          try {
            if (uri) {
              const f = new File(uri);
              if (f.exists) f.delete();
            }
          } catch {
            // ignore
          }
        }
      }
      const nextList = list.filter((d) => d.youtubeId !== youtubeId);
      writeManifest(nextList);
      return nextList;
    });
    setJobs((list) => list.filter((j) => j.youtubeId !== youtubeId));
  }, []);

  const api = useMemo<DownloadsApi>(
    () => ({
      ready,
      downloads,
      jobs,
      totalBytes: downloads.reduce((s, d) => s + (d.size || 0), 0),
      enqueue,
      cancel,
      retry,
      dismissJob,
      remove,
      isDownloaded: (id) => downloads.some((d) => d.youtubeId === id),
      jobFor: (id) => jobs.find((j) => j.youtubeId === id),
    }),
    [ready, downloads, jobs, enqueue, cancel, retry, dismissJob, remove],
  );

  return <DownloadsContext.Provider value={api}>{children}</DownloadsContext.Provider>;
}

export function useDownloads(): DownloadsApi {
  const ctx = useContext(DownloadsContext);
  if (!ctx) throw new Error('useDownloads must be used inside DownloadsProvider');
  return ctx;
}
