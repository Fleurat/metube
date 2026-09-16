# MeTube

An open-source, offline, YouTube-style video player with a built-in YouTube downloader.
Everything it plays lives in a **MeTube folder** on the phone (Android: `Internal storage › Pictures › MeTube`, iPhone: `Files › On My iPhone › MeTube`) — the camera roll is never read.
Built with [Expo](https://expo.dev) / React Native, runs on iPhone and Android from one codebase.

## What it does

| YouTube feature | MeTube |
| --- | --- |
| Home feed with thumbnails, durations, "views • date" | ✅ Lists the MeTube folder, real YouTube titles/channels/thumbnails for downloads, filter chips (Recently added, Most watched, Unwatched, Shuffle, Under 1 min, Over 10 min, Portrait, per channel) |
| Watch screen | ✅ Custom YouTube-style controls: tap to show/hide, **double-tap left/right to skip ±10 s** (accumulates "20 seconds"…), **hold to play at 2×**, red scrub bar with drag preview, time readout, Picture-in-Picture. **Swipe up on the player = fullscreen, swipe down = minimize** |
| Fullscreen | ✅ Custom YouTube fullscreen (rotates to landscape for landscape videos, immersive): title + channel, Like / Dislike / Share / Save rail, **swipe up for the "More videos" panel**, swipe down or hardware back to exit |
| Previous / next video | ✅ Centre ⏮ ⏯ ⏭ buttons walk the queue (the list you opened the video from) |
| Up next + Autoplay | ✅ Queue list with "Now playing" marker, autoplay toggle, 5-second **"Up next in…"** end screen with Cancel / Play now |
| Shorts | ✅ Full-screen vertical pager in **random order — swipe up for the next random video**, swipe down for the previous, tap to pause, double-tap to like, like/dislike/share rail, reshuffle button |
| Resume where you left off | ✅ Red progress bar on thumbnails, resumes on reopen, "views" = your own play count |
| Like / Dislike / Save / Share | ✅ Stored on device (`AsyncStorage`); Share opens the OS share sheet with the actual file |
| Playback speed / Loop | ✅ 0.25×–2×, loop toggle, defaults remembered |
| Playlists | ✅ **Playlists** tab: Watch later, Liked videos, and your own playlists (create, rename, delete, reorder, "Save video to…" picker from every ⋮ menu and the Save button) |
| Channels | ✅ Each YouTube channel has a page (View channel, Play all, Shuffle) |
| Tablets / iPad | ✅ Responsive: 2–3 column feed, watch screen with Up next in a side column, centred Shorts, capped list widths |
| You / Library | ✅ History (with Clear), Watch later, Liked videos, stats, settings |
| Search | ✅ **YouTube** search + **Download** with a quality picker (on-device via youtubei.js): every H.264 resolution up to 1080p with its file size, or audio only (M4A). Resolutions above 360p arrive as separate video/audio streams and are merged on the phone by a tiny native module (`modules/metube-mux`, MediaMuxer / AVFoundation passthrough — no re-encoding). A "Downloaded" chip searches the folder |
| Parental control | ✅ Optional. Switch it on in the You tab → set a 4–6 digit PIN (stored hashed in the Keychain/Keystore). While on, YouTube search, downloads, deleting and search settings need the PIN; unlock lasts 10 min and ends when the app goes to background. Off = everyone can search and download. |

| Parents area (PIN) | ✅ 4–6 digit PIN stored as a salted hash in the Keychain/Keystore, auto-locks after 10 min or when the app is backgrounded, exponential cooldown after 5 wrong guesses |
| **Search YouTube & download** (parents only) | ✅ On-device via [youtubei.js](https://github.com/LuanRT/YouTube.js) — no server, no API key. Restricted Mode toggle. Downloads are saved inside the app with real titles/thumbnails and appear in the kids' feed under the channel name |
| Kids mode | ✅ Once a PIN exists, kids only see parent-approved downloads; a parent switch re-enables the phone's camera roll |

Everything stays on the phone — no accounts, no analytics. The only network use is the parents' YouTube search/download.

### About YouTube downloads

- **Quality is 360p** (the only format YouTube serves as a single audio+video file; higher qualities are split streams that can't be merged on a phone without ffmpeg). Roughly 100–150 MB per hour of video.
- Regular videos download through YouTube's Android VR client; "made for kids" videos through the YouTube Kids client, which only covers videos that are in the YouTube Kids catalog. Some kids' uploads can't be downloaded at all — the app says so instead of failing silently.
- This relies on YouTube's private API and **will break from time to time**; usually `npm update youtubei.js` fixes it.
- Downloading is against YouTube's terms of service (except your own/Creative Commons videos). Keep it personal and don't submit a build with this feature to the App Store / Play Store — they reject YouTube downloaders.

## Run it on your phone (no Xcode / Android Studio needed)

1. Install **Expo Go** on your phone — [App Store](https://apps.apple.com/app/expo-go/id982107779) · [Google Play](https://play.google.com/store/apps/details?id=host.exp.exponent).
2. On this Mac:

   ```bash
   cd MeTube
   npm install
   npx expo start
   ```

3. Make sure the phone is on the same Wi-Fi, then scan the QR code shown in the terminal (iPhone: Camera app · Android: the Expo Go app).
4. Android asks for the videos permission the first time — that's only so it can read its own MeTube folder.

If the QR connection is flaky, run `npx expo start --tunnel` instead.

## Build an Android APK (EAS Build, in the cloud)

`eas.json` already has a `preview` profile that produces an installable `.apk`.

```bash
npm install -g eas-cli
eas login                      # your expo.dev account
eas init                       # links this folder to a project on expo.dev (adds projectId to app.json)
eas build -p android --profile preview
```

The build runs on Expo's servers (10–20 min on the free tier). When it finishes, open the link it prints on the phone, download the APK, and allow "install from unknown sources". iOS needs an Apple Developer account: `eas build -p ios --profile preview`.

Local alternatives: `npx expo run:android` (needs Android Studio) / `npx expo run:ios` (needs Xcode).

## Preview in a browser

```bash
npm run web
```

A browser has no MeTube folder and can't reach YouTube's private API, so the web build swaps in a few CC0 sample clips purely to show the UI.

## Project layout

```
src/app/            expo-router screens
  _layout.tsx         providers + root stack
  (tabs)/             Home · Shorts · Albums · You
  watch.tsx           watch screen (player + up next)
  search.tsx          kids' local search (+ "Search YouTube (parents)" chip)
  album/[id].tsx
  parents/            PIN-gated: dashboard, YouTube search, change/remove PIN
src/components/     Player (custom controls), ShortItem, VideoCard/VideoRow, Thumbnail, PinPad, ParentGate…
src/lib/            library scan, downloads (queue + manifest), youtube (youtubei.js), parent (PIN), queue, user data, theme
metro.config.js     aliases youtubei.js to its single-file React Native bundle
```

## Stack

- [Expo SDK 57](https://docs.expo.dev) + expo-router
- `expo-video` for playback, `expo-media-library` for the MeTube folder on Android, `expo-video-thumbnails` for posters
- `youtubei.js` for YouTube search and stream resolution (no API key, no server), `expo-secure-store` + `expo-crypto` for the PIN
- `react-native-gesture-handler` for tap / double-tap / hold / scrub gestures
- `@react-native-async-storage/async-storage` for history, likes and settings
- `youtubei.js` for YouTube search/streams, `expo-secure-store` + `expo-crypto` for the parent PIN

MIT licensed — see [LICENSE](LICENSE).
