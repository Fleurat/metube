import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDownloads } from '@/lib/downloads';
import { canMux } from '@/lib/mux';
import { colors, radius } from '@/lib/theme';
import { useUserData } from '@/lib/userData';
import { resolveOptions, YouTubeUnavailableError, type DownloadOption, type DownloadOptions, type YtSearchResult } from '@/lib/youtube';

export function formatBytes(n: number): string {
  if (!n) return '—';
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6)} MB`;
  return `${Math.round(n / 1e3)} KB`;
}

type Props = {
  /** The result whose qualities to show; null hides the sheet */
  result: YtSearchResult | null;
  onClose: () => void;
};

/**
 * Tapping Download opens this: it asks YouTube what's available, then lists
 * each resolution with its size and an audio-only choice.
 */
export function DownloadOptionsSheet({ result, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const user = useUserData();
  const dl = useDownloads();
  type Outcome = { key: string; options?: DownloadOptions; error?: string; details?: string[] };
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [attempt, setAttempt] = useState(0);

  const videoId = result?.id ?? null;
  const safeSearch = user.data.settings.safeSearch;
  // Each (video, attempt) pair is one request; a stale outcome from another request reads as "loading".
  const requestKey = `${videoId}:${attempt}`;

  useEffect(() => {
    if (!videoId) return;
    let alive = true;
    resolveOptions(videoId, safeSearch, canMux)
      .then((o) => {
        if (alive) setOutcome({ key: requestKey, options: o });
      })
      .catch((e) => {
        if (!alive) return;
        if (e instanceof YouTubeUnavailableError) setOutcome({ key: requestKey, error: e.message, details: e.reasons });
        else setOutcome({ key: requestKey, error: 'Couldn’t reach YouTube. Check the internet connection and try again.', details: [e instanceof Error ? e.message : String(e)] });
      });
    return () => {
      alive = false;
    };
  }, [videoId, safeSearch, requestKey]);

  const current = outcome?.key === requestKey ? outcome : null;
  const options = current?.options ?? null;
  const error = current?.error ?? null;
  const details = current?.details ?? [];

  const pick = (o: DownloadOption) => {
    if (options) dl.enqueue(options, o);
    onClose();
  };

  return (
    <Modal visible={!!result} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.handle} />
        <Text style={styles.title} numberOfLines={2}>
          {result?.title}
        </Text>
        <Text style={styles.subtitle}>Choose what to download</Text>

        {!options && !error && (
          <View style={styles.center}>
            <ActivityIndicator color={colors.text} />
            <Text style={styles.hint}>Checking available qualities…</Text>
          </View>
        )}

        {error && (
          <View style={styles.center}>
            <MaterialIcons name="cloud-off" size={36} color={colors.textSecondary} />
            <Text style={styles.errorText}>{error}</Text>
            {details.length > 0 && (
              <Text style={styles.details} numberOfLines={5}>
                {details.join('\n')}
              </Text>
            )}
            <Pressable style={styles.retry} onPress={() => setAttempt((a) => a + 1)}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        )}

        {options && (
          <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 8 }}>
            {options.options.map((o) => (
              <OptionRow key={`${o.kind}-${o.label}`} option={o} onPress={() => pick(o)} />
            ))}
            {options.options.some((o) => o.kind === 'dash') && <Text style={styles.footnote}>Resolutions above 360p are merged on this phone after downloading (no quality loss).</Text>}
            {!canMux && <Text style={styles.footnote}>HD resolutions need the latest MeTube build (they aren’t available in Expo Go).</Text>}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

function OptionRow({ option, onPress }: { option: DownloadOption; onPress: () => void }) {
  const audio = option.kind === 'audio';
  const height = option.kind === 'audio' ? 0 : option.height;
  const icon: React.ComponentProps<typeof MaterialIcons>['name'] = audio ? 'music-note' : height >= 720 ? 'hd' : 'sd';
  const hint = audio ? 'M4A · sound only' : height >= 1080 ? 'Full HD' : height >= 720 ? 'HD' : height >= 480 ? 'Standard' : 'Small file, fast';
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <View style={styles.iconWrap}>
        <MaterialIcons name={icon} size={24} color={colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{option.label}</Text>
        <Text style={styles.rowHint}>{hint}</Text>
      </View>
      <Text style={styles.size}>
        {option.kind === 'progressive' && option.approx ? '~' : ''}
        {formatBytes(option.bytes)}
      </Text>
      <MaterialIcons name="download" size={22} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingTop: 8, maxHeight: '80%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.textTertiary, marginBottom: 8 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600', paddingHorizontal: 20 },
  subtitle: { color: colors.textSecondary, fontSize: 12, paddingHorizontal: 20, paddingTop: 2, paddingBottom: 8 },
  center: { alignItems: 'center', padding: 24, gap: 10 },
  hint: { color: colors.textSecondary, fontSize: 13 },
  errorText: { color: colors.text, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  details: { color: colors.textTertiary, fontSize: 11, textAlign: 'center', fontFamily: 'Courier' },
  retry: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 9, marginTop: 4 },
  retryText: { color: colors.bg, fontWeight: '600' },
  list: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 12 },
  rowPressed: { backgroundColor: colors.surfaceHigh },
  iconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontSize: 16, fontWeight: '600' },
  rowHint: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  size: { color: colors.text, fontSize: 14, fontWeight: '500', minWidth: 64, textAlign: 'right' },
  footnote: { color: colors.textTertiary, fontSize: 11, paddingHorizontal: 20, paddingTop: 8, lineHeight: 15 },
});
