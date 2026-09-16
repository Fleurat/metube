import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useDownloads } from '@/lib/downloads';
import { colors } from '@/lib/theme';
import type { DownloadJob } from '@/lib/types';

function formatBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)} KB`;
  return `${n} B`;
}

/** Progress row for an in-flight, failed or cancelled download. */
export function DownloadJobRow({ job }: { job: DownloadJob }) {
  const dl = useDownloads();
  const active = job.status === 'queued' || job.status === 'resolving' || job.status === 'downloading';

  let statusText = '';
  switch (job.status) {
    case 'queued':
      statusText = `${job.quality} • ${formatBytes(job.totalBytes)} • waiting…`;
      break;
    case 'resolving':
      statusText = 'Asking YouTube for the file…';
      break;
    case 'downloading':
      statusText = job.merging
        ? 'Merging video and audio…'
        : job.totalBytes
          ? `${job.quality} • ${formatBytes(job.bytesWritten)} of ${formatBytes(job.totalBytes)} • ${Math.round(job.progress * 100)}%`
          : `${job.quality} • ${formatBytes(job.bytesWritten)}`;
      break;
    case 'done':
      statusText = `Saved • ${job.quality} • ${formatBytes(job.totalBytes)}`;
      break;
    case 'error':
      statusText = job.error ?? 'Failed';
      break;
    case 'cancelled':
      statusText = 'Cancelled';
      break;
  }

  return (
    <View style={styles.row}>
      <Image source={{ uri: job.thumbnailUrl }} style={styles.thumb} contentFit="cover" />
      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={1}>
          {job.title}
        </Text>
        <Text style={[styles.status, job.status === 'error' && styles.statusError]} numberOfLines={job.status === 'error' ? 6 : 2}>
          {statusText}
        </Text>
        {active && (
          <View style={styles.track}>
            {job.status === 'downloading' && !job.merging ? (
              <View style={[styles.fill, { width: `${Math.round(job.progress * 100)}%` }]} />
            ) : (
              <View style={[styles.fill, styles.fillIndeterminate]} />
            )}
          </View>
        )}
      </View>
      {active ? (
        <Pressable hitSlop={10} onPress={() => dl.cancel(job.youtubeId)} style={styles.iconButton}>
          {job.status === 'resolving' || job.status === 'queued' ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <MaterialIcons name="close" size={22} color={colors.text} />
          )}
        </Pressable>
      ) : job.status === 'error' || job.status === 'cancelled' ? (
        <View style={styles.actions}>
          <Pressable hitSlop={10} onPress={() => dl.retry(job.youtubeId)} style={styles.iconButton}>
            <MaterialIcons name="refresh" size={22} color={colors.text} />
          </Pressable>
          <Pressable hitSlop={10} onPress={() => dl.dismissJob(job.youtubeId)} style={styles.iconButton}>
            <MaterialIcons name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : (
        <Pressable hitSlop={10} onPress={() => dl.dismissJob(job.youtubeId)} style={styles.iconButton}>
          <MaterialIcons name="check" size={22} color={colors.like} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, gap: 12 },
  thumb: { width: 88, aspectRatio: 16 / 9, borderRadius: 6, backgroundColor: colors.surfaceHigh },
  textCol: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 14, fontWeight: '500' },
  status: { color: colors.textSecondary, fontSize: 12 },
  statusError: { color: colors.red },
  track: { height: 3, backgroundColor: colors.progressTrack, borderRadius: 2, marginTop: 4, overflow: 'hidden' },
  fill: { height: 3, backgroundColor: colors.red },
  fillIndeterminate: { width: '30%', opacity: 0.6 },
  iconButton: { padding: 6 },
  actions: { flexDirection: 'row' },
});
