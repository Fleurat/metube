import './polyfills';

import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform as RNPlatform } from 'react-native';
import { Innertube, Log, Platform, YTNodes } from 'youtubei.js/react-native';
import type { Types } from 'youtubei.js/react-native';

/**
 * On-device YouTube access via youtubei.js (YouTube's private InnerTube API,
 * the same thing NewPipe uses). No API key, no server — which also means it
 * depends on YouTube internals and may need a library bump when they change.
 *
 * Tested behaviour (Sep 2026): search always works; stream URLs come from the
 * ANDROID_VR client for regular videos and the YouTube Kids client for
 * "made for kids" content that is in the Kids catalog. Both are progressive
 * MP4 (360p, video+audio). Web clients need a proof-of-origin token we can't
 * produce on a phone, so they're last-resort fallbacks only — some
 * made-for-kids videos therefore can't be downloaded at all.
 */

export type YtSearchResult = {
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  durationSeconds: number;
  durationText: string;
  thumbnailUrl: string;
  viewsText: string;
  publishedText: string;
  isLive: boolean;
};

export type YtStream = {
  id: string;
  title: string;
  channel: string;
  durationSeconds: number;
  width: number;
  height: number;
  qualityLabel: string;
  mimeType: string;
  contentLength: number;
  url: string;
  thumbnailUrl: string;
  client: string;
};

export class YouTubeUnavailableError extends Error {
  constructor(message: string, readonly reasons: string[] = []) {
    super(message);
    this.name = 'YouTubeUnavailableError';
  }
}

const IS_WEB = RNPlatform.OS === 'web';
// ANDROID_VR: regular videos. YTKIDS: "made for kids" content that is in the YouTube Kids catalog.
// The web-style clients rarely work without a proof-of-origin token but cost one request each to try.
const CLIENT_ORDER: Types.InnerTubeClient[] = ['ANDROID_VR', 'YTKIDS', 'WEB', 'MWEB', 'TV'];

// ---------------------------------------------------------------------------
// Platform shims: evaluator for YouTube's signature/throttling functions, and
// a cache so the ~3 MB player script is only parsed once per player version.
// ---------------------------------------------------------------------------

Log.setLevel(Log.Level.NONE);

Platform.shim.eval = async (data) => {
  // `data.output` is the extracted (de-obfuscated) decipher routine followed by
  // `return process(...)`; running it as a function body yields `{ sig, n }`.
  return new Function(data.output)();
};

Platform.shim.sha1Hash = async (str: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA1, str);
Platform.shim.uuidv4 = () => Crypto.randomUUID();

class FileCache implements Types.ICache {
  readonly cache_dir: string;
  private dir: Directory;
  constructor() {
    this.dir = new Directory(Paths.cache, 'metube-innertube');
    this.cache_dir = this.dir.uri;
  }
  private file(key: string) {
    return new File(this.dir, key.replace(/[^a-zA-Z0-9_-]/g, '_'));
  }
  async get(key: string): Promise<ArrayBuffer | undefined> {
    try {
      const f = this.file(key);
      if (!f.exists) return undefined;
      const bytes = await f.bytes();
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    } catch {
      return undefined;
    }
  }
  async set(key: string, value: ArrayBuffer): Promise<void> {
    try {
      if (!this.dir.exists) this.dir.create({ intermediates: true, idempotent: true });
      this.file(key).write(new Uint8Array(value));
    } catch {
      // Cache is an optimisation only.
    }
  }
  async remove(key: string): Promise<void> {
    try {
      const f = this.file(key);
      if (f.exists) f.delete();
    } catch {
      // ignore
    }
  }
}

let instance: Promise<Innertube> | null = null;
let instanceSafeMode: boolean | null = null;

/** Lazily creates the InnerTube session (network + player script parse on first use). */
export function getInnertube(safeMode: boolean): Promise<Innertube> {
  if (IS_WEB) return Promise.reject(new YouTubeUnavailableError('YouTube search only works in the phone app, not the browser preview.'));
  if (!instance || instanceSafeMode !== safeMode) {
    instanceSafeMode = safeMode;
    instance = Innertube.create({
      cache: new FileCache(),
      generate_session_locally: true,
      enable_safety_mode: safeMode,
      lang: 'en',
    }).catch((e) => {
      instance = null;
      throw e;
    });
  }
  return instance;
}

export function resetInnertube() {
  instance = null;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

function text(t: { text?: string } | undefined | null): string {
  return t?.text ?? '';
}

export async function searchYouTube(query: string, safeMode: boolean): Promise<YtSearchResult[]> {
  const yt = await getInnertube(safeMode);
  const search = await yt.search(query, { type: 'video' });
  const out: YtSearchResult[] = [];
  for (const node of search.videos) {
    if (!(node instanceof YTNodes.Video)) continue;
    if (node.is_upcoming) continue;
    const thumb = node.best_thumbnail?.url ?? node.thumbnails[0]?.url ?? '';
    out.push({
      id: node.video_id,
      title: text(node.title),
      channel: node.author?.name ?? '',
      channelId: node.author?.id,
      durationSeconds: node.duration?.seconds ?? 0,
      durationText: node.duration?.text ?? '',
      thumbnailUrl: thumb,
      viewsText: text(node.short_view_count) || text(node.view_count),
      publishedText: text(node.published),
      isLive: node.is_live,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stream resolution
// ---------------------------------------------------------------------------

/**
 * Finds a downloadable progressive MP4 for the video, trying each client in
 * turn and verifying the URL actually serves bytes (YouTube sometimes returns
 * formats that 403 on fetch).
 */
export async function resolveStream(videoId: string, safeMode: boolean): Promise<YtStream> {
  const yt = await getInnertube(safeMode);
  const reasons: string[] = [];

  for (const client of CLIENT_ORDER) {
    try {
      const info = await yt.getBasicInfo(videoId, { client });
      const status = info.playability_status;
      if (status && status.status !== 'OK') {
        reasons.push(`${client}: ${status.reason ?? status.status}`);
        continue;
      }
      const formats = info.streaming_data?.formats ?? [];
      const candidates = formats
        .filter((f) => f.has_audio && f.has_video && f.mime_type.startsWith('video/mp4'))
        .sort((a, b) => (b.height ?? 0) - (a.height ?? 0));
      if (!candidates.length) {
        reasons.push(`${client}: no combined audio+video MP4`);
        continue;
      }
      for (const format of candidates) {
        const url = await format.decipher(yt.session.player);
        const probe = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
        if (probe.status !== 206 && probe.status !== 200) {
          reasons.push(`${client}: itag ${format.itag} → HTTP ${probe.status}`);
          continue;
        }
        const basic = info.basic_info;
        return {
          id: videoId,
          title: basic.title ?? videoId,
          channel: basic.author ?? '',
          durationSeconds: basic.duration ?? 0,
          width: format.width ?? 640,
          height: format.height ?? 360,
          qualityLabel: format.quality_label ?? `${format.height ?? 360}p`,
          mimeType: format.mime_type,
          contentLength: format.content_length ?? Number(probe.headers.get('content-range')?.split('/')[1] ?? 0),
          url,
          thumbnailUrl: basic.thumbnail?.[0]?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          client,
        };
      }
    } catch (e) {
      reasons.push(`${client}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const blocked = reasons.some((r) => /sign in|bot/i.test(r));
  throw new YouTubeUnavailableError(
    blocked
      ? 'YouTube is asking this phone to sign in ("not a bot" check). Wait a few minutes and try again, or try a different Wi-Fi/mobile network.'
      : 'This video can’t be downloaded right now (it may be new, restricted, or not on YouTube Kids).',
    reasons,
  );
}
