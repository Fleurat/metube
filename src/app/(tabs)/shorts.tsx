import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type ViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { PermissionGate } from '@/components/PermissionGate';
import { ShortItem } from '@/components/ShortItem';
import { shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { colors } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

/**
 * Shorts: a full-screen vertical pager over the library in random order.
 * Swipe up for the next random video, down for the previous one.
 */
export default function ShortsScreen() {
  return (
    <View style={styles.root}>
      <PermissionGate>
        <ShortsFeed />
      </PermissionGate>
    </View>
  );
}

function ShortsFeed() {
  const lib = useLibrary();
  const user = useUserData();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { openVideo, actionsFor } = useVideoActions();

  const [seed, setSeed] = useState(() => Date.now());
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuFor, setMenuFor] = useState<LocalVideo | null>(null);
  const listRef = useRef<FlatList<LocalVideo>>(null);

  const muted = user.data.settings.shortsMuted;
  const videos = useMemo(() => shuffle(lib.videos.filter((v) => v.mediaType !== 'audio'), seed), [lib.videos, seed]);

  const reshuffle = useCallback(() => {
    setSeed(Date.now());
    setActiveIndex(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  // FlatList requires these to keep a stable identity for the life of the list.
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<LocalVideo>[] }) => {
    const first = viewableItems.find((t) => t.isViewable);
    if (first && typeof first.index === 'number') setActiveIndex(first.index);
  }, []);
  const viewabilityConfig = useMemo(() => ({ itemVisiblePercentThreshold: 60 }), []);

  const pageHeight = size.height;
  // Tablets: keep a phone-shaped column in the middle instead of a stretched 9:16 video.
  const pageWidth = Math.min(size.width, Math.max(360, Math.round(size.height * 0.62)));

  return (
    <View style={styles.root} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {pageHeight > 0 && (
        <FlatList
          ref={listRef}
          data={videos}
          keyExtractor={(v) => v.id}
          renderItem={({ item, index }) => (
            <ShortItem
              video={item}
              width={pageWidth}
              height={pageHeight}
              isActive={isFocused && index === activeIndex}
              muted={muted}
              bottomInset={0}
              onOpenInPlayer={() => openVideo(item, videos)}
              onOpenMenu={() => setMenuFor(item)}
            />
          )}
          pagingEnabled
          snapToInterval={pageHeight}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: pageHeight, offset: pageHeight * index, index })}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          removeClippedSubviews
          style={{ width: pageWidth, alignSelf: 'center' }}
        />
      )}

      {/* Floating header, like YouTube Shorts */}
      <View style={[styles.header, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Text style={styles.title}>Shorts</Text>
        <Text style={styles.counter}>
          {videos.length ? `${activeIndex + 1} / ${videos.length}` : ''}
        </Text>
        <View style={{ flex: 1 }} />
        <Pressable hitSlop={8} style={styles.headerButton} onPress={() => user.updateSettings({ shortsMuted: !muted })}>
          <MaterialIcons name={muted ? 'volume-off' : 'volume-up'} size={24} color={colors.white} />
        </Pressable>
        <Pressable hitSlop={8} style={styles.headerButton} onPress={reshuffle}>
          <MaterialIcons name="shuffle" size={24} color={colors.white} />
        </Pressable>
        <Pressable hitSlop={8} style={styles.headerButton} onPress={() => router.push('/search')}>
          <MaterialIcons name="search" size={24} color={colors.white} />
        </Pressable>
      </View>

      <BottomSheet visible={!!menuFor} onClose={() => setMenuFor(null)} actions={menuFor ? actionsFor(menuFor, videos) : []} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
  header: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  title: { color: colors.white, fontSize: 20, fontWeight: '700' },
  counter: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '500' },
  headerButton: { padding: 6 },
});
