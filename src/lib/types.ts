export type LocalVideo = {
  /** `yt:<youtubeId>` for downloads, otherwise the stored file's id */
  id: string;
  /** Playable file:// URI inside the MeTube folder */
  uri: string;
  filename: string;
  /** Prettified display title derived from the filename */
  title: string;
  /** Duration in seconds */
  duration: number;
  width: number;
  height: number;
  /** Unix ms */
  creationTime: number;
  modificationTime: number;
  albumId?: string;
  albumName: string;
  /** Pre-rendered poster (downloads and the web demo library) */
  thumbnailUri?: string;
  /** `download` = came through MeTube's YouTube search; `folder` = any other video found in the MeTube folder */
  source: 'download' | 'folder';
  /** Set for videos downloaded from YouTube */
  youtubeId?: string;
  /** Platform storage handle, needed to delete the file */
  storedId: string;
  /** Audio-only downloads play with their poster instead of a picture */
  mediaType: 'video' | 'audio';
};

/** Metadata for a YouTube video saved into the MeTube folder (the file itself lives in the folder). */
export type DownloadedVideo = {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  width: number;
  height: number;
  /** Name of the MP4 inside the MeTube folder */
  filename: string;
  /** file:// path of the poster JPEG (app-private) */
  thumbUri: string;
  size: number;
  downloadedAt: number;
  /** "1080p60", "360p", "Audio" … */
  quality: string;
  mediaType?: 'video' | 'audio';
  /** @deprecated pre-1.1 manifests: file:// path inside the app container, migrated on first launch */
  fileUri?: string;
};

export type DownloadStatus = 'queued' | 'resolving' | 'downloading' | 'done' | 'error' | 'cancelled';

export type DownloadJob = {
  youtubeId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  /** What was picked in the quality sheet */
  quality: string;
  status: DownloadStatus;
  /** Set while the phone merges video and audio after the download */
  merging?: boolean;
  /** 0..1 */
  progress: number;
  bytesWritten: number;
  totalBytes: number;
  error?: string;
  startedAt: number;
};

export type LocalAlbum = {
  id: string;
  title: string;
  assetCount: number;
  videos: LocalVideo[];
};

export type HistoryEntry = {
  id: string;
  watchedAt: number;
  /** Last playback position in seconds */
  position: number;
  /** Duration at the time of watching (for resume bars) */
  duration: number;
  /** How many times this video has been opened */
  plays: number;
};

export type PlaybackSettings = {
  autoplay: boolean;
  defaultRate: number;
  loop: boolean;
  shortsMuted: boolean;
  /** YouTube Restricted Mode for searches (locked behind the PIN when parental control is on) */
  safeSearch: boolean;
};

/** A user-made playlist. Built-in lists (Watch later, Liked) are derived, not stored here. */
export type Playlist = {
  id: string;
  name: string;
  /** Video ids in play order */
  videoIds: string[];
  createdAt: number;
  updatedAt: number;
};

export type UserData = {
  history: Record<string, HistoryEntry>;
  liked: string[];
  disliked: string[];
  watchLater: string[];
  playlists: Playlist[];
  settings: PlaybackSettings;
};

export const DEFAULT_SETTINGS: PlaybackSettings = {
  autoplay: true,
  defaultRate: 1,
  loop: false,
  shortsMuted: false,
  safeSearch: true,
};

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
