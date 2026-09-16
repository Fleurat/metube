import { Directory, File, Paths } from 'expo-file-system';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { MetubeMux } from '../../modules/metube-mux';
import { makeFilename, saveToFolder } from './store';
import type { DownloadJob, DownloadedVideo } from './types';
import { useUserData } from './userData';
import { refreshStreamUrl, type DownloadOption, type DownloadOptions, type StreamRef } from './youtube';

/**
 * YouTube download queue. The MP4/M4A ends up in the user-visible MeTube folder
 * (see store.ts); what stays app-private is the metadata a bare file can't
 * carry — real title, channel, poster:
 *   <documents>/metube/downloads.json
 *   <documents>/metube/thumbs/<youtubeId>.jpg
 *
 * Streams are fetched in 8 MB ranges (YouTube refuses whole-file requests and
 * throttles anything bigger) and re-resolved when a URL stops answering.
 * Resolutions above 360p arrive as separate video and audio files that the
 * native MetubeMux module joins without re-encoding.
 */

type DownloadsApi = {
  ready: boolean;
  manifest: Record<string, DownloadedVideo>;
  /** Increments whenever a file is added to / removed from the MeTube folder */
  version: number;
  jobs: DownloadJob[];
  enqueue: (video: DownloadOptions, option: DownloadOption) => void;
  cancel: (youtubeId: string) => void;
  retry: (youtubeId: string) => void;
  dismissJob: (youtubeId: string) => void;
  /** Drops metadata (and poster) for a video that's no longer in the folder */
  forget: (youtubeId: string) => void;
  /** Call after deleting a file so the library rescans */
  notifyChanged: () => void;
  jobFor: (youtubeId: string) => DownloadJob | undefined;
};

type QueueItem = { video: DownloadOptions; option: DownloadOption };

const DownloadsContext = createContext<DownloadsApi | null>(null);
const IS_WEB = Platform.OS === 'web';
const CHUNK = 8 * 1024 * 1024;
const MAX_URL_REFRESHES = 3;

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

