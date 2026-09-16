import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';

import type { SheetAction } from '@/components/BottomSheet';
import { usePlaylistPicker } from '@/components/PlaylistPicker';

import { useLibrary } from './library';
import { useParent } from './parent';
import { useQueue } from './queue';
import { shareVideo } from './share';
import type { LocalVideo } from './types';
import { useUserData } from './userData';

/** `router.back()` throws "GO_BACK not handled" when the screen was opened directly (deep link / web reload). */
export function useSafeBack() {
  const router = useRouter();
  return useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);
}

/**
 * Shared "⋮" menu actions for a video, plus the canonical way to open one:
 * `openVideo(video, list)` makes `list` the queue and navigates to the watch screen.
 */
export function useVideoActions() {
  const router = useRouter();
  const queue = useQueue();
  const user = useUserData();
  const lib = useLibrary();
  const parent = useParent();
  const picker = usePlaylistPicker();
  // Deleting is a parent action while parental control is on.
  const canDelete = !parent.hasPin || parent.unlocked;

  const confirmDelete = useCallback(
    (video: LocalVideo) =>
      Alert.alert('Delete video?', `"${video.title}" will be removed from the MeTube folder on this phone.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => lib.deleteVideo(video).catch((e) => Alert.alert('Could not delete', String(e))) },
      ]),
    [lib],
  );

  const openVideo = useCallback(
    (video: LocalVideo, list: LocalVideo[]) => {
      const ids = list.length ? list.map((v) => v.id) : [video.id];
      queue.start(ids, video.id);
      router.push({ pathname: '/watch', params: { id: video.id } });
    },
    [queue, router],
  );

  const actionsFor = useCallback(
    (video: LocalVideo, list: LocalVideo[]): SheetAction[] => [
      { key: 'play', label: 'Play', icon: 'play-arrow', onPress: () => openVideo(video, list) },
      {
        key: 'next',
        label: 'Play next in queue',
        icon: 'playlist-play',
        onPress: () => queue.jumpTo(video.id),
      },
      {
        key: 'later',
        label: user.isWatchLater(video.id) ? 'Remove from Watch later' : 'Save to Watch later',
        icon: user.isWatchLater(video.id) ? 'watch-later' : 'schedule',
        active: user.isWatchLater(video.id),
        onPress: () => user.toggleWatchLater(video.id),
      },
      { key: 'playlist', label: 'Save to playlist', icon: 'playlist-add', onPress: () => picker.open(video.id) },
      {
        key: 'like',
        label: user.isLiked(video.id) ? 'Unlike' : 'Like',
        icon: user.isLiked(video.id) ? 'thumb-up' : 'thumb-up-off-alt',
        active: user.isLiked(video.id),
        onPress: () => user.toggleLike(video.id),
      },
      { key: 'share', label: 'Share', icon: 'share', onPress: () => shareVideo(video) },
      ...(user.historyFor(video.id)
        ? [{ key: 'history', label: 'Remove from watch history', icon: 'history' as const, onPress: () => user.removeFromHistory(video.id) }]
        : []),
      ...(canDelete ? [{ key: 'delete', label: 'Delete from phone', icon: 'delete-outline' as const, onPress: () => confirmDelete(video) }] : []),
    ],
    [openVideo, queue, user, canDelete, confirmDelete, picker],
  );

  return useMemo(() => ({ openVideo, actionsFor }), [openVideo, actionsFor]);
}
