import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library/legacy';
import { Platform } from 'react-native';

/**
 * The "MeTube" folder — the only place the app ever reads videos from.
 *
 * - Android: MediaStore albums named "MeTube" — `Pictures/MeTube` for video and
 *   `Music/MeTube` for audio-only downloads (Android decides the top-level
 *   folder by media type). Visible in the Files app and in Gallery/Music apps;
 *   files the user drops in there show up in the app too. Listing needs the
 *   media permission; writing our own files needs none on Android 10+.
 * - iOS: `Documents/MeTube` inside the app container, exposed in the Files app
 *   ("On My iPhone › MeTube") through UIFileSharingEnabled in app.json.
 */

export const FOLDER_NAME = 'MeTube';
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|3gp)$/i;
const AUDIO_EXT = /\.(m4a|mp3|aac|ogg|opus|wav|flac)$/i;
const PAGE_SIZE = 250;

export type StoredVideo = {
  /** Stable id: MediaStore asset id on Android, file URI on iOS */
  id: string;
  uri: string;
  filename: string;
  size: number;
  creationTime: number;
  modificationTime: number;
  /** Seconds; 0 when the platform doesn't report it */
  duration: number;
  width: number;
  height: number;
  mediaType: 'video' | 'audio';
};

export function folderLocationLabel(): string {
  if (Platform.OS === 'android') return 'Files › Internal storage › Pictures › MeTube (audio: Music › MeTube)';
  if (Platform.OS === 'ios') return 'Files › On My iPhone › MeTube';
  return 'MeTube folder';
}

/**
 * Turns a YouTube title into a filename the OS accepts and a human can read.
 * Android derives the MIME type from the file URL and rejects names containing
 * ASCII punctuation such as ' ! ~ * & + (MimeTypeMap.getFileExtensionFromUrl),
 * so only letters, digits, spaces, dots, dashes, underscores and parentheses
 * survive; non-ASCII letters are fine because the URL percent-encodes them.
 */
