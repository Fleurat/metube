import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Chips, type Chip } from '@/components/Chips';
import { Header } from '@/components/Header';
import { PermissionGate } from '@/components/PermissionGate';
import { VideoCard } from '@/components/VideoCard';
import { shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useLayout } from '@/lib/useLayout';
import { useUserData } from '@/lib/userData';

const BASE_CHIPS: Chip[] = [
  { key: 'all', label: 'All' },
  { key: 'recent', label: 'Recently added' },
  { key: 'watched', label: 'Most watched' },
  { key: 'unwatched', label: 'Unwatched' },
  { key: 'shuffle', label: 'Shuffle' },
  { key: 'short', label: 'Under 1 min' },
  { key: 'long', label: 'Over 10 min' },
  { key: 'portrait', label: 'Portrait' },
];

export default function HomeScreen() {
  return (
    <View style={styles.root}>
      <Header showLogo />
      <PermissionGate>
        <Feed />
      </PermissionGate>
    </View>
  );
}

function Feed() {
  const lib = useLibrary();
  const user = useUserData();
  const { columns } = useLayout();
  const [chip, setChip] = useState('all');
  const [shuffleSeed, setShuffleSeed] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  const chips = useMemo<Chip[]>(
    () => [...BASE_CHIPS, ...lib.albums.filter((a) => lib.albums.length > 1).map((a) => ({ key: `album:${a.id}`, label: a.title }))],
    [lib.albums],
  );

  const videos = useMemo<LocalVideo[]>(() => {
    const all = lib.videos;
    switch (chip) {
      case 'recent':
        return [...all].sort((a, b) => b.modificationTime - a.modificationTime).slice(0, 50);
      case 'watched':
        return [...all]
          .filter((v) => (user.historyFor(v.id)?.plays ?? 0) > 0)
          .sort((a, b) => (user.historyFor(b.id)?.plays ?? 0) - (user.historyFor(a.id)?.plays ?? 0));
      case 'unwatched':
        return all.filter((v) => !user.historyFor(v.id));
      case 'shuffle':
        return shuffle(all, shuffleSeed);
      case 'short':
        return all.filter((v) => v.duration <= 60);
      case 'long':
        return all.filter((v) => v.duration >= 600);
      case 'portrait':
        return all.filter((v) => v.height > v.width);
      default:
        if (chip.startsWith('album:')) {
          const id = chip.slice('album:'.length);
          return lib.albums.find((a) => a.id === id)?.videos ?? [];
        }
        return all;
    }
  }, [chip, lib.videos, lib.albums, user, shuffleSeed]);

  const onSelectChip = useCallback((key: string) => {
    if (key === 'shuffle') setShuffleSeed((s) => s + 1);
    setChip(key);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await lib.refresh();
    setRefreshing(false);
  }, [lib]);

  return (
    <FlatList
      key={columns}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
      data={videos}
      keyExtractor={(v) => v.id}
      renderItem={({ item }) => <VideoCard video={item} list={videos} grid={columns > 1} />}
      ListHeaderComponent={<Chips chips={chips} selected={chip} onSelect={onSelectChip} />}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Nothing matches this filter yet.</Text>
        </View>
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.text} />}
      initialNumToRender={4}
      maxToRenderPerBatch={4}
      windowSize={7}
      removeClippedSubviews
      contentContainerStyle={[styles.list, columns > 1 && styles.listGrid]}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingBottom: 24 },
  listGrid: { paddingHorizontal: 8 },
  gridRow: { gap: 16, paddingHorizontal: 8 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: colors.textSecondary },
});
