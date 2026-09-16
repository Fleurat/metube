import { MaterialIcons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius } from '@/lib/theme';
import { useUserData } from '@/lib/userData';

/**
 * YouTube's "Save video to…" sheet: Watch later plus every custom playlist,
 * each with a checkbox, and a "New playlist" row. Mounted once at the root;
 * any screen opens it with `usePlaylistPicker().open(videoId)`.
 */
type PickerApi = { open: (videoId: string) => void };

const PickerContext = createContext<PickerApi | null>(null);

export function PlaylistPickerProvider({ children }: { children: React.ReactNode }) {
  const [videoId, setVideoId] = useState<string | null>(null);
  const api = useMemo<PickerApi>(() => ({ open: (id) => setVideoId(id) }), []);
  return (
    <PickerContext.Provider value={api}>
      {children}
      <PickerSheet videoId={videoId} onClose={() => setVideoId(null)} />
    </PickerContext.Provider>
  );
}

export function usePlaylistPicker(): PickerApi {
  const ctx = useContext(PickerContext);
  if (!ctx) throw new Error('usePlaylistPicker must be used inside PlaylistPickerProvider');
  return ctx;
}

function PickerSheet({ videoId, onClose }: { videoId: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const user = useUserData();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const close = useCallback(() => {
    setCreating(false);
    setName('');
    onClose();
  }, [onClose]);

  const create = useCallback(() => {
    if (!videoId) return;
    user.createPlaylist(name, [videoId]);
    setCreating(false);
    setName('');
  }, [user, name, videoId]);

  if (!videoId) return null;
  const inLater = user.isWatchLater(videoId);
  const membership = user.playlistsWith(videoId);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={close} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Text style={styles.title}>Save video to…</Text>
          <Pressable hitSlop={8} onPress={() => setCreating((c) => !c)} style={styles.newButton}>
            <MaterialIcons name="add" size={18} color={colors.text} />
            <Text style={styles.newText}>New playlist</Text>
          </Pressable>
        </View>

        {creating && (
          <View style={styles.createRow}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Playlist name"
              placeholderTextColor={colors.textTertiary}
              style={styles.input}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={create}
              maxLength={60}
            />
            <Pressable onPress={create} disabled={!name.trim()} style={[styles.createButton, !name.trim() && styles.createDisabled]}>
              <Text style={styles.createButtonText}>Create</Text>
            </Pressable>
          </View>
        )}

        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          <Row icon="watch-later" label="Watch later" checked={inLater} onPress={() => user.toggleWatchLater(videoId)} />
          {user.data.playlists.map((p) => (
            <Row
              key={p.id}
              icon="playlist-play"
              label={p.name}
              detail={`${p.videoIds.length} ${p.videoIds.length === 1 ? 'video' : 'videos'}`}
              checked={membership.has(p.id)}
              onPress={() => user.togglePlaylistVideo(p.id, videoId)}
            />
          ))}
          {user.data.playlists.length === 0 && !creating && <Text style={styles.empty}>No playlists yet — tap “New playlist” to make one.</Text>}
        </ScrollView>

        <Pressable onPress={close} style={styles.done}>
          <Text style={styles.doneText}>Done</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Row({ icon, label, detail, checked, onPress }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; label: string; detail?: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <MaterialIcons name={icon} size={22} color={colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      <MaterialIcons name={checked ? 'check-box' : 'check-box-outline-blank'} size={24} color={checked ? colors.like : colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingTop: 8, maxHeight: '75%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.textTertiary, marginBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  newButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  newText: { color: colors.text, fontSize: 13, fontWeight: '600' },
  createRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  input: { flex: 1, color: colors.text, fontSize: 15, backgroundColor: colors.surfaceHigh, borderRadius: radius.md, paddingHorizontal: 12, height: 40 },
  createButton: { backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 14, height: 40, justifyContent: 'center' },
  createDisabled: { opacity: 0.4 },
  createButtonText: { color: colors.bg, fontWeight: '600', fontSize: 14 },
  list: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 12 },
  rowPressed: { backgroundColor: colors.surfaceHigh },
  rowLabel: { color: colors.text, fontSize: 15 },
  rowDetail: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  empty: { color: colors.textSecondary, fontSize: 13, paddingHorizontal: 20, paddingVertical: 10 },
  done: { alignSelf: 'flex-end', marginRight: 16, marginTop: 8, paddingHorizontal: 16, paddingVertical: 8 },
  doneText: { color: colors.like, fontSize: 15, fontWeight: '600' },
});
