import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ParentGate } from '@/components/ParentGate';
import { YtResultRow } from '@/components/YtResultRow';
import { useDownloads } from '@/lib/downloads';
import { useParent } from '@/lib/parent';
import { colors, radius } from '@/lib/theme';
import { useUserData } from '@/lib/userData';
import { searchYouTube, YouTubeUnavailableError, type YtSearchResult } from '@/lib/youtube';

export default function ParentSearchScreen() {
  return (
    <View style={styles.root}>
      <ParentGate>
        <YouTubeSearch />
      </ParentGate>
    </View>
  );
}

function YouTubeSearch() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const parent = useParent();
  const user = useUserData();
  const dl = useDownloads();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(q ?? '');
  const [results, setResults] = useState<YtSearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const inputRef = useRef<TextInput>(null);
  const requestId = useRef(0);

  useFocusEffect(
    useCallback(() => {
      parent.touch();
    }, [parent]),
  );

  const run = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      Keyboard.dismiss();
      const id = ++requestId.current;
      setLoading(true);
      setError(null);
      setDetails([]);
      try {
        const found = await searchYouTube(trimmed, user.data.settings.safeSearch);
        if (id !== requestId.current) return;
        setResults(found);
      } catch (e) {
        if (id !== requestId.current) return;
        setResults([]);
        if (e instanceof YouTubeUnavailableError) {
          setError(e.message);
          setDetails(e.reasons);
        } else {
          setError('Couldn’t reach YouTube. Check the internet connection and try again.');
          setDetails([e instanceof Error ? e.message : String(e)]);
        }
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [user.data.settings.safeSearch],
  );

  // Arriving from the kids' search box with a query pre-filled: search right away
  // (deferred a tick so the effect itself doesn't set state synchronously).
  useEffect(() => {
    if (!q) return;
    const t = setTimeout(() => run(q), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const activeCount = dl.jobs.filter((j) => j.status === 'queued' || j.status === 'resolving' || j.status === 'downloading').length;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/parents'))} style={styles.icon}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.inputWrap}>
          <MaterialIcons name="smart-display" size={20} color={colors.red} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => run(query)}
            placeholder="Search YouTube"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            autoFocus={!q}
            returnKeyType="search"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <Pressable hitSlop={8} onPress={() => setQuery('')}>
              <MaterialIcons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>
        <Pressable hitSlop={10} onPress={() => run(query)} style={styles.icon}>
          <MaterialIcons name="search" size={24} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.infoRow}>
        <MaterialIcons name={user.data.settings.safeSearch ? 'shield' : 'shield-outlined' as never} size={14} color={colors.textSecondary} />
        <Text style={styles.infoText}>{user.data.settings.safeSearch ? 'Restricted Mode on' : 'Restricted Mode off'}</Text>
        <View style={{ flex: 1 }} />
        {activeCount > 0 && (
          <Pressable onPress={() => router.push('/parents')} style={styles.activePill}>
            <ActivityIndicator size="small" color={colors.text} />
            <Text style={styles.activeText}>
              {activeCount} downloading
            </Text>
          </Pressable>
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} size="large" />
          <Text style={styles.hint}>Searching YouTube…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <MaterialIcons name="cloud-off" size={44} color={colors.textSecondary} />
          <Text style={styles.errorTitle}>{error}</Text>
          {details.length > 0 && (
            <Text style={styles.details} numberOfLines={6}>
              {details.join('\n')}
            </Text>
          )}
          <Pressable style={styles.retry} onPress={() => run(query)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : results === null ? (
        <View style={styles.center}>
          <MaterialIcons name="download-for-offline" size={48} color={colors.textSecondary} />
          <Text style={styles.hint}>Search for a video, then tap Download. It’s saved on this phone and shows up in the kids’ feed.</Text>
        </View>
      ) : (
        <FlatList
          data={results}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => <YtResultRow result={item} />}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.hint}>No results for “{query.trim()}”.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 56, gap: 4 },
  icon: { padding: 6 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, height: 40, paddingHorizontal: 12, gap: 8 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 0 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6 },
  infoText: { color: colors.textSecondary, fontSize: 12 },
  activePill: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  activeText: { color: colors.text, fontSize: 12, fontWeight: '500' },
  list: { paddingVertical: 4, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  hint: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  errorTitle: { color: colors.text, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  details: { color: colors.textTertiary, fontSize: 11, textAlign: 'center', fontFamily: 'Courier' },
  retry: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 9, marginTop: 6 },
  retryText: { color: colors.bg, fontWeight: '600' },
});
