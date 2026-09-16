import { MaterialIcons } from '@expo/vector-icons';
import { useEvent, useEventListener } from 'expo';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { VideoView, useVideoPlayer } from 'expo-video';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { formatDuration } from '@/lib/format';
import { absoluteFill, colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';

import { useThumbnail } from './Thumbnail';

export type PlayerInsets = { top: number; bottom: number; left: number; right: number };

export type PlayerProps = {
  video: LocalVideo;
  width: number;
  height: number;
  rate: number;
  loop: boolean;
  /** Called once the source is ready; return seconds to resume from (ignored near the start/end) */
  getResumeAt?: () => number | undefined;
  hasNext: boolean;
  hasPrev: boolean;
  onNext: () => void;
  onPrev: () => void;
  /** Fired when playback reaches the end (not fired while looping) */
  onEnded: () => void;
  /** Chevron in inline mode (dismiss the watch screen) */
  onBack: () => void;
  onOpenSettings: () => void;
  onProgress: (position: number, duration: number) => void;
  /** Pause when the screen isn't focused */
  active: boolean;
  /** Rendered over the video (e.g. the autoplay countdown) */
  endOverlay?: React.ReactNode;
  /** Custom fullscreen: the parent sizes the player to the window and rotates */
  fullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Swipe up: inline → enter fullscreen; fullscreen → "More videos" */
  onSwipeUp?: () => void;
  /** Swipe down: inline → dismiss; fullscreen → exit fullscreen */
  onSwipeDown?: () => void;
  /** Extra controls shown only in fullscreen (title, like/share rail…) */
  fullscreenOverlay?: React.ReactNode;
  /** Safe-area insets to respect in fullscreen (notch / home indicator) */
  insets?: PlayerInsets;
};

const SEEK_STEP = 10;
const CONTROLS_TIMEOUT = 3000;
const NO_INSETS: PlayerInsets = { top: 0, bottom: 0, left: 0, right: 0 };

/**
 * YouTube-style player: tap to toggle controls, double-tap either side to skip
 * ±10s, hold to play at 2x, drag the red bar to scrub, prev/next in the centre,
 * swipe up/down for fullscreen and the "More videos" panel.
 *
 * Mount it with `key={video.id}` so per-video state resets when the queue advances.
 */
export function Player(props: PlayerProps) {
  const {
    video,
    width,
    height,
    rate,
    loop,
    getResumeAt,
    hasNext,
    hasPrev,
    onNext,
    onPrev,
    onEnded,
    onBack,
    onOpenSettings,
    onProgress,
    active,
    endOverlay,
    fullscreen,
    onToggleFullscreen,
    onSwipeUp,
    onSwipeDown,
    fullscreenOverlay,
  } = props;
  const insets = fullscreen ? (props.insets ?? NO_INSETS) : NO_INSETS;

  const player = useVideoPlayer({ uri: video.uri, metadata: { title: video.title, artist: video.albumName } }, (p) => {
    p.timeUpdateEventInterval = 0.25;
  });
  const poster = useThumbnail(video);

  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });

  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video.duration);
  const [controls, setControls] = useState(true);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const [holding, setHolding] = useState(false);
  const [firstFrame, setFirstFrame] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<{ side: 'left' | 'right'; seconds: number } | null>(null);

  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekAccum = useRef(0);
  const resumeApplied = useRef(false);
  const progressTick = useRef(0);
  // Tap detection runs through both gesture-handler and the RN responder system
  // (Android's video surface has been seen to swallow one or the other); these
  // refs make sure a physical tap is only acted on once.
  const lastTapHandled = useRef(0);
  const touchStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const pendingSingle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapUp = useRef<{ x: number; t: number } | null>(null);

  // ----- player configuration -------------------------------------------------
  useEffect(() => {
    player.loop = loop;
  }, [player, loop]);

  useEffect(() => {
    player.playbackRate = holding ? 2 : rate;
  }, [player, rate, holding]);

  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [player, active]);

  useEventListener(player, 'statusChange', ({ status: s }) => {
    if (s === 'readyToPlay' && !resumeApplied.current) {
      resumeApplied.current = true;
      const d = player.duration || video.duration;
      if (d > 0) setDuration(d);
      const resumeAt = getResumeAt?.();
      if (resumeAt && resumeAt > 5 && d - resumeAt > 10) {
        player.currentTime = resumeAt;
        setTime(resumeAt);
      }
    }
  });

  useEventListener(player, 'sourceLoad', ({ duration: d }) => {
    if (d > 0) setDuration(d);
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (scrubTime !== null) return;
    setTime(currentTime);
    if (ended && currentTime < 1) setEnded(false);
    // ~1 s cadence for persisting the resume position.
    if (++progressTick.current % 4 === 0) onProgress(currentTime, player.duration || duration);
  });

  useEventListener(player, 'playToEnd', () => {
    if (loop) return;
    setEnded(true);
    setControls(true);
    onProgress(player.duration || duration, player.duration || duration);
    onEnded();
  });

  // ----- controls visibility --------------------------------------------------
  const scheduleHide = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), CONTROLS_TIMEOUT);
  }, []);

  useEffect(() => {
    if (controls && isPlaying && !ended && scrubTime === null) scheduleHide();
    else if (hideTimer.current) clearTimeout(hideTimer.current);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [controls, isPlaying, ended, scrubTime, scheduleHide]);

  const poke = useCallback(() => {
    setControls(true);
    scheduleHide();
  }, [scheduleHide]);

  // Entering / leaving fullscreen always shows the controls briefly (deferred a tick: not a render-phase update).
  useEffect(() => {
    const t = setTimeout(poke, 0);
    return () => clearTimeout(t);
  }, [fullscreen, poke]);

  // ----- actions --------------------------------------------------------------
  const togglePlay = useCallback(() => {
    if (ended) {
      setEnded(false);
      player.replay();
      player.play();
    } else if (player.playing) {
      player.pause();
    } else {
      player.play();
    }
    poke();
  }, [player, ended, poke]);

  const seekBy = useCallback(
    (delta: number) => {
      const d = player.duration || duration;
      const target = Math.max(0, Math.min(d, player.currentTime + delta));
      player.currentTime = target;
      setTime(target);
      if (ended && delta < 0) {
        setEnded(false);
        player.play();
      }
    },
    [player, duration, ended],
  );

  const showSeekFeedback = useCallback((side: 'left' | 'right') => {
    seekAccum.current = (feedbackTimer.current ? seekAccum.current : 0) + SEEK_STEP;
    setSeekFeedback({ side, seconds: seekAccum.current });
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => {
      feedbackTimer.current = null;
      setSeekFeedback(null);
    }, 700);
  }, []);

  const handleDoubleTap = useCallback(
    (x: number) => {
      const side = x < width / 2 ? 'left' : 'right';
      seekBy(side === 'left' ? -SEEK_STEP : SEEK_STEP);
      showSeekFeedback(side);
      Haptics.selectionAsync().catch(() => {});
    },
    [width, seekBy, showSeekFeedback],
  );

  /** Single tap toggles the controls; guarded so GH and the responder path can't both fire for one tap. */
  const onSingleTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapHandled.current < 250) return;
    lastTapHandled.current = now;
    setControls((c) => !c);
  }, []);

  const onDoubleTap = useCallback(
    (x: number) => {
      const now = Date.now();
      if (now - lastTapHandled.current < 250) return;
      lastTapHandled.current = now;
      handleDoubleTap(x);
    },
    [handleDoubleTap],
  );

  // Responder-system fallback: classifies touches into single / double taps by hand.
  const onTouchStart = useCallback((e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    touchStart.current = { x: locationX, y: locationY, t: Date.now() };
  }, []);
  const onTouchEnd = useCallback(
    (e: GestureResponderEvent) => {
      const start = touchStart.current;
      touchStart.current = null;
      if (!start) return;
      const { locationX, locationY } = e.nativeEvent;
      const now = Date.now();
      const moved = Math.hypot(locationX - start.x, locationY - start.y);
      if (moved > 12 || now - start.t > 300) return;
      const prev = lastTapUp.current;
      lastTapUp.current = { x: locationX, t: now };
      if (prev && now - prev.t < 280 && Math.abs(prev.x - locationX) < 60) {
        if (pendingSingle.current) clearTimeout(pendingSingle.current);
        pendingSingle.current = null;
        lastTapUp.current = null;
        onDoubleTap(locationX);
        return;
      }
      if (pendingSingle.current) clearTimeout(pendingSingle.current);
      pendingSingle.current = setTimeout(() => {
        pendingSingle.current = null;
        onSingleTap();
      }, 290);
    },
    [onSingleTap, onDoubleTap],
  );
  useEffect(
    () => () => {
      if (pendingSingle.current) clearTimeout(pendingSingle.current);
    },
    [],
  );

  // ----- gestures -------------------------------------------------------------
  const gestures = useMemo(() => {
    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDuration(300)
      .runOnJS(true)
      // eslint-disable-next-line react-hooks/refs -- touch handlers, not render
      .onEnd((_e, success) => {
        if (success) onSingleTap();
      });
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDelay(280)
      .runOnJS(true)
      // Gesture callbacks only run on touch events, not during render.
      // eslint-disable-next-line react-hooks/refs
      .onEnd((e, success) => {
        if (success) onDoubleTap(e.x);
      });
    const longPress = Gesture.LongPress()
      .minDuration(450)
      .runOnJS(true)
      .onStart(() => {
        if (!player.playing) return;
        setHolding(true);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      })
      .onFinalize(() => setHolding(false));
    // Vertical swipe as a pan (not a fling): a slow drag counts too, like YouTube's
    // "drag up for more videos / drag down to minimise". Needs 16 px of vertical
    // travel to start, gives up if the finger moves mostly sideways.
    const vSwipe = Gesture.Pan()
      .enabled(!!onSwipeUp || !!onSwipeDown)
      .activeOffsetY([-16, 16])
      .failOffsetX([-28, 28])
      .runOnJS(true)
      .onEnd((e) => {
        if (e.translationY < -48 || e.velocityY < -600) onSwipeUp?.();
        else if (e.translationY > 48 || e.velocityY > 600) onSwipeDown?.();
      });
    return Gesture.Simultaneous(longPress, Gesture.Exclusive(vSwipe, doubleTap, singleTap));
  }, [onSingleTap, onDoubleTap, player, onSwipeUp, onSwipeDown]);

  // ----- seek bar -------------------------------------------------------------
  const barLeft = 12 + insets.left;
  const barWidth = width - 24 - insets.left - insets.right;
  const barBottom = 2 + insets.bottom;
  const shownTime = scrubTime ?? time;
  const fraction = duration > 0 ? Math.min(1, Math.max(0, shownTime / duration)) : 0;

  const timeAtX = useCallback((x: number) => Math.max(0, Math.min(duration, (x / barWidth) * duration)), [barWidth, duration]);

  const scrub = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .activeOffsetX([-2, 2])
        .onBegin((e) => setScrubTime(timeAtX(e.x)))
        .onUpdate((e) => setScrubTime(timeAtX(e.x)))
        // eslint-disable-next-line react-hooks/refs -- touch handlers, not render
        .onFinalize((e) => {
          const t = timeAtX(e.x);
          player.currentTime = t;
          setTime(t);
          setScrubTime(null);
          if (ended && t < duration - 1) {
            setEnded(false);
            player.play();
          }
          poke();
        }),
    [timeAtX, player, ended, duration, poke],
  );

  const loading = status === 'loading' || (!firstFrame && status !== 'error');
  const centerIcon = ended ? 'replay' : isPlaying ? 'pause' : 'play-arrow';
  const big = fullscreen && Math.min(width, height) >= 500;

  return (
    <View style={[styles.root, { width, height }]}>
      <VideoView
        player={player}
        style={styles.video}
        nativeControls={false}
        contentFit="contain"
        allowsPictureInPicture
        fullscreenOptions={{ enable: false }}
        // A SurfaceView can composite above the overlay controls on some Android devices; TextureView never does.
        surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
        onFirstFrameRender={() => setFirstFrame(true)}
      />

      {!firstFrame && poster && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="contain" />
        </View>
      )}

      {/* Gesture layer: taps / double taps / hold / swipes */}
      <GestureDetector gesture={gestures}>
        <View
          style={StyleSheet.absoluteFill}
          collapsable={false}
          onStartShouldSetResponder={() => true}
          onResponderGrant={onTouchStart}
          onResponderRelease={onTouchEnd}
          onResponderTerminate={() => {
            touchStart.current = null;
          }}
        />
      </GestureDetector>

      {seekFeedback && (
        <View pointerEvents="none" style={[styles.seekFeedback, seekFeedback.side === 'left' ? styles.seekLeft : styles.seekRight]}>
          <MaterialIcons name={seekFeedback.side === 'left' ? 'fast-rewind' : 'fast-forward'} size={30} color={colors.white} />
          <Text style={styles.seekText}>{seekFeedback.seconds} seconds</Text>
        </View>
      )}

      {holding && (
        <View pointerEvents="none" style={[styles.holdPill, { top: 10 + insets.top }]}>
          <Text style={styles.holdText}>2x</Text>
          <MaterialIcons name="fast-forward" size={16} color={colors.white} />
        </View>
      )}

      {status === 'error' && (
        <View pointerEvents="none" style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={36} color={colors.white} />
          <Text style={styles.errorText}>This video can&apos;t be played</Text>
        </View>
      )}

      {/* Controls layer */}
      {controls && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim]} />

          <View style={[styles.topRow, { top: 4 + insets.top, left: 4 + insets.left, right: 4 + insets.right }]} pointerEvents="box-none">
            <Pressable hitSlop={10} onPress={fullscreen ? onToggleFullscreen : onBack} style={styles.iconButton}>
              <MaterialIcons name="keyboard-arrow-down" size={28} color={colors.white} />
            </Pressable>
            <View style={{ flex: 1 }} />
            {rate !== 1 && (
              <Pressable onPress={onOpenSettings} style={styles.ratePill}>
                <Text style={styles.rateText}>{rate}x</Text>
              </Pressable>
            )}
            <Pressable hitSlop={10} onPress={onOpenSettings} style={styles.iconButton}>
              <MaterialIcons name="settings" size={22} color={colors.white} />
            </Pressable>
          </View>

          {!endOverlay && (
            <View style={styles.centerRow} pointerEvents="box-none">
              <Pressable hitSlop={12} onPress={onPrev} disabled={!hasPrev} style={[styles.sideButton, big && styles.sideButtonBig, !hasPrev && styles.disabled]}>
                <MaterialIcons name="skip-previous" size={big ? 42 : 34} color={colors.white} />
              </Pressable>
              <Pressable onPress={togglePlay} style={[styles.playButton, big && styles.playButtonBig]}>
                {loading && !ended && !isPlaying ? (
                  <ActivityIndicator color={colors.white} size="large" />
                ) : (
                  <MaterialIcons name={centerIcon} size={big ? 58 : 46} color={colors.white} />
                )}
              </Pressable>
              <Pressable hitSlop={12} onPress={onNext} disabled={!hasNext} style={[styles.sideButton, big && styles.sideButtonBig, !hasNext && styles.disabled]}>
                <MaterialIcons name="skip-next" size={big ? 42 : 34} color={colors.white} />
              </Pressable>
            </View>
          )}

          {fullscreen && fullscreenOverlay}

          <View style={[styles.bottomRow, { left: 12 + insets.left, right: 4 + insets.right, bottom: 26 + insets.bottom }]} pointerEvents="box-none">
            <Text style={styles.timeText}>
              {formatDuration(shownTime)}
              <Text style={styles.timeTotal}> / {formatDuration(duration)}</Text>
            </Text>
            <View style={{ flex: 1 }} />
            <Pressable hitSlop={10} onPress={onToggleFullscreen} style={styles.iconButton}>
              <MaterialIcons name={fullscreen ? 'fullscreen-exit' : 'fullscreen'} size={26} color={colors.white} />
            </Pressable>
          </View>
        </View>
      )}

      {endOverlay}

      {/* Seek bar — thick & draggable with controls, thin red line without */}
      {controls ? (
        <GestureDetector gesture={scrub}>
          <View style={[styles.seekArea, { left: barLeft, width: barWidth, bottom: barBottom }]} collapsable={false}>
            {scrubTime !== null && (
              <View style={[styles.scrubBubble, { left: Math.min(barWidth - 56, Math.max(0, fraction * barWidth - 28)) }]}>
                <Text style={styles.scrubBubbleText}>{formatDuration(scrubTime)}</Text>
              </View>
            )}
            <View style={styles.track}>
              <View style={[styles.fill, { width: fraction * barWidth }]} />
            </View>
            <View style={[styles.knob, scrubTime !== null && styles.knobActive, { left: fraction * barWidth - 7 }]} />
          </View>
        </GestureDetector>
      ) : (
        <View pointerEvents="none" style={[styles.thinTrack, { bottom: insets.bottom }]}>
          <View style={[styles.thinFill, { width: `${fraction * 100}%` }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Explicit size (not just absoluteFill) so the web <video> element doesn't fall back to its intrinsic size.
  video: { ...absoluteFill, width: '100%', height: '100%' },
  root: { backgroundColor: colors.black, overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  topRow: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  iconButton: { padding: 8 },
  ratePill: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, marginRight: 4 },
  rateText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  centerRow: { ...absoluteFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 48 },
  sideButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  sideButtonBig: { width: 60, height: 60, borderRadius: 30 },
  playButton: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)' },
  playButtonBig: { width: 84, height: 84, borderRadius: 42 },
  disabled: { opacity: 0.3 },
  bottomRow: { position: 'absolute', flexDirection: 'row', alignItems: 'center' },
  timeText: { color: colors.white, fontSize: 12, fontWeight: '500' },
  timeTotal: { color: 'rgba(255,255,255,0.7)' },
  seekArea: { position: 'absolute', height: 22, justifyContent: 'center' },
  track: { height: 3, backgroundColor: colors.progressTrack, borderRadius: 2 },
  fill: { height: 3, backgroundColor: colors.red, borderRadius: 2 },
  knob: { position: 'absolute', top: 4, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.red },
  knobActive: { transform: [{ scale: 1.3 }] },
  scrubBubble: { position: 'absolute', top: -30, width: 56, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 4, paddingVertical: 3 },
  scrubBubbleText: { color: colors.white, fontSize: 12, fontWeight: '600' },
  thinTrack: { position: 'absolute', left: 0, right: 0, height: 2, backgroundColor: colors.progressTrack },
  thinFill: { height: 2, backgroundColor: colors.red },
  seekFeedback: { position: 'absolute', top: 0, bottom: 0, width: '40%', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  seekLeft: { left: 0, borderTopRightRadius: 200, borderBottomRightRadius: 200 },
  seekRight: { right: 0, borderTopLeftRadius: 200, borderBottomLeftRadius: 200 },
  seekText: { color: colors.white, fontSize: 12, fontWeight: '500', marginTop: 2 },
  holdPill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  holdText: { color: colors.white, fontSize: 13, fontWeight: '600' },
  errorBox: { ...absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 8 },
  errorText: { color: colors.white, fontSize: 14 },
});
