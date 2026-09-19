import { MaterialIcons } from '@expo/vector-icons';
import * as NavigationBar from 'expo-navigation-bar';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, FlatList, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Avatar } from '@/components/Avatar';
import { MoreVideos } from '@/components/MoreVideos';
import { PlaybackSettingsSheet } from '@/components/PlaybackSettingsSheet';
import { usePlaylistPicker } from '@/components/PlaylistPicker';
import { Player } from '@/components/Player';
import { Thumbnail } from '@/components/Thumbnail';
import { VideoRow } from '@/components/VideoRow';
import { formatDuration, formatRelativeDate, formatViews, shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { useQueue } from '@/lib/queue';
import { shareVideo } from '@/lib/share';
import { absoluteFill, colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useLayout } from '@/lib/useLayout';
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
  const picker = usePlaylistPicker();
  const { width, height: screenHeight, splitWatch } = useLayout();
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
  const [fullscreen, setFullscreen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // "More videos" sheet position: 0 = open, screenHeight = parked below the screen.
  // Driven on the UI thread so it follows the finger; `moreOpen` mirrors it for logic.
  const sheetY = useSharedValue(screenHeight);
  const sheetStartY = useSharedValue(screenHeight);
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: sheetY.value }] }));
  // A soft shadow that fades in as the sheet comes up (the video keeps playing underneath).
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(sheetY.value, [0, screenHeight], [1, 0]) }));

  useEffect(() => {
    if (video) user.recordPlay(video.id, video.duration);
    // Only when the video changes — recordPlay is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id]);

  // ----- fullscreen: rotate for landscape videos, go immersive, hardware back exits -----
  const landscapeVideo = !!video && video.width >= video.height;
  useEffect(() => {
    if (fullscreen) {
      ScreenOrientation.lockAsync(landscapeVideo ? ScreenOrientation.OrientationLock.LANDSCAPE : ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      if (Platform.OS === 'android') NavigationBar.setVisibilityAsync('hidden').catch(() => {});
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      if (Platform.OS === 'android') NavigationBar.setVisibilityAsync('visible').catch(() => {});
    }
  }, [fullscreen, landscapeVideo]);

  useEffect(
    () => () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      if (Platform.OS === 'android') NavigationBar.setVisibilityAsync('visible').catch(() => {});
    },
    [],
  );


  const openSheet = useCallback(() => {
    setMoreOpen(true);
    sheetY.value = withSpring(0, { damping: 22, stiffness: 220, mass: 0.8 });
  }, [sheetY]);

  const closeSheet = useCallback(() => {
    setMoreOpen(false);
    sheetY.value = withTiming(screenHeight, { duration: 220 });
  }, [sheetY, screenHeight]);

  const exitFullscreen = useCallback(() => {
    setMoreOpen(false);
    sheetY.value = screenHeight;
    setFullscreen(false);
  }, [sheetY, screenHeight]);

  const toggleFullscreen = useCallback(() => {
    if (fullscreen) exitFullscreen();
    else setFullscreen(true);
  }, [fullscreen, exitFullscreen]);

  useEffect(() => {
    if (!fullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (moreOpen) closeSheet();
      else exitFullscreen();
      return true;
    });
    return () => sub.remove();
  }, [fullscreen, moreOpen, closeSheet, exitFullscreen]);

  // Park a closed sheet off-screen when the window size changes (rotation) or fullscreen toggles.
  // Reads `moreOpen` through a ref so closing the sheet itself doesn't cut its slide-out short.
  const moreOpenRef = useRef(moreOpen);
  useEffect(() => {
    moreOpenRef.current = moreOpen;
  }, [moreOpen]);
  useEffect(() => {
    if (!moreOpenRef.current) sheetY.value = screenHeight;
  }, [screenHeight, fullscreen, sheetY]);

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

  const { hasNext, hasPrev } = queue;

  /**
   * The only vertical drag gesture on the screen, and it moves through the
   * queue the way the YouTube app does:
   *   sheet closed (inline or fullscreen) → drag up plays the next video, drag down the previous one
   *   fullscreen, sheet open              → the sheet follows the finger; drag down closes it, otherwise it snaps back
   * Entering fullscreen and leaving the screen are on the player's own buttons,
   * so a drag never has to mean two things at once. Sideways drift is tolerated
   * (a thumb never moves in a straight line); only clearly horizontal drags are
   * left to the carousels. A drag past the end of the queue does nothing rather
   * than bouncing, which is why hasNext/hasPrev are checked here.
   */
  const fsPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-12, 12])
        .failOffsetX([-60, 60])
        .onStart(() => {
          'worklet';
          sheetStartY.value = sheetY.value;
        })
        .onUpdate((e) => {
          'worklet';
          // Only an already-open sheet tracks the finger; over the video a drag changes video.
          if (!fullscreen || sheetStartY.value >= screenHeight / 2) return;
          sheetY.value = Math.min(screenHeight, Math.max(0, sheetStartY.value + e.translationY));
        })
        // goNext/goPrev clear the autoplay countdown, which touches a ref. scheduleOnRN
        // hands them to the JS thread once the gesture has ended, but the compiler can't
        // see past it and reads that as a ref access during render.
        // eslint-disable-next-line react-hooks/refs
        .onEnd((e) => {
          'worklet';
          const up = e.translationY < -80 || e.velocityY < -600;
          const down = e.translationY > 80 || e.velocityY > 600;
          if (fullscreen && sheetStartY.value < screenHeight / 2) {
            if (down) scheduleOnRN(closeSheet);
            else sheetY.value = withSpring(0, { damping: 22, stiffness: 220, mass: 0.8 });
            return;
          }
          if (up && hasNext) scheduleOnRN(goNext);
          else if (down && hasPrev) scheduleOnRN(goPrev);
        }),
    [fullscreen, screenHeight, sheetY, sheetStartY, closeSheet, goNext, goPrev, hasNext, hasPrev],
  );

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

  const jumpTo = useCallback(
    (vid: string) => {
      clearCountdown();
      closeSheet();
      queue.jumpTo(vid);
    },
    [clearCountdown, closeSheet, queue],
  );

  const upNext = useMemo(
    () => queue.upNext.map((vid) => lib.byId.get(vid)).filter((v): v is LocalVideo => !!v).slice(0, MAX_UP_NEXT),
    [queue.upNext, lib.byId],
  );
  const queueVideos = useMemo(() => queue.ids.map((vid) => lib.byId.get(vid)).filter((v): v is LocalVideo => !!v), [queue.ids, lib.byId]);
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

  // ----- geometry: the player is absolutely positioned so switching layouts never remounts it -----
  const aspect = video.width > 0 && video.height > 0 ? video.width / video.height : 16 / 9;
  const split = splitWatch && !fullscreen;
  const sideWidth = split ? Math.min(440, Math.max(340, Math.round(width * 0.36))) : 0;
  const mainWidth = width - sideWidth;
  const playerWidth = fullscreen ? width : mainWidth;
  const playerHeight = fullscreen ? screenHeight : Math.min(Math.max(playerWidth / aspect, (playerWidth * 9) / 16), screenHeight * (split ? 0.7 : 0.58));
  const playerTop = fullscreen ? 0 : insets.top;

  const history = user.historyFor(video.id);
  const liked = user.isLiked(video.id);
  const disliked = user.isDisliked(video.id);
  const saved = user.isWatchLater(video.id) || user.playlistsWith(video.id).size > 0;
  const channel = lib.albums.find((a) => a.id === video.albumId);

  const details = (
    <View>
      <View style={styles.details}>
        <Text style={styles.title}>{video.title}</Text>
        <Text style={styles.meta}>
          {formatViews(history?.plays ?? 0)} • {formatRelativeDate(video.creationTime)}
          {'  '}
          <Text style={styles.hashtag}>#{video.albumName.replace(/\s+/g, '')}</Text>
        </Text>
      </View>

      <Pressable style={styles.channel} onPress={() => channel && router.push({ pathname: '/channel/[id]', params: { id: channel.id } })}>
        <Avatar name={video.albumName} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.channelName} numberOfLines={1}>
            {video.albumName}
          </Text>
          <Text style={styles.channelMeta}>{channel ? `${channel.assetCount} videos` : ''}</Text>
        </View>
        <View style={styles.subscribe}>
          <Text style={styles.subscribeText}>View channel</Text>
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
        <ActionChip icon={saved ? 'bookmark' : 'bookmark-border'} label={saved ? 'Saved' : 'Save'} active={saved} onPress={() => picker.open(video.id)} />
        <ActionChip icon="repeat" label="Loop" active={loop} onPress={() => setLoop((l) => !l)} />
        <ActionChip icon="shuffle" label="Shuffle" onPress={queue.shuffleRemaining} />
        <ActionChip icon="slow-motion-video" label={rate === 1 ? 'Speed' : `${rate}x`} onPress={() => setSettingsOpen(true)} />
      </ScrollView>
    </View>
  );

  const upNextHeader = (
    <View style={styles.upNextHeader}>
      <Text style={styles.upNextTitle}>Up next</Text>
      <Text style={styles.upNextCount}>
        {queue.index + 1} / {queue.ids.length}
      </Text>
      <View style={{ flex: 1 }} />
      <Text style={styles.autoplayLabel}>Autoplay</Text>
      <Switch value={user.data.settings.autoplay} onValueChange={(v) => user.updateSettings({ autoplay: v })} trackColor={{ true: colors.like }} style={styles.autoplaySwitch} />
    </View>
  );

  const footer =
    upNext.length === 0 ? (
      <View style={styles.endOfQueue}>
        <Text style={styles.endOfQueueText}>You&apos;ve reached the end of the queue</Text>
        <Pressable style={styles.endOfQueueButton} onPress={() => queue.start([video.id, ...shuffle(lib.videos.filter((v) => v.id !== video.id)).map((v) => v.id)], video.id)}>
          <MaterialIcons name="shuffle" size={18} color={colors.bg} />
          <Text style={styles.endOfQueueButtonText}>Shuffle everything</Text>
        </Pressable>
      </View>
    ) : null;

  const renderUpNext = ({ item }: { item: LocalVideo }) => <VideoRow video={item} list={queueVideos} onPress={() => jumpTo(item.id)} />;

  const fsInsets = { top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right };

  return (
    <View style={styles.root}>
      {fullscreen && <StatusBar hidden />}

      {/* Content under the player */}
      {split ? (
        <View style={[styles.splitRow, { paddingTop: insets.top }]}>
          <ScrollView style={{ width: mainWidth }} contentContainerStyle={{ paddingTop: playerHeight, paddingBottom: insets.bottom + 24 }}>
            {details}
          </ScrollView>
          <FlatList
            data={upNext}
            keyExtractor={(v) => v.id}
            ListHeaderComponent={upNextHeader}
            ListFooterComponent={footer}
            renderItem={renderUpNext}
            initialNumToRender={8}
            windowSize={7}
            style={[styles.sideList, { width: sideWidth }]}
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          />
        </View>
      ) : (
        <FlatList
          data={upNext}
          keyExtractor={(v) => v.id}
          ListHeaderComponent={
            <View>
              {details}
              {upNextHeader}
            </View>
          }
          ListFooterComponent={footer}
          renderItem={renderUpNext}
          initialNumToRender={6}
          windowSize={7}
          contentContainerStyle={{ paddingTop: insets.top + playerHeight, paddingBottom: insets.bottom + 24 }}
          style={styles.list}
        />
      )}

      {/* The player — absolutely positioned; grows to the full window in fullscreen */}
      <View style={[styles.playerBox, fullscreen ? styles.playerFullscreen : { top: playerTop, left: 0, width: playerWidth, height: playerHeight }]}>
        {!fullscreen && <View style={[styles.statusBackdrop, { height: insets.top, top: -insets.top }]} />}
        <GestureDetector gesture={fsPan}>
          <View style={StyleSheet.absoluteFill} collapsable={false}>
            <Player
              key={video.id}
              video={video}
              width={playerWidth}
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
              fullscreen={fullscreen}
              onToggleFullscreen={toggleFullscreen}
              insets={fsInsets}
              fullscreenOverlay={
                <FullscreenOverlay
                  video={video}
                  liked={liked}
                  disliked={disliked}
                  saved={saved}
                  onLike={() => user.toggleLike(video.id)}
                  onDislike={() => user.toggleDislike(video.id)}
                  onShare={() => shareVideo(video)}
                  onSave={() => picker.open(video.id)}
                  onMore={openSheet}
                  insets={fsInsets}
                />
              }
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

            {/* YouTube's "More videos" sheet — slides up with the finger in fullscreen */}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sheetDim, dimStyle]} />
            <Animated.View style={[StyleSheet.absoluteFill, sheetStyle]} pointerEvents={fullscreen && moreOpen ? 'auto' : 'none'}>
              {fullscreen && (
                <MoreVideos
                  current={video}
                  upNext={upNext}
                  width={width}
                  height={screenHeight}
                  insets={fsInsets}
                  onJump={jumpTo}
                  onStartQueue={(list, vid) => {
                    clearCountdown();
                    closeSheet();
                    queue.start(list.map((v) => v.id), vid);
                  }}
                  onClose={closeSheet}
                />
              )}
            </Animated.View>
          </View>
        </GestureDetector>
      </View>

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

