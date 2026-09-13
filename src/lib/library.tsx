import * as MediaLibrary from 'expo-media-library/legacy';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { demoVideos } from './demoLibrary';
import { useDownloads } from './downloads';
import { prettifyTitle } from './format';
import { useParent } from './parent';
import type { DownloadedVideo, LocalAlbum, LocalVideo } from './types';
import { useUserData } from './userData';

type LibraryState = {
  /** Everything the current mode shows: downloads first, then the camera roll if enabled */
  videos: LocalVideo[];
  galleryVideos: LocalVideo[];
  downloadedVideos: LocalVideo[];
  albums: LocalAlbum[];
  byId: Map<string, LocalVideo>;
  loading: boolean;
  error: string | null;
  /** Whether the phone's camera roll is part of the library (parent setting; always true until a PIN exists) */
  showCameraRoll: boolean;
  permission: MediaLibrary.PermissionResponse | null;
  requestPermission: () => Promise<MediaLibrary.PermissionResponse>;
  presentPicker: () => Promise<void>;
  refresh: () => Promise<void>;
};

const LibraryContext = createContext<LibraryState | null>(null);

const IS_WEB = Platform.OS === 'web';
const WEB_PERMISSION: MediaLibrary.PermissionResponse = {
  status: MediaLibrary.PermissionStatus.GRANTED,
  granted: true,
  canAskAgain: false,
  expires: 'never',
  accessPrivileges: 'all',
};

const requestWebPermission = async () => WEB_PERMISSION;

const PAGE_SIZE = 250;
const MAX_VIDEOS = 5000;
const DEFAULT_ALBUM = Platform.OS === 'ios' ? 'Camera Roll' : 'Videos';

async function fetchAllVideos(album?: MediaLibrary.AlbumRef): Promise<MediaLibrary.Asset[]> {
  const out: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await MediaLibrary.getAssetsAsync({
      mediaType: MediaLibrary.MediaType.video,
      sortBy: [[MediaLibrary.SortBy.creationTime, false]],
      first: PAGE_SIZE,
      after,
      album,
    });
    out.push(...page.assets);
    if (!page.hasNextPage || out.length >= MAX_VIDEOS) break;
    after = page.endCursor;
  }
  return out;
}

async function scanLibrary(): Promise<{ videos: LocalVideo[]; albums: LocalAlbum[] }> {
  const [assets, rawAlbums] = await Promise.all([
    fetchAllVideos(),
    MediaLibrary.getAlbumsAsync({ includeSmartAlbums: false }).catch(() => [] as MediaLibrary.Album[]),
  ]);

  const albumTitle = new Map<string, string>();
  for (const a of rawAlbums) albumTitle.set(a.id, a.title);

  // Android assets carry a bucket id; iOS assets don't, so we query membership per album.
  const albumOfAsset = new Map<string, string>();
  const needsMembership = assets.some((a) => !a.albumId);
  if (needsMembership && rawAlbums.length > 0) {
    await Promise.all(
      rawAlbums
        .filter((a) => a.assetCount > 0)
        .map(async (album) => {
          try {
            const members = await fetchAllVideos(album);
            for (const m of members) if (!albumOfAsset.has(m.id)) albumOfAsset.set(m.id, album.id);
          } catch {
            // Album not readable — leave its videos in the default album.
          }
        }),
    );
  }

  const seen = new Set<string>();
  const videos: LocalVideo[] = [];
  for (const a of assets) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const albumId = a.albumId ?? albumOfAsset.get(a.id);
    videos.push({
      id: a.id,
      uri: a.uri,
      filename: a.filename,
      title: prettifyTitle(a.filename),
      duration: a.duration ?? 0,
      width: a.width || 16,
      height: a.height || 9,
      creationTime: a.creationTime || a.modificationTime || 0,
      modificationTime: a.modificationTime || 0,
      albumId,
      albumName: (albumId && albumTitle.get(albumId)) || DEFAULT_ALBUM,
      source: 'gallery',
    });
  }

  return { videos, albums: groupAlbums(videos) };
}

