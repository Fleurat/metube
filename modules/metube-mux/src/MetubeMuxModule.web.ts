import { NativeModule, registerWebModule } from 'expo';

/** Not available in the browser preview — downloads only exist in the phone app. */
class MetubeMuxModule extends NativeModule<Record<string, never>> {
  async concat(): Promise<number> {
    throw new Error('MetubeMux is not available on web');
  }
  async mux(): Promise<number> {
    throw new Error('MetubeMux is not available on web');
  }
}

export default registerWebModule(MetubeMuxModule, 'MetubeMux');
