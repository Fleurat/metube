import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { DownloadJobRow } from '@/components/DownloadJobRow';
import { Header } from '@/components/Header';
import { ParentGate } from '@/components/ParentGate';
import { Thumbnail } from '@/components/Thumbnail';
import { useDownloads } from '@/lib/downloads';
import { formatDuration, formatRelativeDate } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { useParent } from '@/lib/parent';
import { useLayout } from '@/lib/useLayout';
import { colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

function formatBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(0)} MB`;
  return `${Math.round(n / 1e3)} KB`;
}

/** Everything in the MeTube folder: in-flight downloads, saved videos (with delete), and search settings. */
export default function DownloadsScreen() {
  return (
    <View style={styles.root}>
      <ParentGate>
        <Manager />
      </ParentGate>
    </View>
  );
}

function Manager() {
  const router = useRouter();
  const parent = useParent();
  const user = useUserData();
  const lib = useLibrary();
  const dl = useDownloads();
  const { openVideo } = useVideoActions();
  const { contentMax } = useLayout();
  const [menuFor, setMenuFor] = useState<LocalVideo | null>(null);

  // Any visit keeps the unlock alive; leaving the phone idle still locks after the timeout.
  useFocusEffect(
    useCallback(() => {
      parent.touch();
    }, [parent]),
  );

  const activeJobs = dl.jobs.filter((j) => j.status !== 'done');
  const totalBytes = lib.videos.reduce((s, v) => s + (dl.manifest[v.youtubeId ?? '']?.size ?? 0), 0);

  const confirmDelete = (video: LocalVideo) =>
    Alert.alert('Delete video?', `"${video.title}" will be removed from the MeTube folder on this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => lib.deleteVideo(video).catch((e) => Alert.alert('Could not delete', String(e))) },
    ]);

  return (
    <>
      <Header
        title="Downloads"
        showBack
        right={
          parent.hasPin ? (
            <Pressable hitSlop={8} style={styles.headerButton} onPress={parent.lock}>
              <MaterialIcons name="lock" size={20} color={colors.text} />
              <Text style={styles.headerButtonText}>Lock</Text>
            </Pressable>
          ) : (
            <View />
          )
        }
      />
      <ScrollView contentContainerStyle={[styles.content, { maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}>
        <Pressable style={styles.searchBar} onPress={() => router.push('/search')}>
          <MaterialIcons name="search" size={22} color={colors.textSecondary} />
          <Text style={styles.searchText}>Search YouTube to download…</Text>
        </Pressable>

        {activeJobs.length > 0 && (
          <Section title="Downloading" count={activeJobs.length}>
            {activeJobs.map((j) => (
              <DownloadJobRow key={j.youtubeId} job={j} />
            ))}
          </Section>
        )}

        <Section title="In the MeTube folder" count={lib.videos.length} detail={totalBytes ? formatBytes(totalBytes) : undefined}>
          <Text style={styles.folderHint}>{lib.folderLabel}</Text>
          {lib.videos.length === 0 ? (
            <Text style={styles.empty}>Nothing here yet. Search YouTube above — saved videos appear in the feed with their real titles and thumbnails.</Text>
          ) : (
            lib.videos.map((v) => (
              <Pressable key={v.id} style={styles.dlRow} onPress={() => openVideo(v, lib.videos)} onLongPress={() => setMenuFor(v)}>
                <Thumbnail video={v} style={styles.dlThumb} />
                <View style={styles.dlText}>
                  <Text style={styles.dlTitle} numberOfLines={2}>
                    {v.title}
                  </Text>
                  <Text style={styles.dlMeta} numberOfLines={1}>
                    {v.albumName} • {formatDuration(v.duration)} • {formatRelativeDate(v.creationTime)}
                  </Text>
                </View>
                <Pressable hitSlop={10} onPress={() => setMenuFor(v)} style={styles.more}>
                  <MaterialIcons name="more-vert" size={20} color={colors.text} />
                </Pressable>
              </Pressable>
            ))
          )}
        </Section>

        <Section title="Search settings">
          <ToggleRow
            icon="shield"
            label="Safe search (YouTube Restricted Mode)"
            hint="Filters mature results"
            value={user.data.settings.safeSearch}
            onChange={(v) => user.updateSettings({ safeSearch: v })}
          />
        </Section>

        <Text style={styles.footer}>
          Downloads are 360p MP4 files (about 100–150 MB per hour of video), saved in the MeTube folder so you can also see them in the Files app. Downloading from YouTube is for personal, family use.
        </Text>
      </ScrollView>

      <BottomSheet
        visible={!!menuFor}
        onClose={() => setMenuFor(null)}
        title={menuFor?.title}
        actions={
          menuFor
            ? [
                { key: 'play', label: 'Play', icon: 'play-arrow', onPress: () => openVideo(menuFor, lib.videos) },
                { key: 'delete', label: 'Delete from phone', icon: 'delete-outline', onPress: () => confirmDelete(menuFor) },
              ]
            : []
        }
      />
    </>
  );
}

function Section({ title, count, detail, children }: { title: string; count?: number; detail?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {count !== undefined && <Text style={styles.sectionCount}>{count}</Text>}
        <View style={{ flex: 1 }} />
        {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function ToggleRow({
  icon,
  label,
  hint,
  value,
  onChange,
}: {
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <MaterialIcons name={icon} size={22} color={colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint ? <Text style={styles.toggleHint}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.like }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill },
  headerButtonText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 12, marginTop: 8, height: 44, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh, paddingHorizontal: 16 },
  searchText: { color: colors.textSecondary, fontSize: 15 },
  section: { paddingTop: 18 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 6 },
  sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  sectionCount: { color: colors.textSecondary, fontSize: 13 },
  sectionDetail: { color: colors.textSecondary, fontSize: 13 },
  folderHint: { color: colors.textTertiary, fontSize: 12, paddingHorizontal: 16, paddingBottom: 6 },
  empty: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, paddingHorizontal: 16, paddingVertical: 6 },
  dlRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 6 },
  dlThumb: { width: 120, borderRadius: 8 },
  dlText: { flex: 1 },
  dlTitle: { color: colors.text, fontSize: 14, fontWeight: '500', lineHeight: 19 },
  dlMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 3 },
  more: { padding: 4 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 10 },
  toggleLabel: { color: colors.text, fontSize: 15 },
  toggleHint: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  footer: { color: colors.textTertiary, fontSize: 12, lineHeight: 17, textAlign: 'center', paddingHorizontal: 24, paddingTop: 24 },
});