export function makeFilename(title: string, youtubeId: string, ext = 'mp4'): string {
  const clean = title
    .replace(/[^A-Za-z0-9 ._()\-\u00C0-\u024F\u0370-\u052F\u0590-\u06FF\u0900-\u0DFF\u0E00-\u0E7F\u1E00-\u1FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return `${clean || 'video'} [${youtubeId}].${ext}`;
}

/** Recovers the YouTube id from a filename produced by `makeFilename`. */
export function youtubeIdFromFilename(filename: string): string | undefined {
  return /\[([A-Za-z0-9_-]{11})\]\.\w+$/.exec(filename)?.[1];
}

/** Strips the `[id].ext` suffix so a fallback title reads nicely. */
export function titleFromFilename(filename: string): string {
  return filename.replace(/\s*\[[A-Za-z0-9_-]{11}\]\.\w+$/, '').replace(/\.\w+$/, '');
}

function iosDir(): Directory {
  return new Directory(Paths.document, FOLDER_NAME);
}

function assetToStored(a: MediaLibrary.Asset): StoredVideo {
  return {
    id: a.id,
    uri: a.uri,
    filename: a.filename,
    size: 0,
    creationTime: a.creationTime || a.modificationTime || 0,
    modificationTime: a.modificationTime || 0,
    duration: a.duration ?? 0,
    width: a.width || 0,
    height: a.height || 0,
    mediaType: a.mediaType === MediaLibrary.MediaType.audio ? 'audio' : 'video',
  };
}

/** Every album called "MeTube" (video and audio live in different top-level folders). */
async function androidAlbums(): Promise<MediaLibrary.Album[]> {
  const all = await MediaLibrary.getAlbumsAsync();
  return all.filter((a) => a.title === FOLDER_NAME);
}

async function androidAlbumVideos(album: MediaLibrary.Album): Promise<MediaLibrary.Asset[]> {
  const out: MediaLibrary.Asset[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await MediaLibrary.getAssetsAsync({
      album,
      mediaType: [MediaLibrary.MediaType.video, MediaLibrary.MediaType.audio],
      sortBy: [[MediaLibrary.SortBy.modificationTime, false]],
      first: PAGE_SIZE,
      after,
    });
    out.push(...page.assets);
    if (!page.hasNextPage) break;
    after = page.endCursor;
  }
  return out;
}

export async function listStoredVideos(): Promise<StoredVideo[]> {
  if (Platform.OS === 'android') {
    const albums = await androidAlbums();
    const seen = new Set<string>();
    const out: StoredVideo[] = [];
    for (const album of albums) {
      for (const a of await androidAlbumVideos(album)) {
        if (seen.has(a.id)) continue;
        seen.add(a.id);
        out.push(assetToStored(a));
      }
    }
    return out.sort((a, b) => b.modificationTime - a.modificationTime);
  }
  if (Platform.OS === 'ios') {
    const dir = iosDir();
    if (!dir.exists) return [];
    const out: StoredVideo[] = [];
    for (const entry of dir.list()) {
      if (!(entry instanceof File) || !(VIDEO_EXT.test(entry.name) || AUDIO_EXT.test(entry.name))) continue;
      let size = 0;
      let modified = 0;
      let created = 0;
      try {
        size = entry.size ?? 0;
        modified = entry.modificationTime ?? 0;
        created = entry.creationTime ?? modified;
      } catch {
        // Metadata is best-effort.
      }
      out.push({
        id: entry.uri,
        uri: entry.uri,
        filename: entry.name,
        size,
        creationTime: created,
        modificationTime: modified,
        duration: 0,
        width: 0,
        height: 0,
        mediaType: AUDIO_EXT.test(entry.name) ? 'audio' : 'video',
      });
    }
    return out.sort((a, b) => b.modificationTime - a.modificationTime);
  }
  return [];
}

/**
 * Moves a finished download into the MeTube folder. `file` is consumed
 * (deleted or moved) on success.
 */
export async function saveToFolder(file: File, filename: string): Promise<StoredVideo> {
  if (Platform.OS === 'android') {
    // MediaStore takes the display name from the source path, so stage it under the final name.
    const staging = new Directory(Paths.cache, 'metube-staging');
    if (!staging.exists) staging.create({ intermediates: true, idempotent: true });
    const staged = new File(staging, filename);
    if (staged.exists) staged.delete();
    file.moveSync(staged);
    try {
      // createAlbumAsync picks the top-level folder from the file's type (Pictures/ for
      // video, Music/ for audio) and reuses the "MeTube" folder there if it already exists.
      let savedName = filename;
      try {
        await MediaLibrary.createAlbumAsync(FOLDER_NAME, undefined, false, staged.uri);
      } catch (e) {
        // Last resort for names the OS still dislikes: save under the bare id (title metadata is kept in the manifest).
        const ext = filename.replace(/^.*\./, '');
        const id = youtubeIdFromFilename(filename);
        if (!id) throw e;
        savedName = `${id}.${ext}`;
        const plain = new File(staging, savedName);
        if (plain.exists) plain.delete();
        staged.moveSync(plain);
        await MediaLibrary.createAlbumAsync(FOLDER_NAME, undefined, false, plain.uri);
      }
      // Re-read so the returned record has its final location/id (video and audio use different "MeTube" albums).
      const albums = await androidAlbums();
      for (const album of albums) {
        const fresh = (await androidAlbumVideos(album)).find((m) => m.filename === savedName);
        if (fresh) return assetToStored(fresh);
      }
      throw new Error('Saved the file but could not find it in the MeTube folder');
    } finally {
      try {
        for (const f of staging.list()) if (f instanceof File) f.delete();
      } catch {
        // ignore
      }
    }
  }

  if (Platform.OS === 'ios') {
    const dir = iosDir();
    if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
    const target = new File(dir, filename);
    if (target.exists) target.delete();
    file.moveSync(target);
    return {
      id: target.uri,
      uri: target.uri,
      filename,
      size: target.size ?? 0,
      creationTime: Date.now(),
      modificationTime: Date.now(),
      duration: 0,
      width: 0,
      height: 0,
      mediaType: AUDIO_EXT.test(filename) ? 'audio' : 'video',
    };
  }

  throw new Error('Saving videos is only supported in the phone app');
}

export async function deleteStoredVideo(video: StoredVideo): Promise<void> {
  if (Platform.OS === 'android') {
    await MediaLibrary.deleteAssetsAsync([video.id]);
    return;
  }
  if (Platform.OS === 'ios') {
    const f = new File(video.uri);
    if (f.exists) f.delete();
  }
}
