import { File, FileMode } from 'expo-file-system';

import { MetubeMux } from '../../modules/metube-mux';

/**
 * Wrapper around the native MetubeMux module with graceful degradation: in
 * Expo Go (or a build that predates the module) the app can still download
 * the single-file 360p and audio-only streams; only the merged resolutions
 * need native code.
 */

export const canMux = MetubeMux !== null;

const COPY_CHUNK = 4 * 1024 * 1024;

/** Appends the chunk files onto `output` — natively when available, otherwise through file handles. */
export async function concatFiles(parts: File[], output: File): Promise<void> {
  if (MetubeMux) {
    await MetubeMux.concat(
      parts.map((p) => p.uri),
      output.uri,
    );
    return;
  }
  if (output.exists) output.delete();
  output.create({ intermediates: true });
  const out = output.open(FileMode.Append);
  try {
    for (const part of parts) {
      const src = part.open(FileMode.ReadOnly);
      try {
        for (;;) {
          const bytes = src.readBytes(COPY_CHUNK);
          if (!bytes.length) break;
          out.writeBytes(bytes);
          if (bytes.length < COPY_CHUNK) break;
        }
      } finally {
        src.close();
      }
    }
  } finally {
    out.close();
  }
}

/** Merges video + audio into one MP4. Throws when the native module isn't in this build. */
export async function muxFiles(video: File, audio: File, output: File): Promise<void> {
  if (!MetubeMux) throw new Error('This build can’t merge video and audio — install the latest MeTube build, or pick 360p / Audio only.');
  await MetubeMux.mux(video.uri, audio.uri, output.uri);
}
