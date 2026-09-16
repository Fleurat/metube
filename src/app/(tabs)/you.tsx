import { MaterialIcons } from '@expo/vector-icons';
import * as Device from 'expo-device';
import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { Header } from '@/components/Header';
import { PermissionGate } from '@/components/PermissionGate';
import { Thumbnail } from '@/components/Thumbnail';
import { formatTotalDuration } from '@/lib/format';
import { useLibrary } from '@/lib/library';
import { useLayout } from '@/lib/useLayout';
import { useParent } from '@/lib/parent';
import { colors, radius } from '@/lib/theme';
import type { LocalVideo } from '@/lib/types';
import { useVideoActions } from '@/lib/useVideoActions';
import { useUserData } from '@/lib/userData';

/** The "You" tab: history, watch later, liked videos, stats and settings. */
export default function YouScreen() {
  return (
    <View style={styles.root}>
      <Header title="You" />
      <PermissionGate>
        <Library />
      </PermissionGate>
    </View>
  );
}

function Library() {
  const lib = useLibrary();
  const user = useUserData();
  const parent = useParent();
  const router = useRouter();
  const { openVideo } = useVideoActions();
  const { contentMax } = useLayout();

  const history = useMemo(
    () => user.historyList.map((h) => lib.byId.get(h.id)).filter((v): v is LocalVideo => !!v),
    [user.historyList, lib.byId],
  );
  const watchLater = useMemo(() => user.data.watchLater.map((id) => lib.byId.get(id)).filter((v): v is LocalVideo => !!v), [user.data.watchLater, lib.byId]);
  const liked = useMemo(() => user.data.liked.map((id) => lib.byId.get(id)).filter((v): v is LocalVideo => !!v), [user.data.liked, lib.byId]);

  const totalSeconds = lib.videos.reduce((s, v) => s + v.duration, 0);
  const watchedSeconds = user.historyList.reduce((s, h) => s + Math.min(h.position || h.duration, h.duration) * Math.max(1, h.plays), 0);
  const deviceName = Device.deviceName || Device.modelName || 'This phone';

  const confirmClear = () =>
    Alert.alert('Clear watch history?', 'Resume positions and view counts will be reset.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: user.clearHistory },
    ]);

  return (
    <ScrollView contentContainerStyle={[styles.content, { maxWidth: contentMax, width: '100%', alignSelf: 'center' }]}>
      <View style={styles.profile}>
        <Avatar name={deviceName} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>{deviceName}</Text>
          <Text style={styles.profileMeta}>
            {lib.videos.length} videos • {formatTotalDuration(totalSeconds)} • {formatTotalDuration(watchedSeconds)} watched
          </Text>
        </View>
      </View>

      <Shelf title="History" icon="history" videos={history} onOpen={(v) => openVideo(v, history)} emptyText="Videos you watch will show up here." action={history.length ? { label: 'Clear', onPress: confirmClear } : undefined} />
      <Shelf title="Watch later" icon="bookmark-border" videos={watchLater} onOpen={(v) => openVideo(v, watchLater)} emptyText="Save videos from the ⋮ menu to watch later." />
      <Shelf title="Liked videos" icon="thumb-up-off-alt" videos={liked} onOpen={(v) => openVideo(v, liked)} emptyText="Videos you like will be collected here." />

      <Text style={styles.sectionTitle}>Videos</Text>
      <Pressable style={styles.settingRow} onPress={() => router.push('/search')}>
        <MaterialIcons name="smart-display" size={22} color={colors.red} />
        <View style={{ flex: 1 }}>
          <Text style={styles.settingLabel}>Search YouTube</Text>
          <Text style={styles.settingHint}>Find a video and download it into the MeTube folder</Text>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} />
      </Pressable>
      <Pressable style={styles.settingRow} onPress={() => router.push('/downloads')}>
        <MaterialIcons name="folder" size={22} color={colors.text} />
        <View style={{ flex: 1 }}>
          <Text style={styles.settingLabel}>MeTube folder</Text>
          <Text style={styles.settingHint}>{lib.videos.length} videos • {lib.folderLabel}</Text>
        </View>
        <MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} />
      </Pressable>
      <Pressable style={styles.settingRow} onPress={() => lib.refresh()}>
        <MaterialIcons name="refresh" size={22} color={colors.text} />
        <Text style={styles.settingLabel}>Rescan folder</Text>
        <Text style={styles.settingValue}>{lib.loading ? 'Scanning…' : `${lib.videos.length} found`}</Text>
      </Pressable>

      <Text style={styles.sectionTitle}>Parental control</Text>
      <View style={styles.settingRow}>
        <MaterialIcons name={parent.hasPin ? 'lock' : 'lock-open'} size={22} color={colors.text} />
        <View style={{ flex: 1 }}>
          <Text style={styles.settingLabel}>Parental control</Text>
          <Text style={styles.settingHint}>
            {parent.hasPin ? 'On — YouTube search, downloads and deleting need the parent PIN' : 'Off — anyone can search YouTube and download videos'}
          </Text>
        </View>
        <Switch
          value={!!parent.hasPin}
          disabled={parent.hasPin === null}
          onValueChange={(on) => router.push({ pathname: '/pin', params: { mode: on ? 'create' : 'remove' } })}
          trackColor={{ true: colors.like }}
        />
      </View>
      {parent.hasPin && (
        <Pressable style={styles.settingRow} onPress={() => router.push({ pathname: '/pin', params: { mode: 'change' } })}>
          <MaterialIcons name="password" size={22} color={colors.text} />
          <Text style={styles.settingLabel}>Change PIN</Text>
          <MaterialIcons name="chevron-right" size={22} color={colors.textSecondary} />
        </Pressable>
      )}

      <Text style={styles.sectionTitle}>Playback</Text>
      <SettingRow icon="playlist-play" label="Autoplay next video" value={user.data.settings.autoplay} onChange={(v) => user.updateSettings({ autoplay: v })} />
      <SettingRow icon="repeat" label="Loop videos by default" value={user.data.settings.loop} onChange={(v) => user.updateSettings({ loop: v })} />
      <SettingRow icon="volume-off" label="Start Shorts muted" value={user.data.settings.shortsMuted} onChange={(v) => user.updateSettings({ shortsMuted: v })} />
      <Text style={styles.footer}>MeTube — an open-source, offline YouTube-style player. Everything it plays lives in the MeTube folder on this phone.</Text>
    </ScrollView>
  );
}

