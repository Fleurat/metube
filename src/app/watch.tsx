import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/Avatar';
import { PlaybackSettingsSheet } from '@/components/PlaybackSettingsSheet';
import { Player } from '@/components/Player';
import { Thumbnail } from '@/components/Thumbnail';
import { VideoRow } from '@/components/VideoRow';
import { formatRelativeDate, formatViews, shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { useQueue } from '@/lib/queue';
import { shareVideo } from '@/lib/share';
import { absoluteFill, colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useSafeBack } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

const AUTOPLAY_SECONDS = 5;
const MAX_UP_NEXT = 100;

export default function WatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const queue = useQueue();
  const user = useUserData();
  const router = useRouter();
  const goBack = useSafeBack();
  const isFocused = useIsFocused();
  const { width, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // Cold start / deep link: no queue yet, so play through the library in order.
  useEffect(() => {
    if (queue.currentId === null && id && lib.videos.length) {
      queue.start(lib.videos.map((v) => v.id), id);
    }
  }, [queue, id, lib.videos]);

  const currentId = queue.currentId ?? id;
  const video = currentId ? lib.byId.get(currentId) : undefined;

  // Keep the URL in sync with the queue so reload/back land on the right video.
  useEffect(() => {
    if (video && video.id !== id) router.setParams({ id: video.id });
  }, [video, id, router]);

  const [rate, setRate] = useState(user.data.settings.defaultRate);
  const [loop, setLoop] = useState(user.data.settings.loop);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (video) user.recordPlay(video.id, video.duration);
    // Only when the video changes — recordPlay is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  const clearCountdown = useCallback(() => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    setCountdown(null);
  }, []);

  useEffect(() => clearCountdown, [clearCountdown]);

  const goNext = useCallback(() => {
    clearCountdown();
    queue.next();
  }, [queue, clearCountdown]);

  const goPrev = useCallback(() => {
    clearCountdown();
    queue.prev();
  }, [queue, clearCountdown]);

  const onEnded = useCallback(() => {
    if (!user.data.settings.autoplay || !queue.hasNext) return;
    clearCountdown();
    let remaining = AUTOPLAY_SECONDS;
    setCountdown(remaining);
    countdownTimer.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearCountdown();
        queue.next();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }, [user.data.settings.autoplay, queue, clearCountdown]);

  const onProgress = useCallback(
    (position: number, duration: number) => {
      if (video) user.savePosition(video.id, position, duration);
    },
    [video, user],
  );

  const upNext = useMemo(
    () => queue.upNext.map((vid) => lib.byId.get(vid)).filter((v): v is LocalVideo => !!v).slice(0, MAX_UP_NEXT),
    [queue.upNext, lib.byId],
  );
  const queueVideos = useMemo(
    () => queue.ids.map((vid) => lib.byId.get(vid)).filter((v): v is LocalVideo => !!v),
    [queue.ids, lib.byId],
  );
  const nextVideo = upNext[0];

  if (!video) {
    return (
      <View style={[styles.root, styles.center, { paddingTop: insets.top }]}>
        <Text style={styles.missing}>{lib.loading ? 'Loading…' : 'This video is no longer on your phone.'}</Text>
        <Pressable onPress={goBack} style={styles.missingButton}>
          <Text style={styles.missingButtonText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const aspect = video.width > 0 && video.height > 0 ? video.width / video.height : 16 / 9;
  const playerHeight = Math.min(Math.max(width / aspect, (width * 9) / 16), screenHeight * 0.58);
  const history = user.historyFor(video.id);
  const liked = user.isLiked(video.id);
  const disliked = user.isDisliked(video.id);
  const saved = user.isWatchLater(video.id);
  const album = lib.albums.find((a) => a.id === (video.albumId ?? '__default__'));

  const header = (
    <View>
      <View style={styles.details}>
        <Text style={styles.title}>{video.title}</Text>
        <Text style={styles.meta}>
          {formatViews(history?.plays ?? 0)} • {formatRelativeDate(video.creationTime)}
          {'  '}
          <Text style={styles.hashtag}>#{video.albumName.replace(/\s+/g, '')}</Text>
        </Text>
      </View>

      <Pressable
        style={styles.channel}
        onPress={() => album && router.push({ pathname: '/album/[id]', params: { id: album.id } })}>
        <Avatar name={video.albumName} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.channelName} numberOfLines={1}>
            {video.albumName}
          </Text>
          <Text style={styles.channelMeta}>{album ? `${album.assetCount} videos` : ''}</Text>
        </View>
        <View style={styles.subscribe}>
          <Text style={styles.subscribeText}>View album</Text>
        </View>
      </Pressable>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.actions}>
        <View style={styles.likeGroup}>
          <Pressable style={styles.likeHalf} onPress={() => user.toggleLike(video.id)}>
            <MaterialIcons name={liked ? 'thumb-up' : 'thumb-up-off-alt'} size={20} color={colors.text} />
            <Text style={styles.actionText}>{liked ? '1' : 'Like'}</Text>
          </Pressable>
          <View style={styles.likeDivider} />
          <Pressable style={styles.likeHalf} onPress={() => user.toggleDislike(video.id)}>
            <MaterialIcons name={disliked ? 'thumb-down' : 'thumb-down-off-alt'} size={20} color={colors.text} />
          </Pressable>
        </View>
        <ActionChip icon="share" label="Share" onPress={() => shareVideo(video)} />
        <ActionChip icon="repeat" label="Loop" active={loop} onPress={() => setLoop((l) => !l)} />
        <ActionChip icon="shuffle" label="Shuffle" onPress={queue.shuffleRemaining} />
        <ActionChip icon={saved ? 'bookmark' : 'bookmark-border'} label={saved ? 'Saved' : 'Save'} active={saved} onPress={() => user.toggleWatchLater(video.id)} />
        <ActionChip icon="slow-motion-video" label={rate === 1 ? 'Speed' : `${rate}x`} onPress={() => setSettingsOpen(true)} />
      </ScrollView>

      <View style={styles.upNextHeader}>
        <Text style={styles.upNextTitle}>Up next</Text>
        <Text style={styles.upNextCount}>
          {queue.index + 1} / {queue.ids.length}
        </Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.autoplayLabel}>Autoplay</Text>
        <Switch
          value={user.data.settings.autoplay}
          onValueChange={(v) => user.updateSettings({ autoplay: v })}
          trackColor={{ true: colors.like }}
          style={styles.autoplaySwitch}
        />
      </View>
    </View>
  );

  const footer =
    upNext.length === 0 ? (
      <View style={styles.endOfQueue}>
        <Text style={styles.endOfQueueText}>You&apos;ve reached the end of the queue</Text>
        <Pressable
          style={styles.endOfQueueButton}
          onPress={() => queue.start([video.id, ...shuffle(lib.videos.filter((v) => v.id !== video.id)).map((v) => v.id)], video.id)}>
          <MaterialIcons name="shuffle" size={18} color={colors.bg} />
          <Text style={styles.endOfQueueButtonText}>Shuffle everything</Text>
        </Pressable>
      </View>
    ) : null;

  return (
    <View style={styles.root}>
      <View style={{ height: insets.top, backgroundColor: colors.black }} />
      <Player
        key={video.id}
        video={video}
        width={width}
        height={playerHeight}
        rate={rate}
        loop={loop}
        getResumeAt={() => user.historyFor(video.id)?.position}
        hasNext={queue.hasNext}
        hasPrev={queue.hasPrev}
        onNext={goNext}
        onPrev={goPrev}
        onEnded={onEnded}
        onBack={goBack}
        onOpenSettings={() => setSettingsOpen(true)}
        onProgress={onProgress}
        active={isFocused}
        endOverlay={
          countdown !== null && nextVideo ? (
            <View style={styles.countdown} pointerEvents="box-none">
              <Text style={styles.countdownLabel}>Up next in {countdown}</Text>
              <Pressable style={styles.countdownCard} onPress={goNext}>
                <Thumbnail video={nextVideo} style={styles.countdownThumb} />
                <Text style={styles.countdownTitle} numberOfLines={2}>
                  {nextVideo.title}
                </Text>
              </Pressable>
              <View style={styles.countdownButtons}>
                <Pressable style={styles.countdownButton} onPress={clearCountdown}>
                  <Text style={styles.countdownButtonText}>Cancel</Text>
                </Pressable>
                <Pressable style={[styles.countdownButton, styles.countdownPrimary]} onPress={goNext}>
                  <Text style={[styles.countdownButtonText, { color: colors.bg }]}>Play now</Text>
                </Pressable>
              </View>
            </View>
          ) : null
        }
      />

      <FlatList
        data={upNext}
        keyExtractor={(v) => v.id}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        renderItem={({ item }) => (
          <VideoRow video={item} list={queueVideos} onPress={() => { clearCountdown(); queue.jumpTo(item.id); }} />
        )}
        initialNumToRender={6}
        windowSize={7}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        style={styles.list}
      />

      <PlaybackSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        rate={rate}
        onRate={(r) => {
          setRate(r);
          user.updateSettings({ defaultRate: r });
        }}
        loop={loop}
        onLoop={(l) => {
          setLoop(l);
          user.updateSettings({ loop: l });
        }}
      />
    </View>
  );
}

