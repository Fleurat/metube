import { MaterialIcons } from '@expo/vector-icons';
import { useEvent, useEventListener } from 'expo';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer } from 'expo-video';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { shareVideo } from '@/lib/share';
import { absoluteFill, colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useUserData } from '@/lib/userData';

import { Avatar } from './Avatar';
import { useThumbnail } from './Thumbnail';

type Props = {
  video: LocalVideo;
  width: number;
  height: number;
  /** Only the page currently snapped into view plays */
  isActive: boolean;
  muted: boolean;
  onOpenInPlayer: () => void;
  onOpenMenu: () => void;
  /** Bottom padding so text clears the tab bar / home indicator */
  bottomInset: number;
};

/** One full-screen page of the Shorts feed. */
export const ShortItem = memo(function ShortItem({ video, width, height, isActive, muted, onOpenInPlayer, onOpenMenu, bottomInset }: Props) {
  const user = useUserData();
  const poster = useThumbnail(video);
  const player = useVideoPlayer({ uri: video.uri }, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.25;
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const [progress, setProgress] = useState(0);
  const [firstFrame, setFirstFrame] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [heart] = useState(() => new Animated.Value(0));
  const recorded = useRef(false);

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (isActive) {
      player.play();
      if (!recorded.current) {
        recorded.current = true;
        user.recordPlay(video.id, video.duration);
      }
    } else {
      player.pause();
      player.currentTime = 0;
    }
    // recordPlay is stable; only react to activation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, player]);

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    const d = player.duration || video.duration;
    setProgress(d > 0 ? currentTime / d : 0);
  });

  const togglePlay = useCallback(() => {
    if (player.playing) {
      player.pause();
      setShowPause(true);
    } else {
      player.play();
      setShowPause(false);
    }
  }, [player]);

  const burstHeart = useCallback(() => {
    if (!user.isLiked(video.id)) user.toggleLike(video.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    heart.setValue(0);
    Animated.sequence([
      Animated.spring(heart, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }),
      Animated.delay(350),
      Animated.timing(heart, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [heart, user, video.id]);

  const singleTap = Gesture.Tap()
    .maxDuration(300)
    .runOnJS(true)
    .onEnd((_e, success) => {
      if (success) togglePlay();
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(260)
    .runOnJS(true)
    .onEnd((_e, success) => {
      if (success) burstHeart();
    });
  const gesture = Gesture.Exclusive(doubleTap, singleTap);

  const liked = user.isLiked(video.id);
  const disliked = user.isDisliked(video.id);
  const portrait = video.height > video.width;

  return (
    <View style={{ width, height, backgroundColor: colors.black }}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        contentFit={portrait ? 'cover' : 'contain'}
        onFirstFrameRender={() => setFirstFrame(true)}
      />
      {!firstFrame && poster && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit={portrait ? 'cover' : 'contain'} />
        </View>
      )}

      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill} collapsable={false} />
      </GestureDetector>

      {status === 'loading' && isActive && !isPlaying && (
        <View pointerEvents="none" style={styles.center}>
          <ActivityIndicator color={colors.white} size="large" />
        </View>
      )}

      {showPause && !isPlaying && isActive && (
        <View pointerEvents="none" style={styles.center}>
          <View style={styles.pauseBubble}>
            <MaterialIcons name="play-arrow" size={44} color={colors.white} />
          </View>
        </View>
      )}

      <Animated.View
        pointerEvents="none"
        style={[styles.center, { opacity: heart, transform: [{ scale: heart.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.2] }) }] }]}>
        <MaterialIcons name="favorite" size={110} color={colors.white} />
      </Animated.View>

      {/* Right rail */}
      <View style={[styles.rail, { bottom: bottomInset + 24 }]} pointerEvents="box-none">
        <RailButton icon={liked ? 'thumb-up' : 'thumb-up-off-alt'} label={liked ? 'Liked' : 'Like'} onPress={() => user.toggleLike(video.id)} />
        <RailButton icon={disliked ? 'thumb-down' : 'thumb-down-off-alt'} label="Dislike" onPress={() => user.toggleDislike(video.id)} />
        <RailButton icon="share" label="Share" onPress={() => shareVideo(video)} />
        <RailButton icon="fullscreen" label="Watch" onPress={onOpenInPlayer} />
        <RailButton icon="more-horiz" label="" onPress={onOpenMenu} />
      </View>

      {/* Bottom info */}
      <View style={[styles.info, { paddingBottom: bottomInset + 16 }]} pointerEvents="box-none">
        <View style={styles.channelRow}>
          <Avatar name={video.albumName} size={32} />
          <Text style={styles.channel} numberOfLines={1}>
            @{video.albumName.replace(/\s+/g, '')}
          </Text>
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {video.title}
        </Text>
      </View>

      <View style={[styles.progressTrack, { bottom: bottomInset }]}>
        <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
      </View>
    </View>
  );
});

function RailButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.railButton} hitSlop={6}>
      <MaterialIcons name={icon} size={28} color={colors.white} />
      {label ? <Text style={styles.railLabel}>{label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Explicit size (not just absoluteFill) so the web <video> element doesn't fall back to its intrinsic size.
  video: { ...absoluteFill, width: '100%', height: '100%' },
  center: { ...absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pauseBubble: { width: 80, height: 80, borderRadius: 40, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  rail: { position: 'absolute', right: 8, alignItems: 'center', gap: 18 },
  railButton: { alignItems: 'center', gap: 3, width: 56 },
  railLabel: { color: colors.white, fontSize: 12, fontWeight: '500' },
  info: { position: 'absolute', left: 12, right: 76, bottom: 0, gap: 8 },
  channelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  channel: { color: colors.white, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  title: { color: colors.white, fontSize: 14, lineHeight: 19 },
  progressTrack: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.progressTrack },
  progressFill: { height: 2, backgroundColor: colors.white },
});
