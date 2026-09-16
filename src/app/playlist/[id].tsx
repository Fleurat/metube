import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet, type SheetAction } from '@/components/BottomSheet';
import { Header } from '@/components/Header';
import { NameDialog } from '@/components/NameDialog';
import { VideoRow } from '@/components/VideoRow';
import { formatTotalDuration, shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useLayout } from '@/lib/useLayout';
import { useSafeBack, useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

/**
 * One playlist: Play all / Shuffle, the ordered list, and per-video actions
 * (move up/down, remove). `watch-later` and `liked` are the built-in lists.
 */
export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const user = useUserData();
  const router = useRouter();
  const goBack = useSafeBack();
  const insets = useSafeAreaInsets();
  const { contentMax } = useLayout();
  const { openVideo, actionsFor } = useVideoActions();
  const [menuFor, setMenuFor] = useState<LocalVideo | null>(null);
  const [headerMenu, setHeaderMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);

  const builtIn = id === 'watch-later' || id === 'liked';
  const playlist = builtIn ? undefined : user.data.playlists.find((p) => p.id === id);
  const name = id === 'watch-later' ? 'Watch later' : id === 'liked' ? 'Liked videos' : playlist?.name ?? 'Playlist';
  const videos = useMemo(() => {
    const ids = id === 'watch-later' ? user.data.watchLater : id === 'liked' ? user.data.liked : playlist?.videoIds ?? [];
    return ids.map((v) => lib.byId.get(v)).filter((v): v is LocalVideo => !!v);
  }, [id, user.data.watchLater, user.data.liked, playlist?.videoIds, lib.byId]);
  const total = videos.reduce((s, v) => s + v.duration, 0);

  if (!builtIn && !playlist) {
    return (
      <View style={styles.root}>
        <Header title="Playlist" showBack />
        <View style={styles.empty}>
          <Text style={styles.emptyText}>This playlist no longer exists.</Text>
        </View>
      </View>
    );
  }

  const remove = (video: LocalVideo) => {
    if (id === 'watch-later') user.toggleWatchLater(video.id);
    else if (id === 'liked') user.toggleLike(video.id);
    else if (playlist) user.togglePlaylistVideo(playlist.id, video.id);
  };

  const rowActions = (video: LocalVideo): SheetAction[] => {
    const index = videos.findIndex((v) => v.id === video.id);
    const custom = !!playlist;
    return [
      ...(custom && index > 0 ? [{ key: 'up', label: 'Move up', icon: 'arrow-upward' as const, onPress: () => user.movePlaylistVideo(playlist!.id, video.id, -1) }] : []),
      ...(custom && index < videos.length - 1 ? [{ key: 'down', label: 'Move down', icon: 'arrow-downward' as const, onPress: () => user.movePlaylistVideo(playlist!.id, video.id, 1) }] : []),
      { key: 'remove', label: `Remove from ${name}`, icon: 'playlist-remove', onPress: () => remove(video) },
      ...actionsFor(video, videos).filter((a) => a.key !== 'later' && a.key !== 'like'),
    ];
  };

  const confirmDelete = () =>
    playlist &&
    Alert.alert('Delete playlist?', `"${playlist.name}" will be deleted. The videos stay on the phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          user.deletePlaylist(playlist.id);
          goBack();
        },
      },
    ]);

  return (
    <View style={styles.root}>
      <Header
        title={name}
        showBack
        right={
          playlist ? (
            <Pressable hitSlop={8} onPress={() => setHeaderMenu(true)} style={styles.headerIcon}>
              <MaterialIcons name="more-vert" size={24} color={colors.text} />
            </Pressable>
          ) : (
            <View />
          )
        }
      />
      <FlatList
        data={videos}
        keyExtractor={(v) => v.id}
        ListHeaderComponent={
          <View style={styles.hero}>
            <Text style={styles.meta}>
              {videos.length} {videos.length === 1 ? 'video' : 'videos'}
              {total ? ` • ${formatTotalDuration(total)}` : ''}
            </Text>
            <View style={styles.buttons}>
              <Pressable style={[styles.primary, !videos.length && styles.disabled]} disabled={!videos.length} onPress={() => videos[0] && openVideo(videos[0], videos)}>
                <MaterialIcons name="play-arrow" size={20} color={colors.bg} />
                <Text style={styles.primaryText}>Play all</Text>
              </Pressable>
              <Pressable
                style={[styles.secondary, !videos.length && styles.disabled]}
                disabled={!videos.length}
                onPress={() => {
                  const order = shuffle(videos);
                  if (order[0]) openVideo(order[0], order);
                }}>
                <MaterialIcons name="shuffle" size={20} color={colors.text} />
                <Text style={styles.secondaryText}>Shuffle</Text>
              </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialIcons name="playlist-add" size={44} color={colors.textSecondary} />
            <Text style={styles.emptyText}>
              {id === 'liked' ? 'Videos you like will appear here.' : 'Empty playlist. Use “Save” on any video (or its ⋮ menu) to add it here.'}
            </Text>
            <Pressable style={styles.secondary} onPress={() => router.push('/')}>
              <Text style={styles.secondaryText}>Browse videos</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item, index }) => (
          <View style={styles.rowWrap}>
            <Text style={styles.index}>{index + 1}</Text>
            <View style={{ flex: 1 }}>
              <VideoRow video={item} list={videos} onMenu={() => setMenuFor(item)} />
            </View>
          </View>
        )}
        initialNumToRender={8}
        windowSize={7}
        contentContainerStyle={[styles.list, { maxWidth: contentMax, alignSelf: 'center', width: '100%', paddingBottom: insets.bottom + 24 }]}
      />

      <BottomSheet visible={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.title} actions={menuFor ? rowActions(menuFor) : []} />

      <BottomSheet
        visible={headerMenu}
        onClose={() => setHeaderMenu(false)}
        title={playlist?.name}
        actions={[
          {
            key: 'rename',
            label: 'Rename',
            icon: 'edit',
            onPress: () => {
              setDialogKey((k) => k + 1);
              setRenaming(true);
            },
          },
          { key: 'delete', label: 'Delete playlist', icon: 'delete-outline', onPress: confirmDelete },
        ]}
      />

      <NameDialog
        key={dialogKey}
        visible={renaming}
        title="Rename playlist"
        initial={playlist?.name ?? ''}
        onCancel={() => setRenaming(false)}
        onSubmit={(newName) => {
          if (playlist) user.renamePlaylist(playlist.id, newName);
          setRenaming(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headerIcon: { padding: 6 },
  list: { paddingBottom: 24 },
  hero: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12, gap: 12 },
  meta: { color: colors.textSecondary, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: 10 },
  primary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.text, borderRadius: radius.pill, height: 38 },
  primaryText: { color: colors.bg, fontWeight: '600', fontSize: 14 },
  secondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, height: 38, paddingHorizontal: 16 },
  secondaryText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  disabled: { opacity: 0.4 },
  rowWrap: { flexDirection: 'row', alignItems: 'center' },
  index: { color: colors.textSecondary, fontSize: 12, width: 22, textAlign: 'center', marginLeft: 6 },
  empty: { alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  emptyText: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
});
