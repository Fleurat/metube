import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Header } from '@/components/Header';
import { PermissionGate } from '@/components/PermissionGate';
import { Thumbnail } from '@/components/Thumbnail';
import { formatTotalDuration } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';
import type { LocalAlbum } from '@/lib/types';

/** Albums stand in for "channels": each folder/album on the phone is one row. */
export default function AlbumsScreen() {
  return (
    <View style={styles.root}>
      <Header title="Albums" />
      <PermissionGate>
        <AlbumList />
      </PermissionGate>
    </View>
  );
}

function AlbumList() {
  const lib = useLibrary();
  const router = useRouter();
  return (
    <FlatList
      data={lib.albums}
      keyExtractor={(a) => a.id}
      renderItem={({ item }) => <AlbumRow album={item} onPress={() => router.push({ pathname: '/album/[id]', params: { id: item.id } })} />}
      contentContainerStyle={styles.list}
    />
  );
}

function AlbumRow({ album, onPress }: { album: LocalAlbum; onPress: () => void }) {
  const cover = album.videos[0];
  const total = album.videos.reduce((s, v) => s + v.duration, 0);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.coverStack}>
        <View style={styles.coverBack} />
        {cover ? <Thumbnail video={cover} style={styles.cover} showDuration={false} /> : <View style={styles.cover} />}
        <View style={styles.countBadge}>
          <MaterialIcons name="playlist-play" size={14} color={colors.white} />
          <Text style={styles.countText}>{album.assetCount}</Text>
        </View>
      </View>
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={2}>
          {album.title}
        </Text>
        <Text style={styles.meta}>
          {album.assetCount} {album.assetCount === 1 ? 'video' : 'videos'} • {formatTotalDuration(total)}
        </Text>
      </View>
      <MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingVertical: 8, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 8 },
  pressed: { opacity: 0.8 },
  coverStack: { width: 150, paddingTop: 4 },
  coverBack: { position: 'absolute', top: 0, left: 8, right: 8, height: 12, backgroundColor: colors.surfaceHigher, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  cover: { width: 150, borderRadius: radius.sm + 2 },
  countBadge: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  countText: { color: colors.white, fontSize: 12, fontWeight: '500' },
  textCol: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '500' },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
});