function safeDelete(f: File) {
  try {
    if (f.exists) f.delete();
  } catch {
    // ignore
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

const httpStatus = (e: unknown) => /status:? (\d{3})/.exec(e instanceof Error ? e.message : String(e))?.[1];

type Progress = (bytesWritten: number) => void;

/**
 * Downloads one stream into `target` in ranged chunks. Progress reports the
 * absolute byte count for this stream. A 403 (URL expired / single-use) fetches
 * a fresh URL for the same itag and retries the chunk.
 */
async function downloadStream(videoId: string, safeMode: boolean, ref: StreamRef, target: File, signal: AbortSignal, onProgress: Progress): Promise<void> {
  safeDelete(target);
  const total = ref.contentLength;
  if (!total) {
    // Unknown length: one plain request (rare — YouTube reports sizes for everything it lets us fetch).
    const task = File.createDownloadTask(ref.url, target, { signal, onProgress: ({ bytesWritten }) => onProgress(bytesWritten) });
    if (!(await task.downloadAsync())) throw new DOMException('Cancelled', 'AbortError');
    return;
  }

  let url = ref.url;
  let refreshes = 0;
  const parts: File[] = [];
  const base = target.name.replace(/\.[^.]+$/, '');
  try {
    for (let start = 0, i = 0; start < total; start += CHUNK, i++) {
      const end = Math.min(start + CHUNK, total) - 1;
      const part = new File(tempDir(), `${base}.part${i}`);
      safeDelete(part);
      for (;;) {
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        try {
          const task = File.createDownloadTask(`${url}&range=${start}-${end}`, part, {
            signal,
            onProgress: ({ bytesWritten }) => onProgress(start + bytesWritten),
          });
          if (!(await task.downloadAsync())) throw new DOMException('Cancelled', 'AbortError');
          break;
        } catch (e) {
          if (signal.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
          safeDelete(part);
          const status = httpStatus(e);
          if ((status === '403' || status === '410') && refreshes < MAX_URL_REFRESHES) {
            refreshes++;
            url = await refreshStreamUrl(videoId, safeMode, ref);
            continue;
          }
          throw e;
        }
      }
      parts.push(part);
      onProgress(end + 1);
    }
    if (parts.length === 1) {
      parts[0].moveSync(target, { overwrite: true });
    } else {
      await MetubeMux.concat(
        parts.map((p) => p.uri),
        target.uri,
      );
    }
  } finally {
    for (const p of parts) safeDelete(p);
  }
}

export function DownloadsProvider({ children }: { children: React.ReactNode }) {
  const user = useUserData();
  const [manifest, setManifest] = useState<Record<string, DownloadedVideo>>({});
  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [ready, setReady] = useState(IS_WEB);
  const [version, setVersion] = useState(0);
  const queue = useRef<QueueItem[]>([]);
  const items = useRef(new Map<string, QueueItem>());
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
    const { video, option } = next;
    const id = video.id;
    const aborter = new AbortController();
    aborters.current.set(id, aborter);
    const signal = aborter.signal;

    const isAudio = option.kind === 'audio';
    const ext = isAudio ? 'm4a' : 'mp4';
    const finalTemp = new File(tempDir(), `${id}.${ext}`);
    const videoTemp = new File(tempDir(), `${id}.video.mp4`);
    const audioTemp = new File(tempDir(), `${id}.audio.m4a`);
    const thumbFile = new File(thumbsDir(), `${id}.jpg`);
    const totalBytes = option.bytes;

    try {
      ensureDirs();
      patchJob(id, { status: 'downloading', totalBytes, progress: 0, bytesWritten: 0 });
      let lastEmit = 0;
      const report = (bytesWritten: number) => {
        const now = Date.now();
        if (now - lastEmit < 250 && bytesWritten < totalBytes) return;
        lastEmit = now;
        patchJob(id, { bytesWritten, totalBytes, progress: totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : 0 });
      };

      let width = 0;
      let height = 0;
      if (option.kind === 'progressive') {
        await downloadStream(id, safeSearch.current, option.video, finalTemp, signal, report);
        width = option.video.width ?? 640;
        height = option.video.height ?? 360;
      } else if (option.kind === 'audio') {
        await downloadStream(id, safeSearch.current, option.audio, finalTemp, signal, report);
      } else {
        const videoBytes = option.video.contentLength;
        await downloadStream(id, safeSearch.current, option.video, videoTemp, signal, report);
        await downloadStream(id, safeSearch.current, option.audio, audioTemp, signal, (b) => report(videoBytes + b));
        patchJob(id, { merging: true, progress: 1, bytesWritten: totalBytes });
        try {
          await MetubeMux.mux(videoTemp.uri, audioTemp.uri, finalTemp.uri);
        } catch (e) {
          throw new Error(`Downloaded, but this phone couldn’t merge video and audio (${e instanceof Error ? e.message : String(e)}). Try 360p.`);
        }
        width = option.video.width ?? 0;
        height = option.video.height ?? 0;
      }
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');

      const filename = makeFilename(video.title, id, ext);
      const stored = await saveToFolder(finalTemp, filename);

      try {
        safeDelete(thumbFile);
        await File.downloadFileAsync(video.thumbnailUrl, thumbFile, { idempotent: true });
      } catch {
        // Poster is optional; a frame from the file is used instead.
      }

      const entry: DownloadedVideo = {
        youtubeId: id,
        title: video.title,
        channel: video.channel,
        duration: video.durationSeconds,
        width,
        height,
        filename: stored.filename,
        thumbUri: thumbFile.exists ? thumbFile.uri : '',
        size: stored.size || totalBytes,
        downloadedAt: Date.now(),
        quality: option.label,
        mediaType: isAudio ? 'audio' : 'video',
      };
      setManifest((map) => {
        const nextMap = { ...map, [id]: entry };
        writeManifest(nextMap);
        return nextMap;
      });
      setVersion((v) => v + 1);
      patchJob(id, { status: 'done', progress: 1, merging: false });
    } catch (e) {
      const cancelled = signal.aborted || (e instanceof Error && e.name === 'AbortError');
      patchJob(id, {
        status: cancelled ? 'cancelled' : 'error',
        merging: false,
        error: cancelled ? undefined : e instanceof Error ? e.message : String(e),
      });
    } finally {
      for (const f of [finalTemp, videoTemp, audioTemp]) safeDelete(f);
      aborters.current.delete(id);
      running.current = false;
      void runNextRef.current();
    }
  }, [patchJob]);

  useEffect(() => {
    runNextRef.current = runNext;
  }, [runNext]);

  const enqueue = useCallback(
    (video: DownloadOptions, option: DownloadOption) => {
      const id = video.id;
      items.current.set(id, { video, option });
      setJobs((list) => [
        {
          youtubeId: id,
          title: video.title,
          channel: video.channel,
          thumbnailUrl: video.thumbnailUrl,
          quality: option.label,
          status: 'queued',
          progress: 0,
          bytesWritten: 0,
          totalBytes: option.bytes,
          startedAt: Date.now(),
        },
        ...list.filter((j) => j.youtubeId !== id),
      ]);
      queue.current = [...queue.current.filter((q) => q.video.id !== id), { video, option }];
      void runNext();
    },
    [runNext],
  );

  const cancel = useCallback(
    (youtubeId: string) => {
      queue.current = queue.current.filter((q) => q.video.id !== youtubeId);
      const aborter = aborters.current.get(youtubeId);
      if (aborter) aborter.abort();
      else patchJob(youtubeId, { status: 'cancelled' });
    },
    [patchJob],
  );

  const retry = useCallback(
    (youtubeId: string) => {
      const item = items.current.get(youtubeId);
      if (item) enqueue(item.video, item.option);
    },
    [enqueue],
  );

  const dismissJob = useCallback((youtubeId: string) => {
    setJobs((list) => list.filter((j) => j.youtubeId !== youtubeId));
  }, []);

  const forget = useCallback((youtubeId: string) => {
    setManifest((map) => {
      if (!map[youtubeId]) return map;
      const entry = map[youtubeId];
      if (entry.thumbUri) safeDelete(new File(entry.thumbUri));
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