function demoLibrary(): { videos: LocalVideo[]; albums: LocalAlbum[] } {
  const videos = demoVideos();
  return { videos, albums: groupAlbums(videos) };
}

/** Downloaded YouTube videos look like any other library entry; the channel plays the "album" role. */
function downloadToLocal(d: DownloadedVideo): LocalVideo {
  const channel = d.channel || 'YouTube';
  return {
    id: `yt:${d.youtubeId}`,
    uri: d.fileUri,
    filename: `${d.youtubeId}.mp4`,
    title: d.title,
    duration: d.duration,
    width: d.width || 640,
    height: d.height || 360,
    creationTime: d.downloadedAt,
    modificationTime: d.downloadedAt,
    albumId: `yt:${channel}`,
    albumName: channel,
    thumbnailUri: d.thumbUri || undefined,
    source: 'download',
    youtubeId: d.youtubeId,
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
  const [nativePermission, requestNativePermission] = MediaLibrary.usePermissions({ granularPermissions: ['video'] });
  const permission = IS_WEB ? WEB_PERMISSION : nativePermission;
  const requestPermission = IS_WEB ? requestWebPermission : requestNativePermission;
  const user = useUserData();
  const parent = useParent();
  const dl = useDownloads();
  // Until a parent PIN exists the app is a plain gallery player; once one exists the parent decides.
  const showCameraRoll = parent.hasPin === null ? false : !parent.hasPin || user.data.settings.showCameraRoll;
  const [galleryVideos, setGalleryVideos] = useState<LocalVideo[]>([]);
  const [scan, setScan] = useState<'idle' | 'scanning' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const scanning = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    if (scanning.current) return scanning.current;
    setScan('scanning');
    const run = (async () => {
      try {
        const result = IS_WEB ? demoLibrary() : await scanLibrary();
        setGalleryVideos(result.videos);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not read your videos');
      } finally {
        setScan('done');
        scanning.current = null;
      }
    })();
    scanning.current = run;
    return run;
  }, []);

  const granted = permission?.granted ?? false;
  const scanWanted = showCameraRoll && granted;
  // "Loading" until we know the permission/parent state and, if the gallery is wanted, the first scan has finished.
  const loading = !permission || parent.hasPin === null || !dl.ready || scan === 'scanning' || (scanWanted && scan === 'idle');

  useEffect(() => {
    if (scanWanted) refresh();
  }, [scanWanted, refresh]);

  // Rescan (debounced) when the OS reports the gallery changed.
  useEffect(() => {
    if (!scanWanted || IS_WEB) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub = MediaLibrary.addListener(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => refresh(), 1500);
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [scanWanted, refresh]);

  const presentPicker = useCallback(async () => {
    if (IS_WEB) return;
    try {
      await MediaLibrary.presentPermissionsPickerAsync(['video']);
      await refresh();
    } catch {
      // Not available on this platform/version.
    }
  }, [refresh]);

  const downloadedVideos = useMemo(() => dl.downloads.map(downloadToLocal), [dl.downloads]);
  const videos = useMemo(
    () => (showCameraRoll ? [...downloadedVideos, ...galleryVideos] : downloadedVideos),
    [showCameraRoll, downloadedVideos, galleryVideos],
  );
  const albums = useMemo(() => groupAlbums(videos), [videos]);
  const byId = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);

  const value = useMemo<LibraryState>(
    () => ({ videos, galleryVideos, downloadedVideos, albums, byId, loading, error, showCameraRoll, permission, requestPermission, presentPicker, refresh }),
    [videos, galleryVideos, downloadedVideos, albums, byId, loading, error, showCameraRoll, permission, requestPermission, presentPicker, refresh],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryState {
  const ctx = useContext(LibraryContext);
  if (!ctx) throw new Error('useLibrary must be used inside LibraryProvider');
  return ctx;
}
