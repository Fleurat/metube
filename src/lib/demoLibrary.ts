import { prettifyTitle } from './format';
import type { LocalVideo } from './types';

/**
 * The real app reads the phone's gallery, which doesn't exist in a browser.
 * When running on web (only useful for previewing the UI) we substitute a few
 * CC0 clips hosted by MDN so every screen has content.
 */
const CLIPS = {
  rabbit: { uri: 'https://mdn.github.io/learning-area/html/multimedia-and-embedding/video-and-audio-content/rabbit320.mp4', duration: 7.8, width: 320, height: 240 },
  flower: { uri: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', duration: 5.1, width: 960, height: 540 },
  friday: { uri: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4', duration: 6.2, width: 640, height: 480 },
} as const;

type Demo = { name: string; clip: keyof typeof CLIPS; album: string; daysAgo: number };

const DEMOS: Demo[] = [
  { name: 'IMG_2041.MOV', clip: 'flower', album: 'Camera', daysAgo: 1 },
  { name: 'IMG_2039.MOV', clip: 'friday', album: 'Camera', daysAgo: 1 },
  { name: 'IMG_2011.MOV', clip: 'rabbit', album: 'Camera', daysAgo: 3 },
  { name: 'beach_sunset_timelapse.mp4', clip: 'flower', album: 'Camera', daysAgo: 6 },
  { name: 'big_buck_bunny_trailer.mp4', clip: 'rabbit', album: 'Downloads', daysAgo: 9 },
  { name: 'friday_office_party.mp4', clip: 'friday', album: 'Downloads', daysAgo: 12 },
  { name: 'garden-flowers-4k.mp4', clip: 'flower', album: 'Downloads', daysAgo: 30 },
  { name: 'VID-20260801-WA0012.mp4', clip: 'friday', album: 'WhatsApp Video', daysAgo: 40 },
  { name: 'VID-20260714-WA0003.mp4', clip: 'rabbit', album: 'WhatsApp Video', daysAgo: 60 },
  { name: 'VID-20260622-WA0031.mp4', clip: 'flower', album: 'WhatsApp Video', daysAgo: 82 },
  { name: 'Screen Recording 2026-05-02.mp4', clip: 'friday', album: 'Screen Recordings', daysAgo: 130 },
  { name: 'Screen Recording 2026-03-11.mp4', clip: 'rabbit', album: 'Screen Recordings', daysAgo: 180 },
];

export function demoVideos(): LocalVideo[] {
  const now = Date.now();
  return DEMOS.map((d, i) => {
    const clip = CLIPS[d.clip];
    const created = now - d.daysAgo * 86_400_000 - i * 3_600_000;
    return {
      id: `demo:${i}:${d.name}`,
      // Cache-busting query so each demo entry gets its own player/thumbnail on web.
      uri: `${clip.uri}?demo=${i}`,
      filename: d.name,
      title: prettifyTitle(d.name),
      duration: clip.duration,
      width: clip.width,
      height: clip.height,
      creationTime: created,
      modificationTime: created,
      albumId: `demo-album:${d.album}`,
      albumName: d.album,
      source: 'folder',
      storedId: `demo:${i}`,
      mediaType: 'video',
    };
  });
}
