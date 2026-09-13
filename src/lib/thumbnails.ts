import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Platform } from 'react-native';

import type { LocalVideo } from './types';
import { webThumbnail } from './webThumbnail';

/**
 * Thumbnails are rendered once per video and stored at a deterministic path in
 * the app cache, so relaunches don't regenerate them. Generation is throttled
 * because frame extraction is CPU heavy and the home feed can mount many cards.
 */

const IS_WEB = Platform.OS === 'web';
let thumbDir: Directory | null = null;
function getThumbDir(): Directory {
  if (!thumbDir) thumbDir = new Directory(Paths.cache, 'metube-thumbs');
  return thumbDir;
}
const inFlight = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string | null>();
const localUriCache = new Map<string, string>();

const MAX_CONCURRENT = 2;
let active = 0;
const waiting: (() => void)[] = [];

function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(() => { active++; resolve(); }));
}

function release() {
  active--;
  const next = waiting.shift();
  next?.();
}

function safeName(id: string) {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function ensureDir() {
  try {
    const dir = getThumbDir();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  } catch {
    // Cache dir creation failing is non-fatal; generation will just be retried later.
  }
}

/**
 * On iOS MediaLibrary returns `ph://` URIs which AVAssetImageGenerator and the
 * share sheet can't open directly, so we resolve the on-disk `file://` path.
 * Android already hands back `file://` paths.
 */
export async function resolveLocalUri(video: LocalVideo): Promise<string> {
  if (IS_WEB || Platform.OS !== 'ios' || !video.uri.startsWith('ph://')) return video.uri;
  const cached = localUriCache.get(video.id);
  if (cached) return cached;
  const info = await MediaLibrary.getAssetInfoAsync(video.id, { shouldDownloadFromNetwork: true });
  const uri = info.localUri ?? video.uri;
  localUriCache.set(video.id, uri);
  return uri;
}

export function getCachedThumbnail(video: LocalVideo): string | null | undefined {
  if (video.thumbnailUri) return video.thumbnailUri;
  return resolved.get(video.id);
}

export function getThumbnail(video: LocalVideo): Promise<string | null> {
  if (video.thumbnailUri) return Promise.resolve(video.thumbnailUri);
  const known = resolved.get(video.id);
  if (known !== undefined) return Promise.resolve(known);
  const pending = inFlight.get(video.id);
  if (pending) return pending;

  const task = (async () => {
    if (IS_WEB) {
      await acquire();
      try {
        const uri = await webThumbnail(video.uri, Math.min(video.duration * 0.1, 3));
        resolved.set(video.id, uri);
        return uri;
      } finally {
        release();
        inFlight.delete(video.id);
      }
    }
    ensureDir();
    const target = new File(getThumbDir(), `${safeName(video.id)}.jpg`);
    try {
      if (target.exists) {
        resolved.set(video.id, target.uri);
        return target.uri;
      }
    } catch {
      // fall through to regeneration
    }

    await acquire();
    try {
      const source = await resolveLocalUri(video);
      // Grab a frame ~10% in (max 3s) so we skip black lead-in frames.
      const time = Math.max(0, Math.min(video.duration * 0.1, 3)) * 1000;
      const result = await VideoThumbnails.getThumbnailAsync(source, { time, quality: 0.6 });
      try {
        const generated = new File(result.uri);
        generated.moveSync(target, { overwrite: true });
        resolved.set(video.id, target.uri);
        return target.uri;
      } catch {
        // Couldn't relocate — still usable from the temp location this session.
        resolved.set(video.id, result.uri);
        return result.uri;
      }
    } catch (e) {
      if (__DEV__) console.warn('Thumbnail failed for', video.filename, e);
      resolved.set(video.id, null);
      return null;
    } finally {
      release();
      inFlight.delete(video.id);
    }
  })();

  inFlight.set(video.id, task);
  return task;
}

/** Forget a failed thumbnail so it can be retried (e.g. after an iCloud download). */
export function invalidateThumbnail(id: string) {
  resolved.delete(id);
}
