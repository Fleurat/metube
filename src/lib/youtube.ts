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

/** One deciphered stream URL plus what's needed to fetch a fresh URL when it expires. */
export type StreamRef = {
  itag: number;
  url: string;
  contentLength: number;
  mimeType: string;
  client: Types.InnerTubeClient;
  width?: number;
  height?: number;
  fps?: number;
  qualityLabel?: string;
  bitrate?: number;
};

export type DownloadOption =
  /** Single MP4 with video+audio (YouTube only offers this at 360p); size may be estimated from the bitrate */
  | { kind: 'progressive'; label: string; height: number; bytes: number; approx?: boolean; video: StreamRef }
  /** Separate video + audio streams, merged on the phone */
  | { kind: 'dash'; label: string; height: number; fps: number; bytes: number; video: StreamRef; audio: StreamRef }
  /** Audio only (AAC in .m4a) */
  | { kind: 'audio'; label: string; bytes: number; audio: StreamRef };

export type DownloadOptions = {
  id: string;
  title: string;
  channel: string;
  durationSeconds: number;
  thumbnailUrl: string;
  options: DownloadOption[];
};

export class YouTubeUnavailableError extends Error {
  constructor(message: string, readonly reasons: string[] = []) {
    super(message);
    this.name = 'YouTubeUnavailableError';
  }
}

const IS_WEB = RNPlatform.OS === 'web';
/**
 * Clients to ask, in order. What matters here is not just which client lists a
 * format, but whether its URLs survive the ranged download in downloads.tsx.
 *
 * Measured (Sep 2026), 1080p H.264, 8 MB chunks:
 *   YTKIDS  every chunk 200 — the whole file arrives. Kids catalog only;
 *           anything else comes back "This video is unavailable".
 *   ANDROID one 360p progressive file, fetched whole in a single request.
 *           Its adaptive formats have no deciphrable URL.
 *   IOS     chunk 0 is 200 and every later chunk is 403: the URL is single
 *           use. Re-resolving does not help — a freshly minted IOS URL asked
 *           for chunk 1 is refused too, so only a range starting at 0 is ever
 *           served. Fine for a stream that fits in one chunk, useless past it.
 *   MWEB    same single-use behaviour as IOS.
 *   ANDROID_VR  works on many networks, trips the "not a bot" check on others.
 *   WEB/TV  need a proof-of-origin token we can't produce on a phone.
 *
 * So the working clients go first. IOS/MWEB stay as last-ditch options because
 * a short audio track still fits in a single chunk, but they must never
 * outrank a client that can deliver a whole file.
 */
