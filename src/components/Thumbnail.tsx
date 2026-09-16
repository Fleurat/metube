import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { formatDuration } from '@/lib/format';
import { getCachedThumbnail, getThumbnail } from '@/lib/thumbnails';
import { absoluteFill, colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';

type Props = {
  video: LocalVideo;
  style?: StyleProp<ViewStyle>;
  rounded?: boolean;
  /** 0..1 watched fraction; renders the red resume bar */
  progress?: number;
  showDuration?: boolean;
};

export function useThumbnail(video: LocalVideo): string | null {
  const cached = video.mediaType === 'audio' && !video.thumbnailUri ? null : getCachedThumbnail(video);
  const [generated, setGenerated] = useState<{ id: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (cached !== undefined) return;
    let alive = true;
    getThumbnail(video).then((uri) => {
      if (alive) setGenerated({ id: video.id, uri });
    });
    return () => {
      alive = false;
    };
  }, [video, cached]);
  if (cached !== undefined) return cached;
  return generated?.id === video.id ? generated.uri : null;
}

export function Thumbnail({ video, style, rounded = true, progress, showDuration = true }: Props) {
  const uri = useThumbnail(video);
  return (
    <View style={[styles.container, rounded && styles.rounded, style]}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={video.id} />
      ) : (
        <View style={styles.placeholder}>
          <MaterialIcons name={video.mediaType === 'audio' ? 'music-note' : 'play-circle-outline'} size={36} color={colors.textTertiary} />
        </View>
      )}
      {showDuration && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{formatDuration(video.duration)}</Text>
        </View>
      )}
      {progress !== undefined && progress > 0 && (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(100, progress * 100)}%` }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surfaceHigh,
    overflow: 'hidden',
    aspectRatio: 16 / 9,
  },
  rounded: { borderRadius: radius.md },
  placeholder: { ...absoluteFill, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: '500' },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: colors.progressTrack,
  },
  progressFill: { height: 3, backgroundColor: colors.red },
});
