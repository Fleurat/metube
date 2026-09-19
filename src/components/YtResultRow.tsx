import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { memo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { DownloadOptionsSheet, formatBytes } from './DownloadOptionsSheet';
import { useDownloads } from '@/lib/downloads';
import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';
import type { YtSearchResult } from '@/lib/youtube';

/** One YouTube search result with a download button that reflects queue state. */
export const YtResultRow = memo(function YtResultRow({ result }: { result: YtSearchResult }) {
  const dl = useDownloads();
  const lib = useLibrary();
  const [choosing, setChoosing] = useState(false);
  const job = dl.jobFor(result.id);
  const saved = lib.byId.has(`yt:${result.id}`);
  const meta = [result.channel, result.viewsText, result.publishedText].filter(Boolean).join(' • ');

  let action: React.ReactNode;
  if (saved && (!job || job.status === 'done')) {
    action = (
      <View style={[styles.button, styles.buttonSaved]}>
        <MaterialIcons name="check" size={18} color={colors.bg} />
        <Text style={[styles.buttonText, { color: colors.bg }]}>Saved{job?.quality ? ` · ${job.quality}` : ''}</Text>
      </View>
    );
  } else if (job && (job.status === 'queued' || job.status === 'resolving' || job.status === 'downloading')) {
    const pct = job.status === 'downloading' ? Math.round(job.progress * 100) : null;
    action = (
      <Pressable onPress={() => dl.cancel(result.id)} style={[styles.button, styles.buttonBusy]}>
        {job.merging ? (
          <>
            <ActivityIndicator size="small" color={colors.text} />
            <Text style={styles.buttonText}>Merging…</Text>
          </>
        ) : pct === null ? (
          <ActivityIndicator size="small" color={colors.text} />
        ) : (
          <Text style={styles.buttonText}>
            {job.quality} · {pct}% of {formatBytes(job.totalBytes)}
          </Text>
        )}
        <MaterialIcons name="close" size={16} color={colors.textSecondary} />
      </Pressable>
    );
  } else if (job && job.status === 'error') {
    action = (
      <Pressable onPress={() => dl.retry(result.id)} style={[styles.button, styles.buttonError]}>
        <MaterialIcons name="refresh" size={18} color={colors.text} />
        <Text style={styles.buttonText}>Retry</Text>
      </Pressable>
    );
  } else {
    action = (
      <Pressable onPress={() => setChoosing(true)} disabled={result.isLive} style={[styles.button, result.isLive && styles.buttonDisabled]}>
        <MaterialIcons name="download" size={18} color={colors.text} />
        <Text style={styles.buttonText}>{result.isLive ? 'Live' : 'Download'}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.row}>
      <View style={styles.thumbWrap}>
        <Image source={{ uri: result.thumbnailUrl }} style={styles.thumb} contentFit="cover" transition={150} />
        {result.durationText ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{result.durationText}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={2}>
          {result.title}
        </Text>
        <Text style={styles.meta} numberOfLines={2}>
          {meta}
        </Text>
        {job?.status === 'error' && job.error ? (
          <Text style={styles.error} numberOfLines={6}>
            {job.error}
          </Text>
        ) : null}
        <View style={styles.actionRow}>{action}</View>
      </View>
      <DownloadOptionsSheet result={choosing ? result : null} onClose={() => setChoosing(false)} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 8, gap: 12 },
  thumbWrap: { width: 150, aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.surfaceHigh },
  thumb: { width: '100%', height: '100%' },
  badge: { position: 'absolute', right: 6, bottom: 6, backgroundColor: 'rgba(0,0,0,0.8)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  badgeText: { color: colors.white, fontSize: 12, fontWeight: '500' },
  textCol: { flex: 1 },
  title: { color: colors.text, fontSize: 14, fontWeight: '500', lineHeight: 19 },
  meta: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  error: { color: colors.red, fontSize: 12, marginTop: 3 },
  actionRow: { flexDirection: 'row', marginTop: 8 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 12, height: 32 },
  buttonSaved: { backgroundColor: colors.text },
  buttonBusy: { backgroundColor: colors.surfaceHigher },
  buttonError: { backgroundColor: colors.surfaceHigher },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: colors.text, fontSize: 13, fontWeight: '600' },
});