function ActionChip({
  icon,
  label,
  active,
  onPress,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <MaterialIcons name={icon} size={20} color={active ? colors.bg : colors.text} />
      <Text style={[styles.actionText, active && { color: colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  missing: { color: colors.textSecondary, fontSize: 15 },
  missingButton: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 8 },
  missingButtonText: { color: colors.bg, fontWeight: '600' },
  list: { flex: 1 },
  details: { paddingHorizontal: 12, paddingTop: 12 },
  title: { color: colors.text, fontSize: 17, fontWeight: '600', lineHeight: 23 },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 6 },
  hashtag: { color: colors.like },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12 },
  channelName: { color: colors.text, fontSize: 14, fontWeight: '500' },
  channelMeta: { color: colors.textSecondary, fontSize: 12 },
  subscribe: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  subscribeText: { color: colors.bg, fontSize: 13, fontWeight: '600' },
  actions: { paddingHorizontal: 12, gap: 8, paddingBottom: 12 },
  likeGroup: { flexDirection: 'row', backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, alignItems: 'center' },
  likeHalf: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36 },
  likeDivider: { width: 1, height: 22, backgroundColor: colors.surfaceHigher },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 14, height: 36 },
  chipActive: { backgroundColor: colors.text },
  actionText: { color: colors.text, fontSize: 13, fontWeight: '500' },
  upNextHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 8 },
  upNextTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  upNextCount: { color: colors.textSecondary, fontSize: 12 },
  autoplayLabel: { color: colors.textSecondary, fontSize: 12 },
  autoplaySwitch: { transform: [{ scale: 0.8 }] },
  endOfQueue: { alignItems: 'center', padding: 24, gap: 12 },
  endOfQueueText: { color: colors.textSecondary, fontSize: 14 },
  endOfQueueButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9 },
  endOfQueueButtonText: { color: colors.bg, fontWeight: '600', fontSize: 13 },
  countdown: { ...absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)', gap: 10, padding: 12 },
  countdownLabel: { color: colors.white, fontSize: 13, fontWeight: '500' },
  countdownCard: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 320 },
  countdownThumb: { width: 120, borderRadius: 8 },
  countdownTitle: { color: colors.white, fontSize: 14, fontWeight: '500', flex: 1 },
  countdownButtons: { flexDirection: 'row', gap: 10 },
  countdownButton: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  countdownPrimary: { backgroundColor: colors.white },
  countdownButtonText: { color: colors.white, fontSize: 13, fontWeight: '600' },
});
