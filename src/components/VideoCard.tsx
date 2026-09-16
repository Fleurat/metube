import { MaterialIcons } from '@expo/vector-icons';
import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatRelativeDate, formatViews } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

import { Avatar } from './Avatar';
import { BottomSheet } from './BottomSheet';
import { Thumbnail } from './Thumbnail';

type Props = {
  video: LocalVideo;
  /** The list this card belongs to — becomes the playback queue */
  list: LocalVideo[];
  /** Tablet grid: rounded thumbnail inside a padded cell instead of an edge-to-edge card */
  grid?: boolean;
};

/** Feed card, like the YouTube home tab (edge-to-edge on phones, grid cells on tablets). */
export const VideoCard = memo(function VideoCard({ video, list, grid }: Props) {
  const { openVideo, actionsFor } = useVideoActions();
  const user = useUserData();
  const [menu, setMenu] = useState(false);
  const h = user.historyFor(video.id);
  const progress = h && h.duration > 0 ? h.position / h.duration : undefined;
  const meta = [video.albumName, formatViews(h?.plays ?? 0), formatRelativeDate(video.creationTime)]
    .filter(Boolean)
    .join(' • ');

  return (
    <Pressable onPress={() => openVideo(video, list)} onLongPress={() => setMenu(true)} style={[styles.card, grid && styles.cardGrid]}>
      <Thumbnail video={video} rounded={!!grid} progress={progress} style={styles.thumb} />
      <View style={[styles.info, grid && styles.infoGrid]}>
        <Avatar name={video.albumName} />
        <View style={styles.textCol}>
          <Text style={styles.title} numberOfLines={2}>
            {video.title}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <Pressable hitSlop={12} onPress={() => setMenu(true)} style={styles.more}>
          <MaterialIcons name="more-vert" size={20} color={colors.text} />
        </Pressable>
      </View>
      <BottomSheet visible={menu} onClose={() => setMenu(false)} actions={actionsFor(video, list)} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { marginBottom: 16 },
  cardGrid: { flex: 1, marginBottom: 20 },
  thumb: { width: '100%' },
  info: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 12, gap: 12 },
  infoGrid: { paddingHorizontal: 4 },
  textCol: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '500', lineHeight: 20 },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
  more: { paddingTop: 2 },
});
