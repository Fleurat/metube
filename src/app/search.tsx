import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ParentGate } from '@/components/ParentGate';
import { VideoRow } from '@/components/VideoRow';
import { YtResultRow } from '@/components/YtResultRow';
import { useDownloads } from '@/lib/downloads';
import { useLibrary } from '@/lib/library';
import { useLayout } from '@/lib/useLayout';
import { useParent } from '@/lib/parent';
import { colors, radius } from '@/lib/theme';
import { useSafeBack } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';
import { searchYouTube, YouTubeUnavailableError, type YtSearchResult } from '@/lib/youtube';

type Mode = 'youtube' | 'local';

/**
 * One search box, two sources: YouTube (search + download — behind the PIN
 * when parental control is on) and the videos already in the MeTube folder.
 */
export default function SearchScreen() {
  const goBack = useSafeBack();
  const insets = useSafeAreaInsets();
  const parent = useParent();
  const { contentMax } = useLayout();
  const { mode: initialMode } = useLocalSearchParams<{ mode?: Mode }>();
  const [mode, setMode] = useState<Mode>(initialMode === 'local' ? 'local' : 'youtube');
  const [query, setQuery] = useState('');
  const inputRef = useRef<TextInput>(null);
  const submitRef = useRef<() => void>(() => {});

  const locked = mode === 'youtube' && !!parent.hasPin && !parent.unlocked;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
     <View style={[styles.column, { maxWidth: contentMax }]}>
      <View style={styles.bar}>
        <Pressable hitSlop={10} onPress={goBack} style={styles.icon}>
          <MaterialIcons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.inputWrap}>
          {mode === 'youtube' ? (
            <MaterialIcons name={locked ? 'lock-outline' : 'smart-display'} size={20} color={locked ? colors.textSecondary : colors.red} />
          ) : (
            <MaterialIcons name="folder" size={20} color={colors.textSecondary} />
          )}
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => submitRef.current()}
            placeholder={mode === 'youtube' ? 'Search YouTube' : 'Search downloaded videos'}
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
        {mode === 'youtube' && (
          <Pressable hitSlop={10} onPress={() => submitRef.current()} style={styles.icon}>
            <MaterialIcons name="search" size={24} color={colors.text} />
          </Pressable>
        )}
      </View>

      <View style={styles.modes}>
        <ModeChip active={mode === 'youtube'} icon="smart-display" label="YouTube" lock={!!parent.hasPin} onPress={() => setMode('youtube')} />
        <ModeChip active={mode === 'local'} icon="folder" label="Downloaded" onPress={() => setMode('local')} />
      </View>

      {mode === 'youtube' ? (
        <ParentGate>
          <YouTubeResults query={query} submitRef={submitRef} />
        </ParentGate>
      ) : (
        <LocalResults query={query} />
      )}
     </View>
    </View>
  );
}

function ModeChip({ active, icon, label, lock, onPress }: { active: boolean; icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; lock?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <MaterialIcons name={icon} size={16} color={active ? colors.bg : colors.text} />
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
      {lock ? <MaterialIcons name="lock" size={12} color={active ? colors.bg : colors.textSecondary} /> : null}
    </Pressable>
  );
}

function YouTubeResults({ query, submitRef }: { query: string; submitRef: React.MutableRefObject<() => void> }) {
  const router = useRouter();
  const parent = useParent();
  const user = useUserData();
  const dl = useDownloads();
  const [results, setResults] = useState<YtSearchResult[] | null>(null);
  const [searched, setSearched] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const requestId = useRef(0);

  useFocusEffect(
    useCallback(() => {
      if (parent.hasPin) parent.touch();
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
      setSearched(trimmed);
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

  // The search box lives in the parent; hand it the latest runner.
  useEffect(() => {
    submitRef.current = () => run(query);
    return () => {
      submitRef.current = () => {};
    };
  }, [submitRef, run, query]);

  const activeCount = dl.jobs.filter((j) => j.status === 'queued' || j.status === 'resolving' || j.status === 'downloading').length;

  return (
    <View style={styles.results}>
      <View style={styles.infoRow}>
        <MaterialIcons name="shield" size={14} color={user.data.settings.safeSearch ? colors.like : colors.textTertiary} />
        <Text style={styles.infoText}>{user.data.settings.safeSearch ? 'Safe search on' : 'Safe search off'}</Text>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => router.push('/downloads')} style={styles.activePill}>
          {activeCount > 0 ? <ActivityIndicator size="small" color={colors.text} /> : <MaterialIcons name="download-done" size={16} color={colors.text} />}
          <Text style={styles.activeText}>{activeCount > 0 ? `${activeCount} downloading` : 'Downloads'}</Text>
        </Pressable>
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
          <Pressable style={styles.retry} onPress={() => run(searched || query)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : results === null ? (
        <View style={styles.center}>
          <MaterialIcons name="download-for-offline" size={48} color={colors.textSecondary} />
          <Text style={styles.hint}>Type what you’re looking for and press search. Tap Download on a result to save it into the MeTube folder.</Text>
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
              <Text style={styles.hint}>No results for “{searched}”.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

function LocalResults({ query }: { query: string }) {
  const lib = useLibrary();
  const user = useUserData();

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

  if (query.trim()) {
    return (
      <FlatList
        data={results}
        keyExtractor={(v) => v.id}
        renderItem={({ item }) => <VideoRow video={item} list={results} />}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.hint}>No downloaded video matches “{query.trim()}”.</Text>
          </View>
        }
        contentContainerStyle={styles.list}
      />
    );
  }
  return (
    <FlatList
      data={recent}
      keyExtractor={(v) => v.id}
      ListHeaderComponent={recent.length ? <Text style={styles.sectionTitle}>Recently watched</Text> : null}
      renderItem={({ item }) => <VideoRow video={item} list={recent} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  column: { flex: 1, width: '100%', alignSelf: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, height: 56, gap: 4 },
  icon: { padding: 6 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, height: 40, paddingHorizontal: 12, gap: 8 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: 0 },
  modes: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingBottom: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.chip, borderRadius: radius.pill, paddingHorizontal: 12, height: 32 },
  chipActive: { backgroundColor: colors.chipActive },
  chipText: { color: colors.text, fontSize: 13, fontWeight: '500' },
  chipTextActive: { color: colors.chipActiveText },
  results: { flex: 1 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6 },
  infoText: { color: colors.textSecondary, fontSize: 12 },
  activePill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  activeText: { color: colors.text, fontSize: 12, fontWeight: '500' },
  list: { paddingVertical: 4, paddingBottom: 32 },
  sectionTitle: { color: colors.text, fontSize: 15, fontWeight: '600', paddingHorizontal: 12, paddingVertical: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  hint: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  errorTitle: { color: colors.text, fontSize: 15, textAlign: 'center', lineHeight: 21 },
  details: { color: colors.textTertiary, fontSize: 11, textAlign: 'center', fontFamily: 'Courier' },
  retry: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 9, marginTop: 6 },
  retryText: { color: colors.bg, fontWeight: '600' },
});
