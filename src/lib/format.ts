/** 65 -> "1:05", 3725 -> "1:02:05" */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Total library length, e.g. "3 h 12 min" */
export function formatTotalDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} sec`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${m} min`;
}

/** YouTube-style relative date: "2 days ago", "3 months ago" */
export function formatRelativeDate(ms: number, now: number = Date.now()): string {
  if (!ms) return '';
  const diff = Math.max(0, now - ms);
  const sec = Math.floor(diff / 1000);
  const min = Math.floor(sec / 60);
  const hr = Math.floor(min / 60);
  const day = Math.floor(hr / 24);
  const week = Math.floor(day / 7);
  const month = Math.floor(day / 30);
  const year = Math.floor(day / 365);
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (sec < 60) return 'just now';
  if (min < 60) return plural(min, 'minute');
  if (hr < 24) return plural(hr, 'hour');
  if (day < 7) return plural(day, 'day');
  if (week < 5) return plural(week, 'week');
  if (month < 12) return plural(month, 'month');
  return plural(year, 'year');
}

/** 1 -> "1 view", 1234 -> "1.2K views" */
export function formatViews(n: number): string {
  if (n === 1) return '1 view';
  if (n < 1000) return `${n} views`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}K views`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M views`;
}

/** "IMG_1234.MOV" -> "IMG 1234", "my_cool-video.mp4" -> "My cool video" */
export function prettifyTitle(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '');
  const spaced = base.replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return filename;
  // Keep all-caps / camera style names as-is except for readability
  if (/^[A-Z0-9 ]+$/.test(spaced)) return spaced;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : '?';
}

/** Deterministic pastel colour for a channel/album avatar */
export function avatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 45%, 45%)`;
}

export function shuffle<T>(arr: readonly T[], seed?: number): T[] {
  const out = arr.slice();
  let rnd = Math.random;
  if (seed !== undefined) {
    // mulberry32 for reproducible shuffles when a seed is supplied
    let a = seed >>> 0;
    rnd = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