/** Title, channel and the like/share rail drawn over the video in fullscreen (YouTube's landscape layout). */
function FullscreenOverlay({
  video,
  liked,
  disliked,
  saved,
  onLike,
  onDislike,
  onShare,
  onSave,
  onMore,
  insets,
}: {
  video: LocalVideo;
  liked: boolean;
  disliked: boolean;
  saved: boolean;
  onLike: () => void;
  onDislike: () => void;
  onShare: () => void;
  onSave: () => void;
  onMore: () => void;
  insets: { top: number; bottom: number; left: number; right: number };
}) {
  return (
    <>
      <View style={[styles.fsTitleBlock, { top: 10 + insets.top, left: 56 + insets.left, right: 120 + insets.right }]} pointerEvents="none">
        <Text style={styles.fsTitle} numberOfLines={1}>
          {video.title}
        </Text>
        <Text style={styles.fsChannel} numberOfLines={1}>
          {video.albumName} • {formatDuration(video.duration)}
        </Text>
      </View>
      <View style={[styles.fsRail, { right: 10 + insets.right }]} pointerEvents="box-none">
        <RailButton icon={liked ? 'thumb-up' : 'thumb-up-off-alt'} label="Like" onPress={onLike} />
        <RailButton icon={disliked ? 'thumb-down' : 'thumb-down-off-alt'} label="Dislike" onPress={onDislike} />
        <RailButton icon="share" label="Share" onPress={onShare} />
        <RailButton icon={saved ? 'bookmark' : 'bookmark-border'} label="Save" onPress={onSave} />
      </View>
      <Pressable onPress={onMore} style={[styles.morePill, { bottom: 56 + insets.bottom }]}>
        <MaterialIcons name="keyboard-arrow-up" size={18} color={colors.white} />
        <Text style={styles.morePillText}>More videos</Text>
      </Pressable>
    </>
  );
}

function RailButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.railButton} hitSlop={6}>
      <MaterialIcons name={icon} size={24} color={colors.white} />
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

function ActionChip({ icon, label, active, onPress }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; active?: boolean; onPress: () => void }) {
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
  splitRow: { flex: 1, flexDirection: 'row' },
  sideList: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
  playerBox: { position: 'absolute', backgroundColor: colors.black, overflow: 'hidden' },
  playerFullscreen: { ...absoluteFill, zIndex: 10 },
  sheetDim: { backgroundColor: 'rgba(0,0,0,0.72)' },
  statusBackdrop: { position: 'absolute', left: 0, right: 0, backgroundColor: colors.black },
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
  // fullscreen overlay
  fsTitleBlock: { position: 'absolute' },
  fsTitle: { color: colors.white, fontSize: 15, fontWeight: '600' },
  fsChannel: { color: 'rgba(255,255,255,0.75)', fontSize: 12, marginTop: 2 },
  fsRail: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', gap: 16 },
  railButton: { alignItems: 'center', gap: 2, width: 56 },
  railLabel: { color: colors.white, fontSize: 11, fontWeight: '500' },
  morePill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  morePillText: { color: colors.white, fontSize: 12, fontWeight: '600' },
});
