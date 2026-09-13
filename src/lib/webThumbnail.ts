/**
 * Browser-only thumbnail generation for the web preview: seeks a hidden
 * `<video>` element and rasterises a frame to a JPEG data URL. Native builds
 * use expo-video-thumbnails instead (see thumbnails.ts).
 */
export function webThumbnail(uri: string, timeSeconds: number): Promise<string | null> {
  if (typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const video = document.createElement('video');
    let done = false;
    const finish = (result: string | null) => {
      if (done) return;
      done = true;
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.addEventListener('loadeddata', () => {
      video.currentTime = Math.min(timeSeconds, Math.max(0, video.duration - 0.1));
    });
    video.addEventListener('seeked', () => {
      try {
        const scale = Math.min(1, 480 / (video.videoWidth || 480));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round((video.videoWidth || 320) * scale);
        canvas.height = Math.round((video.videoHeight || 180) * scale);
        canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL('image/jpeg', 0.7));
      } catch {
        finish(null);
      }
    });
    video.addEventListener('error', () => finish(null));
    setTimeout(() => finish(null), 20_000);
    video.src = uri;
  });
}
