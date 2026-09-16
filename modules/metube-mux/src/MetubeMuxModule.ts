import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class MetubeMuxModule extends NativeModule<Record<string, never>> {
  /** Joins chunk files (file:// URIs) into `output`; resolves with the output size in bytes. */
  concat(parts: string[], output: string): Promise<number>;
  /** Merges a video-only MP4 and an audio-only M4A into `output` without re-encoding; resolves with the size. */
  mux(video: string, audio: string, output: string): Promise<number>;
}

/** `null` in Expo Go or a build made before the module existed — callers must fall back. */
export default requireOptionalNativeModule<MetubeMuxModule>('MetubeMux');
