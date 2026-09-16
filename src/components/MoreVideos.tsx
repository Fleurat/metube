import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { formatRelativeDate, formatViews, shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { absoluteFill, colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

import { Avatar } from './Avatar';
import { BottomSheet } from './BottomSheet';
import { Thumbnail, useThumbnail } from './Thumbnail';

type Props = {
  current: LocalVideo;
  /** The rest of the queue, in order */
  upNext: LocalVideo[];
  width: number;
  height: number;
  insets: { top: number; bottom: number; left: number; right: number };
  /** Jump within the current queue */
  onJump: (id: string) => void;
  /** Start a new queue (chip other than "All") */
  onStartQueue: (list: LocalVideo[], id: string) => void;
  onClose: () => void;
};

type ChipDef = { key: string; label: string; videos: LocalVideo[] };

/**
 * YouTube's fullscreen "More videos" sheet: the video dims behind a blurred
 * poster, filter chips on top, and a horizontal carousel of big cards.
 * Swipe down anywhere (or tap ✕) to close.
 */
export function MoreVideos({ current, upNext, width, height, insets, onJump, onStartQueue, onClose }: Props) {
  const lib = useLibrary();
  const user = useUserData();
  const { actionsFor } = useVideoActions();
  const poster = useThumbnail(current);
  const [chip, setChip] = useState('all');
  const [menuFor, setMenuFor] = useState<LocalVideo | null>(null);

  const chips = useMemo<ChipDef[]>(() => {
    const notCurrent = (v: LocalVideo) => v.id !== current.id;
    const resolve = (ids: string[]) => ids.map((id) => lib.byId.get(id)).filter((v): v is LocalVideo => !!v && v.id !== current.id);
    const sameChannel = lib.videos.filter((v) => v.albumId === current.albumId && notCurrent(v));
    const list: ChipDef[] = [{ key: 'all', label: 'All', videos: upNext }];
    if (sameChannel.length) list.push({ key: 'channel', label: current.albumName, videos: sameChannel });
    for (const p of user.data.playlists) {
      const vids = resolve(p.videoIds);
      if (vids.length) list.push({ key: `pl:${p.id}`, label: p.name, videos: vids });
    }
    const later = resolve(user.data.watchLater);
    if (later.length) list.push({ key: 'later', label: 'Watch later', videos: later });
    const liked = resolve(user.data.liked);
    if (liked.length) list.push({ key: 'liked', label: 'Liked', videos: liked });
    list.push({ key: 'foryou', label: 'For you', videos: shuffle(lib.videos.filter(notCurrent), current.id.length + lib.videos.length) });
    return list;
  }, [current, upNext, lib.videos, lib.byId, user.data.playlists, user.data.watchLater, user.data.liked]);

  const active = chips.find((c) => c.key === chip) ?? chips[0];
  const landscape = width > height;
  const cardWidth = landscape ? Math.min(440, Math.round(width * 0.42)) : Math.round(width * 0.8);
  const gap = 16;

  // Drag down anywhere on the sheet to dismiss; sideways movement is left to the carousels.
  const swipeDown = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(16)
        .failOffsetX([-28, 28])
        .runOnJS(true)
        .onEnd((e) => {
          if (e.translationY > 48 || e.velocityY > 600) onClose();
        }),
    [onClose],
  );

  const open = (video: LocalVideo) => {
    if (active.key === 'all') onJump(video.id);
    else onStartQueue([current, ...active.videos], video.id);
  };

  return (
    <GestureDetector gesture={swipeDown}>
      <View style={[styles.root, { width, height }]} collapsable={false}>
        {poster && <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={30} />}
        <View style={styles.dim} />

        <View style={[styles.header, { paddingTop: 14 + insets.top, paddingLeft: 20 + insets.left, paddingRight: 16 + insets.right }]}>
          <Text style={styles.title}>More videos</Text>
          <View style={{ flex: 1 }} />
          <Pressable hitSlop={12} onPress={onClose}>
            <MaterialIcons name="close" size={30} color={colors.white} />
          </Pressable>
        </View>

        <FlatList
          horizontal
          data={chips}
          keyExtractor={(c) => c.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.chips, { paddingLeft: 20 + insets.left, paddingRight: 20 + insets.right }]}
          renderItem={({ item }) => (
            <Pressable onPress={() => setChip(item.key)} style={[styles.chip, item.key === active.key && styles.chipActive]}>
              <Text style={[styles.chipText, item.key === active.key && styles.chipTextActive]} numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          )}
        />

        <FlatList
          key={active.key}
          horizontal
          data={active.videos}
          keyExtractor={(v) => v.id}
          showsHorizontalScrollIndicator={false}
          snapToInterval={cardWidth + gap}
          snapToAlignment="start"
          decelerationRate="fast"
          contentContainerStyle={{ paddingLeft: 20 + insets.left, paddingRight: 20 + insets.right, gap, paddingBottom: 12 + insets.bottom }}
          style={styles.carousel}
          renderItem={({ item }) => <Card video={item} width={cardWidth} onPress={() => open(item)} onMenu={() => setMenuFor(item)} plays={user.historyFor(item.id)?.plays ?? 0} />}
          ListEmptyComponent={<Text style={styles.empty}>Nothing here yet.</Text>}
          initialNumToRender={4}
          windowSize={5}
        />

        <BottomSheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.title} actions={menuFor ? actionsFor(menuFor, active.videos) : []} />
      </View>
    </GestureDetector>
  );
}

function Card({ video, width, plays, onPress, onMenu }: { video: LocalVideo; width: number; plays: number; onPress: () => void; onMenu: () => void }) {
  return (
    <Pressable onPress={onPress} onLongPress={onMenu} style={{ width }}>
      <Thumbnail video={video} style={styles.thumb} />
      <View style={styles.cardInfo}>
        <Avatar name={video.albumName} size={36} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {video.title}
          </Text>
          <Text style={styles.cardMeta} numberOfLines={1}>
            {video.albumName} · {formatViews(plays)} · {formatRelativeDate(video.creationTime)}
          </Text>
        </View>
        <Pressable hitSlop={10} onPress={onMenu} style={styles.more}>
          <MaterialIcons name="more-vert" size={22} color={colors.white} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { ...absoluteFill, backgroundColor: colors.black },
  dim: { ...absoluteFill, backgroundColor: 'rgba(0,0,0,0.72)' },
  header: { flexDirection: 'row', alignItems: 'center', paddingBottom: 12 },
  title: { color: colors.white, fontSize: 20, fontWeight: '600' },
  chips: { gap: 10, paddingBottom: 14, alignItems: 'center' },
  chip: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 10, paddingHorizontal: 14, height: 38, justifyContent: 'center', maxWidth: 220 },
  chipActive: { backgroundColor: colors.white },
  chipText: { color: colors.white, fontSize: 15, fontWeight: '500' },
  chipTextActive: { color: colors.black },
  carousel: { flexGrow: 0 },
  thumb: { width: '100%', borderRadius: radius.md },
  cardInfo: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10 },
  cardTitle: { color: colors.white, fontSize: 15, fontWeight: '500' },
  cardMeta: { color: 'rgba(255,255,255,0.65)', fontSize: 12, marginTop: 3 },
  more: { padding: 2 },
  empty: { color: 'rgba(255,255,255,0.7)', fontSize: 14, padding: 20 },
});
