import { MaterialIcons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Header } from '@/components/Header';
import { VideoRow } from '@/components/VideoRow';
import { formatTotalDuration, shuffle } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { useLayout } from '@/lib/useLayout';
import { colors, radius } from '@/lib/theme';
import { useVideoActions } from '@/lib/useVideoActions';

export default function ChannelScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lib = useLibrary();
  const { openVideo } = useVideoActions();
  const { contentMax } = useLayout();
  const album = lib.albums.find((a) => a.id === id);

  if (!album) {
    return (
      <View style={styles.root}>
        <Header title="Channel" showBack />
        <View style={styles.empty}>
          <Text style={styles.emptyText}>This channel has no videos on the phone any more.</Text>
        </View>
      </View>
    );
  }

  const total = album.videos.reduce((s, v) => s + v.duration, 0);

  return (
    <View style={styles.root}>
      <Header title={album.title} showBack />
      <FlatList
        data={album.videos}
        keyExtractor={(v) => v.id}
        ListHeaderComponent={
          <View style={styles.hero}>
            <Text style={styles.meta}>
              {album.assetCount} videos • {formatTotalDuration(total)}
            </Text>
            <View style={styles.buttons}>
              <Pressable style={styles.primary} onPress={() => album.videos[0] && openVideo(album.videos[0], album.videos)}>
                <MaterialIcons name="play-arrow" size={20} color={colors.bg} />
                <Text style={styles.primaryText}>Play all</Text>
              </Pressable>
              <Pressable
                style={styles.secondary}
                onPress={() => {
                  const order = shuffle(album.videos);
                  if (order[0]) openVideo(order[0], order);
                }}>
                <MaterialIcons name="shuffle" size={20} color={colors.text} />
                <Text style={styles.secondaryText}>Shuffle</Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={({ item }) => <VideoRow video={item} list={album.videos} />}
        initialNumToRender={8}
        windowSize={7}
        contentContainerStyle={[styles.list, { maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { paddingBottom: 24 },
  hero: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12, gap: 12 },
  meta: { color: colors.textSecondary, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: 10 },
  primary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.text, borderRadius: radius.pill, height: 38 },
  primaryText: { color: colors.bg, fontWeight: '600', fontSize: 14 },
  secondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, height: 38 },
  secondaryText: { color: colors.text, fontWeight: '600', fontSize: 14 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyText: { color: colors.textSecondary },
});
