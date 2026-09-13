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
};

/** Full-width feed card, like the YouTube home tab. */
export const VideoCard = memo(function VideoCard({ video, list }: Props) {
  const { openVideo, actionsFor } = useVideoActions();
  const user = useUserData();
  const [menu, setMenu] = useState(false);
  const h = user.historyFor(video.id);
  const progress = h && h.duration > 0 ? h.position / h.duration : undefined;
  const meta = [video.albumName, formatViews(h?.plays ?? 0), formatRelativeDate(video.creationTime)]
    .filter(Boolean)
    .join(' • ');

  return (
    <Pressable onPress={() => openVideo(video, list)} onLongPress={() => setMenu(true)} style={styles.card}>
      <Thumbnail video={video} rounded={false} progress={progress} style={styles.thumb} />
      <View style={styles.info}>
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
  thumb: { width: '100%' },
  info: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 12, gap: 12 },
  textCol: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '500', lineHeight: 20 },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
  more: { paddingTop: 2 },
});
