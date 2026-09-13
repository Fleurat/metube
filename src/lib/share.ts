import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { resolveLocalUri } from './thumbnails';
import type { LocalVideo } from './types';

/** Opens the OS share sheet with the actual video file. */
export async function shareVideo(video: LocalVideo): Promise<void> {
  let uri = video.uri;
  try {
    uri = await resolveLocalUri(video);
  } catch {
    // Fall through with the original URI.
  }
  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { dialogTitle: video.title, mimeType: 'video/*', UTI: 'public.movie' });
      return;
    }
  } catch {
    // e.g. a path the FileProvider can't expose — try the RN share sheet instead.
  }
  try {
    await Share.share({ url: uri, message: video.title });
  } catch {
    // User dismissed the sheet.
  }
}