function Shelf({
  title,
  icon,
  videos,
  onOpen,
  emptyText,
  action,
}: {
  title: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  videos: LocalVideo[];
  onOpen: (v: LocalVideo) => void;
  emptyText: string;
  action?: { label: string; onPress: () => void };
}) {
  const user = useUserData();
  return (
    <View style={styles.shelf}>
      <View style={styles.shelfHeader}>
        <MaterialIcons name={icon} size={22} color={colors.text} />
        <Text style={styles.shelfTitle}>{title}</Text>
        <View style={{ flex: 1 }} />
        {action && (
          <Pressable onPress={action.onPress} style={styles.shelfAction}>
            <Text style={styles.shelfActionText}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {videos.length === 0 ? (
        <Text style={styles.shelfEmpty}>{emptyText}</Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelfRow}>
          {videos.slice(0, 20).map((v) => {
            const h = user.historyFor(v.id);
            return (
              <Pressable key={v.id} onPress={() => onOpen(v)} style={styles.shelfItem}>
                <Thumbnail video={v} style={styles.shelfThumb} progress={h && h.duration > 0 ? h.position / h.duration : undefined} />
                <Text style={styles.shelfItemTitle} numberOfLines={2}>
                  {v.title}
                </Text>
                <Text style={styles.shelfItemMeta} numberOfLines={1}>
                  {v.albumName}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function SettingRow({ icon, label, value, onChange }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.settingRow}>
      <MaterialIcons name={icon} size={22} color={colors.text} />
      <Text style={styles.settingLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.like }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  profileName: { color: colors.text, fontSize: 22, fontWeight: '700' },
  profileMeta: { color: colors.textSecondary, fontSize: 13, marginTop: 4 },
  shelf: { paddingTop: 8, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  shelfHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  shelfTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
  shelfAction: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 },
  shelfActionText: { color: colors.text, fontSize: 13, fontWeight: '500' },
  shelfEmpty: { color: colors.textSecondary, fontSize: 13, paddingHorizontal: 16, paddingVertical: 8 },
  shelfRow: { paddingHorizontal: 16, gap: 10 },
  shelfItem: { width: 160 },
  shelfThumb: { width: 160, borderRadius: 8 },
  shelfItemTitle: { color: colors.text, fontSize: 13, fontWeight: '500', marginTop: 6 },
  shelfItemMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '600', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 12 },
  settingLabel: { color: colors.text, fontSize: 15, flex: 1 },
  settingHint: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  settingValue: { color: colors.textSecondary, fontSize: 13 },
  footer: { color: colors.textTertiary, fontSize: 12, textAlign: 'center', padding: 24 },
});
