export type LocalVideo = {
  /** MediaLibrary asset id */
  id: string;
  /** Playable URI (ph:// on iOS, file:// on Android) */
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
  /** Where the file came from */
  source: 'gallery' | 'download';
  /** Set for videos downloaded from YouTube */
  youtubeId?: string;
};

/** A YouTube video saved into the app's own storage by a parent. */
export type DownloadedVideo = {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  width: number;
  height: number;
  /** file:// path of the MP4 in the app's documents directory */
  fileUri: string;
  /** file:// path of the poster JPEG */
  thumbUri: string;
  size: number;
  downloadedAt: number;
  quality: string;
};

export type DownloadStatus = 'queued' | 'resolving' | 'downloading' | 'done' | 'error' | 'cancelled';

export type DownloadJob = {
  youtubeId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  status: DownloadStatus;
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
  /** Parent-controlled: whether the phone's camera roll is shown alongside downloads */
  showCameraRoll: boolean;
  /** Parent-controlled: YouTube Restricted Mode for searches */
  safeSearch: boolean;
};

export type UserData = {
  history: Record<string, HistoryEntry>;
  liked: string[];
  disliked: string[];
  watchLater: string[];
  settings: PlaybackSettings;
};

export const DEFAULT_SETTINGS: PlaybackSettings = {
  autoplay: true,
  defaultRate: 1,
  loop: false,
  shortsMuted: false,
  showCameraRoll: true,
  safeSearch: true,
};

export const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
