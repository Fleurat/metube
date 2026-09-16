import { File } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { demoVideos } from './demoLibrary';
import { useDownloads } from './downloads';
import { prettifyTitle } from './format';
import { deleteStoredVideo, folderLocationLabel, listStoredVideos, titleFromFilename, youtubeIdFromFilename, type StoredVideo } from './store';
import type { DownloadedVideo, LocalAlbum, LocalVideo } from './types';

/**
 * The library is exactly the contents of the MeTube folder (store.ts) — the
 * phone's camera roll is never read. Videos that came through the YouTube
 * search are enriched with the metadata the downloads manifest kept for them;
 * anything else in the folder shows up with a title derived from its filename.
 */
type LibraryState = {
  videos: LocalVideo[];
  albums: LocalAlbum[];
  byId: Map<string, LocalVideo>;
  loading: boolean;
  error: string | null;
  /** Human-readable location of the folder, for settings / empty states */
  folderLabel: string;
  /** Android needs the video permission to read the folder; iOS/web never do */
  needsPermission: boolean;
  permission: MediaLibrary.PermissionResponse | null;
  requestPermission: () => Promise<MediaLibrary.PermissionResponse>;
  refresh: () => Promise<void>;
  /** Deletes the file from the folder (and its metadata) */
  deleteVideo: (video: LocalVideo) => Promise<void>;
};

const LibraryContext = createContext<LibraryState | null>(null);

const IS_WEB = Platform.OS === 'web';
const NEEDS_PERMISSION = Platform.OS === 'android';
const GRANTED: MediaLibrary.PermissionResponse = {
  status: MediaLibrary.PermissionStatus.GRANTED,
  granted: true,
  canAskAgain: false,
  expires: 'never',
  accessPrivileges: 'all',
};
const grantedAsync = async () => GRANTED;

function thumbExists(uri: string): boolean {
  try {
    return !!uri && new File(uri).exists;
  } catch {
    return false;
  }
}

function toLocalVideo(stored: StoredVideo, manifest: Record<string, DownloadedVideo>): LocalVideo {
  const youtubeId = youtubeIdFromFilename(stored.filename);
  const meta = youtubeId ? manifest[youtubeId] : undefined;
  const channel = meta?.channel || 'MeTube';
  return {
    id: youtubeId ? `yt:${youtubeId}` : stored.id,
    storedId: stored.id,
    uri: stored.uri,
    filename: stored.filename,
    title: meta?.title || prettifyTitle(titleFromFilename(stored.filename)),
    duration: meta?.duration || stored.duration || 0,
    width: stored.width || meta?.width || 640,
    height: stored.height || meta?.height || 360,
    creationTime: meta?.downloadedAt || stored.creationTime || stored.modificationTime || 0,
    modificationTime: stored.modificationTime || meta?.downloadedAt || 0,
    albumId: `channel:${channel}`,
    albumName: channel,
    thumbnailUri: meta && thumbExists(meta.thumbUri) ? meta.thumbUri : undefined,
    source: meta ? 'download' : 'folder',
    youtubeId,
    mediaType: meta?.mediaType ?? stored.mediaType,
  };
}

function groupAlbums(videos: LocalVideo[]): LocalAlbum[] {
  const grouped = new Map<string, LocalAlbum>();
  for (const v of videos) {
    const key = v.albumId ?? '__default__';
    let album = grouped.get(key);
    if (!album) {
      album = { id: key, title: v.albumName, assetCount: 0, videos: [] };
      grouped.set(key, album);
    }
    album.videos.push(v);
    album.assetCount++;
  }
  return Array.from(grouped.values()).sort((a, b) => b.assetCount - a.assetCount);
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [nativePermission, requestNativePermission] = MediaLibrary.usePermissions({ granularPermissions: ['video', 'audio'] });
  const permission = NEEDS_PERMISSION ? nativePermission : GRANTED;
  const requestPermission = NEEDS_PERMISSION ? requestNativePermission : grantedAsync;
  const { ready: dlReady, manifest, version: dlVersion, forget, notifyChanged } = useDownloads();
  const manifestRef = useRef(manifest);
  useEffect(() => {
    manifestRef.current = manifest;
  }, [manifest]);
  const [stored, setStored] = useState<StoredVideo[]>([]);
  const [scan, setScan] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const scanning = useRef<Promise<void> | null>(null);
  const rescanQueued = useRef(false);

  const refresh = useCallback(async () => {
    if (scanning.current) {
      // Coalesce: one more scan after the current one finishes.
      rescanQueued.current = true;
      return scanning.current;
    }
    setScan('scanning');
    const run = (async () => {
      try {
        const fresh = IS_WEB ? [] : await listStoredVideos();
        setStored(fresh);
        setError(null);
        // Metadata whose file is gone (deleted from the Files app) is dropped so "Saved" badges stay honest.
        if (!IS_WEB) {
          const present = new Set(fresh.map((s) => youtubeIdFromFilename(s.filename)));
          for (const id of Object.keys(manifestRef.current)) if (!present.has(id)) forget(id);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read the MeTube folder');
      } finally {
        setScan('done');
        scanning.current = null;
        if (rescanQueued.current) {
          rescanQueued.current = false;
          void refreshRef.current();
        }
      }
    })();
    scanning.current = run;
    return run;
  }, [forget]);
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const granted = permission?.granted ?? false;
  const canScan = granted && dlReady;
  const loading = !permission || !dlReady || scan === 'scanning' || (canScan && scan === 'idle');

  // Scan once we can, and again whenever the downloads provider changes the folder.
  useEffect(() => {
    if (canScan) refresh();
  }, [canScan, dlVersion, refresh]);

  // Android: the OS tells us when the MediaStore changed (e.g. the user deleted a file in Files).
  useEffect(() => {
    if (!canScan || Platform.OS !== 'android') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = MediaLibrary.addListener(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => refresh(), 1500);
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [canScan, refresh]);

  const videos = useMemo<LocalVideo[]>(() => {
    if (IS_WEB) return demoVideos();
    return stored.map((s) => toLocalVideo(s, manifest));
  }, [stored, manifest]);

  const deleteVideo = useCallback(
    async (video: LocalVideo) => {
      const target = stored.find((s) => s.id === video.storedId);
      if (target) await deleteStoredVideo(target);
      if (video.youtubeId) forget(video.youtubeId);
      setStored((list) => list.filter((s) => s.id !== video.storedId));
      notifyChanged();
    },
    [stored, forget, notifyChanged],
  );

  const albums = useMemo(() => groupAlbums(videos), [videos]);
  const byId = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const value = useMemo<LibraryState>(
    () => ({
      videos,
      albums,
      byId,
      loading,
      error,
      folderLabel: folderLocationLabel(),
      needsPermission: NEEDS_PERMISSION,
      permission,
      requestPermission,
      refresh,
      deleteVideo,
    }),
    [videos, albums, byId, loading, error, permission, requestPermission, refresh, deleteVideo],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryState {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside LibraryProvider');
  return ctx;
}