const CLIENT_ORDER: Types.InnerTubeClient[] = ['YTKIDS', 'ANDROID', 'IOS', 'MWEB', 'ANDROID_VR', 'WEB', 'TV'];
const MAX_HEIGHT = 1080;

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
  // The same video can show up in several shelves of one response; keep the first.
  const seen = new Set<string>();
  for (const node of search.videos) {
    if (!(node instanceof YTNodes.Video)) continue;
    if (node.is_upcoming || seen.has(node.video_id)) continue;
    seen.add(node.video_id);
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

type YtFormat = {
  itag: number;
  mime_type: string;
  has_video: boolean;
  has_audio: boolean;
  content_length?: number;
  width?: number;
  height?: number;
  fps?: number;
  quality_label?: string;
  bitrate: number;
  audio_channels?: number;
  decipher: (player?: unknown) => Promise<string>;
};

function isH264Mp4(f: YtFormat) {
  return f.mime_type.startsWith('video/mp4') && /avc1/.test(f.mime_type);
}
function isAacMp4(f: YtFormat) {
  return f.mime_type.startsWith('audio/mp4') && /mp4a/.test(f.mime_type);
}

async function toRef(f: YtFormat, client: Types.InnerTubeClient, player: unknown): Promise<StreamRef> {
  return {
    itag: f.itag,
    url: await f.decipher(player),
    contentLength: f.content_length ?? 0,
    mimeType: f.mime_type,
    client,
    width: f.width,
    height: f.height,
    fps: f.fps,
    qualityLabel: f.quality_label,
    bitrate: f.bitrate,
  };
}

/** Prefers the standard stereo 128 kbps AAC track (itag 140); otherwise the best stereo AAC on offer. */
function pickAudio(formats: YtFormat[]): YtFormat | undefined {
  const aac = formats.filter((f) => f.has_audio && !f.has_video && isAacMp4(f) && (f.audio_channels ?? 2) <= 2);
  return aac.find((f) => f.itag === 140) ?? aac.sort((a, b) => b.bitrate - a.bitrate)[0];
}

/**
 * Lists what can be downloaded for a video: every H.264 resolution up to 1080p
 * (video + audio merged on the phone), the single-file 360p if YouTube offers
 * it, and audio only — each with its size. Tries each client in turn; the
 * first that yields usable streams wins for that category.
 */
export async function resolveOptions(videoId: string, safeMode: boolean, allowMerged = true): Promise<DownloadOptions> {
  const yt = await getInnertube(safeMode);
  const reasons: string[] = [];
  let meta: Pick<DownloadOptions, 'title' | 'channel' | 'durationSeconds' | 'thumbnailUrl'> | null = null;
  let progressive: DownloadOption | null = null;
  const dash = new Map<string, DownloadOption & { kind: 'dash' }>();
  let audio: (DownloadOption & { kind: 'audio' }) | null = null;

  for (const client of CLIENT_ORDER) {
    if (progressive && audio && (dash.size || !allowMerged)) break;
    try {
      const info = await yt.getBasicInfo(videoId, { client });
      const status = info.playability_status;
      if (status && status.status !== 'OK') {
        reasons.push(`${client}: ${status.reason ?? status.status}`);
        continue;
      }
      const basic = info.basic_info;
      meta ??= {
        title: basic.title ?? videoId,
        channel: basic.author ?? '',
        durationSeconds: basic.duration ?? 0,
        thumbnailUrl: basic.thumbnail?.[0]?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
      const player = yt.session.player;
      const formats = (info.streaming_data?.formats ?? []) as unknown as YtFormat[];
      const adaptive = (info.streaming_data?.adaptive_formats ?? []) as unknown as YtFormat[];

      if (!progressive) {
        const p = formats.filter((f) => f.has_video && f.has_audio && f.mime_type.startsWith('video/mp4')).sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0];
        if (p) {
          try {
            const ref = await toRef(p, client, player);
            // The 360p file often comes without a size; estimate it from bitrate × duration.
            const estimated = !ref.contentLength && p.bitrate && basic.duration ? Math.round((p.bitrate * basic.duration) / 8) : 0;
            progressive = {
              kind: 'progressive',
              label: p.quality_label ?? `${p.height ?? 360}p`,
              height: p.height ?? 360,
              bytes: ref.contentLength || estimated,
              approx: !ref.contentLength,
              video: ref,
            };
          } catch (e) {
            reasons.push(`${client}: 360p — ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      }

      if (!audio || (allowMerged && !dash.size)) {
        const a = pickAudio(adaptive);
        const videos = adaptive.filter((f) => f.has_video && !f.has_audio && isH264Mp4(f) && (f.height ?? 0) <= MAX_HEIGHT && f.quality_label);
        if (a && videos.length) {
          try {
            const audioRef = await toRef(a, client, player);
            audio ??= { kind: 'audio', label: 'Audio only', bytes: audioRef.contentLength, audio: audioRef };
            if (allowMerged && !dash.size) {
              // One entry per quality label (e.g. 720p and 720p60), highest bitrate wins.
              const byLabel = new Map<string, YtFormat>();
              for (const v of videos) {
                const cur = byLabel.get(v.quality_label!);
                if (!cur || v.bitrate > cur.bitrate) byLabel.set(v.quality_label!, v);
              }
              for (const v of byLabel.values()) {
                const videoRef = await toRef(v, client, player);
                dash.set(v.quality_label!, {
                  kind: 'dash',
                  label: v.quality_label!,
                  height: v.height ?? 0,
                  fps: v.fps ?? 30,
                  bytes: videoRef.contentLength + audioRef.contentLength,
                  video: videoRef,
                  audio: audioRef,
                });
              }
            }
          } catch (e) {
            reasons.push(`${client}: streams — ${e instanceof Error ? e.message : String(e)}`);
          }
        } else {
          reasons.push(`${client}: no separate H.264 video / AAC audio streams`);
        }
      }
    } catch (e) {
      reasons.push(`${client}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const options: DownloadOption[] = [];
  for (const d of dash.values()) {
    // Prefer the single file at 360p when YouTube offers one — nothing to merge.
    if (progressive && d.height === progressive.height && d.fps <= 30) continue;
    options.push(d);
  }
  if (progressive) options.push(progressive);
  options.sort((a, b) => {
    const ha = a.kind === 'audio' ? -1 : a.height;
    const hb = b.kind === 'audio' ? -1 : b.height;
    if (hb !== ha) return hb - ha;
    const fa = a.kind === 'dash' ? a.fps : 30;
    const fb = b.kind === 'dash' ? b.fps : 30;
    return fb - fa;
  });
  if (audio) options.push(audio);

  if (!meta || !options.length) {
    const blocked = reasons.some((r) => /sign in|bot/i.test(r));
    throw new YouTubeUnavailableError(
      blocked
        ? 'YouTube is asking this phone to sign in ("not a bot" check). Wait a few minutes and try again, or try a different Wi-Fi/mobile network.'
        : 'This video can’t be downloaded right now (it may be new, restricted, or not on YouTube Kids).',
      reasons,
    );
  }
  return { id: videoId, ...meta, options };
}

/**
 * Stream URLs are single-use / short-lived on some networks (YouTube answers
 * 403 to the second request without a proof-of-origin token). Asking the same
 * client again yields a fresh URL for the same itag.
 */
export async function refreshStreamUrl(videoId: string, safeMode: boolean, ref: StreamRef): Promise<string> {
  const yt = await getInnertube(safeMode);
  const info = await yt.getBasicInfo(videoId, { client: ref.client });
  const all = [...(info.streaming_data?.formats ?? []), ...(info.streaming_data?.adaptive_formats ?? [])] as unknown as YtFormat[];
  const f = all.find((x) => x.itag === ref.itag);
  if (!f) throw new Error(`itag ${ref.itag} no longer offered by ${ref.client}`);
  return f.decipher(yt.session.player);
}
