import { MaterialIcons } from '@expo/vector-icons';
import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatRelativeDate, formatViews } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

import { BottomSheet } from './BottomSheet';
import { Thumbnail } from './Thumbnail';

type Props = {
  video: LocalVideo;
  list: LocalVideo[];
  /** Highlight as the currently playing item */
  active?: boolean;
  /** Override tap behaviour (e.g. jump within the current queue) */
  onPress?: () => void;
  /** Override the ⋮ menu (e.g. playlist-specific actions) */
  onMenu?: () => void;
  subtitle?: string;
};

/** Compact row with a small thumbnail — used for Up next, search and library lists. */
export const VideoRow = memo(function VideoRow({ video, list, active, onPress, onMenu, subtitle }: Props) {
  const { openVideo, actionsFor } = useVideoActions();
  const user = useUserData();
  const [menu, setMenu] = useState(false);
  const h = user.historyFor(video.id);
  const progress = h && h.duration > 0 ? h.position / h.duration : undefined;
  const meta = subtitle ?? [video.albumName, formatViews(h?.plays ?? 0), formatRelativeDate(video.creationTime)].join(' • ');

  return (
    <Pressable
      onPress={onPress ?? (() => openVideo(video, list))}
      onLongPress={onMenu ?? (() => setMenu(true))}
      style={({ pressed }) => [styles.row, active && styles.active, pressed && styles.pressed]}>
      <Thumbnail video={video} style={styles.thumb} progress={progress} />
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={2}>
          {video.title}
        </Text>
        <Text style={styles.meta} numberOfLines={2}>
          {meta}
        </Text>
        {active && (
          <View style={styles.nowPlaying}>
            <MaterialIcons name="equalizer" size={14} color={colors.red} />
            <Text style={styles.nowPlayingText}>Now playing</Text>
          </View>
        )}
      </View>
      <Pressable hitSlop={12} onPress={onMenu ?? (() => setMenu(true))} style={styles.more}>
        <MaterialIcons name="more-vert" size={20} color={colors.text} />
      </Pressable>
      {!onMenu && <BottomSheet visible={menu} onClose={() => setMenu(false)} actions={actionsFor(video, list)} />}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 6, gap: 12 },
  active: { backgroundColor: colors.surface },
  pressed: { opacity: 0.8 },
  thumb: { width: 160, borderRadius: 8 },
  textCol: { flex: 1, paddingTop: 2 },
  title: { color: colors.text, fontSize: 14, fontWeight: '500', lineHeight: 19 },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  nowPlaying: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  nowPlayingText: { color: colors.red, fontSize: 12, fontWeight: '500' },
  more: { paddingTop: 2 },
});
