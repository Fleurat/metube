import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { VideoRow } from '@/components/VideoRow';
import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';
import { useSafeBack } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

export default function SearchScreen() {
  const goBack = useSafeBack();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const lib = useLibrary();
  const user = useUserData();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/);
    return lib.videos.filter((v) => {
      const hay = `${v.title} ${v.filename} ${v.albumName}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [query, lib.videos]);

  const recent = useMemo(
    () => user.historyList.map((h) => lib.byId.get(h.id)).filter((v) => !!v).slice(0, 8),
    [user.historyList, lib.byId],
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={goBack} style={styles.icon}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.inputWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search your videos"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            autoFocus
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable hitSlop={8} onPress={() => setQuery('')}>
              <MaterialIcons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
      </View>

      {query.trim() ? (
        <FlatList
          data={results}
          keyExtractor={(v) => v.id}
          renderItem={({ item }) => <VideoRow video={item} list={results} />}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <Pressable
              style={styles.ytChip}
              onPress={() => router.push({ pathname: '/parents/search', params: { q: query.trim() } })}>
              <MaterialIcons name="lock-outline" size={16} color={colors.text} />
              <Text style={styles.ytChipText}>Search YouTube for “{query.trim()}” (parents)</Text>
              <MaterialIcons name="chevron-right" size={18} color={colors.textSecondary} />
            </Pressable>
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No results for “{query.trim()}”</Text>
            </View>
          }
          contentContainerStyle={styles.list}
        />
      ) : (
        <FlatList
          data={recent}
          keyExtractor={(v) => v.id}
          ListHeaderComponent={recent.length ? <Text style={styles.sectionTitle}>Recently watched</Text> : null}
          renderItem={({ item }) => <VideoRow video={item} list={recent} />}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 56, gap: 6 },
  icon: { padding: 6 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, height: 40, paddingHorizontal: 14, gap: 8 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 0 },
  list: { paddingVertical: 6, paddingBottom: 24 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '600', paddingHorizontal: 12, paddingVertical: 8 },
  ytChip: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, height: 40, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh },
  ytChipText: { color: colors.text, fontSize: 13, fontWeight: '500', flex: 1 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: colors.textSecondary },
});
