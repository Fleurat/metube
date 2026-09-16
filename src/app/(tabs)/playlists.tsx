import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { Header } from '@/components/Header';
import { NameDialog } from '@/components/NameDialog';
import { PermissionGate } from '@/components/PermissionGate';
import { Thumbnail } from '@/components/Thumbnail';
import { formatTotalDuration } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';
import type { LocalVideo, Playlist } from '@/lib/types';
import { useLayout } from '@/lib/useLayout';
import { useUserData } from '@/lib/userData';

/**
 * Playlists tab: the built-in Watch later / Liked lists, then the user's own
 * playlists. Tapping opens /playlist/[id]; long-press for rename / delete.
 */
export default function PlaylistsScreen() {
  return (
    <View style={styles.root}>
      <Header title="Playlists" />
      <PermissionGate>
        <PlaylistList />
      </PermissionGate>
    </View>
  );
}

type Row = { id: string; name: string; videos: LocalVideo[]; builtIn?: boolean; icon?: React.ComponentProps<typeof MaterialIcons>['name']; playlist?: Playlist };

function PlaylistList() {
  const lib = useLibrary();
  const user = useUserData();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { contentMax } = useLayout();
  const [menuFor, setMenuFor] = useState<Playlist | null>(null);
  const [editing, setEditing] = useState<{ playlist?: Playlist } | null>(null);
  const [dialogKey, setDialogKey] = useState(0);
  const openDialog = useCallback((playlist?: Playlist) => {
    setEditing({ playlist });
    setDialogKey((k) => k + 1);
  }, []);

  const resolve = useCallback((ids: string[]) => ids.map((id) => lib.byId.get(id)).filter((v): v is LocalVideo => !!v), [lib.byId]);

  const rows = useMemo<Row[]>(
    () => [
      { id: 'watch-later', name: 'Watch later', videos: resolve(user.data.watchLater), builtIn: true, icon: 'watch-later' },
      { id: 'liked', name: 'Liked videos', videos: resolve(user.data.liked), builtIn: true, icon: 'thumb-up' },
      ...user.data.playlists.map((p) => ({ id: p.id, name: p.name, videos: resolve(p.videoIds), playlist: p, icon: 'playlist-play' as const })),
    ],
    [resolve, user.data.watchLater, user.data.liked, user.data.playlists],
  );

  const confirmDelete = (p: Playlist) =>
    Alert.alert('Delete playlist?', `"${p.name}" will be deleted. The videos stay on the phone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => user.deletePlaylist(p.id) },
    ]);

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => (
          <PlaylistRow row={item} onPress={() => router.push({ pathname: '/playlist/[id]', params: { id: item.id } })} onMenu={item.playlist ? () => setMenuFor(item.playlist!) : undefined} />
        )}
        ListHeaderComponent={
          <Pressable style={styles.newRow} onPress={() => openDialog()}>
            <View style={styles.newIcon}>
              <MaterialIcons name="add" size={26} color={colors.text} />
            </View>
            <Text style={styles.newText}>New playlist</Text>
          </Pressable>
        }
        contentContainerStyle={[styles.list, { maxWidth: contentMax, alignSelf: 'center', width: '100%', paddingBottom: insets.bottom + 24 }]}
      />

      <BottomSheet
        visible={!!menuFor}
        onClose={() => setMenuFor(null)}
        title={menuFor?.name}
        actions={
          menuFor
            ? [
                { key: 'rename', label: 'Rename', icon: 'edit', onPress: () => openDialog(menuFor) },
                { key: 'delete', label: 'Delete playlist', icon: 'delete-outline', onPress: () => confirmDelete(menuFor) },
              ]
            : []
        }
      />

      <NameDialog
        key={dialogKey}
        visible={!!editing}
        initial={editing?.playlist?.name ?? ''}
        title={editing?.playlist ? 'Rename playlist' : 'New playlist'}
        onCancel={() => setEditing(null)}
        onSubmit={(name) => {
          if (editing?.playlist) user.renamePlaylist(editing.playlist.id, name);
          else {
            const id = user.createPlaylist(name);
            router.push({ pathname: '/playlist/[id]', params: { id } });
          }
          setEditing(null);
        }}
      />
    </>
  );
}

function PlaylistRow({ row, onPress, onMenu }: { row: Row; onPress: () => void; onMenu?: () => void }) {
  const cover = row.videos[0];
  const total = row.videos.reduce((s, v) => s + v.duration, 0);
  return (
    <Pressable onPress={onPress} onLongPress={onMenu} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.coverStack}>
        <View style={styles.coverBack} />
        {cover ? (
          <Thumbnail video={cover} style={styles.cover} showDuration={false} />
        ) : (
          <View style={[styles.cover, styles.coverEmpty]}>
            <MaterialIcons name={row.icon ?? 'playlist-play'} size={30} color={colors.textSecondary} />
          </View>
        )}
        <View style={styles.countBadge}>
          <MaterialIcons name="playlist-play" size={14} color={colors.white} />
          <Text style={styles.countText}>{row.videos.length}</Text>
        </View>
      </View>
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={2}>
          {row.name}
        </Text>
        <Text style={styles.meta}>
          {row.builtIn ? 'Built-in' : 'Playlist'} • {row.videos.length} {row.videos.length === 1 ? 'video' : 'videos'}
          {total ? ` • ${formatTotalDuration(total)}` : ''}
        </Text>
      </View>
      {onMenu ? (
        <Pressable hitSlop={10} onPress={onMenu} style={styles.more}>
          <MaterialIcons name="more-vert" size={20} color={colors.text} />
        </Pressable>
      ) : (
        <MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingVertical: 8 },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 10 },
  newIcon: { width: 150, height: 84, borderRadius: radius.sm + 2, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  newText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, paddingVertical: 8 },
  pressed: { opacity: 0.8 },
  coverStack: { width: 150, paddingTop: 4 },
  coverBack: { position: 'absolute', top: 0, left: 8, right: 8, height: 12, backgroundColor: colors.surfaceHigher, borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  cover: { width: 150, borderRadius: radius.sm + 2 },
  coverEmpty: { aspectRatio: 16 / 9, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  countBadge: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  countText: { color: colors.white, fontSize: 12, fontWeight: '500' },
  textCol: { flex: 1 },
  title: { color: colors.text, fontSize: 15, fontWeight: '500' },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
  more: { padding: 4 },
});
