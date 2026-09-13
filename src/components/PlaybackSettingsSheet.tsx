import { MaterialIcons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { colors, radius } from '@/lib/theme';
import { PLAYBACK_RATES } from '@/lib/types';
import { useUserData } from '@/lib/userData';

import { BottomSheet } from './BottomSheet';

type Props = {
  visible: boolean;
  onClose: () => void;
  rate: number;
  onRate: (rate: number) => void;
  loop: boolean;
  onLoop: (loop: boolean) => void;
};

/** The ⚙ sheet from the player: speed, loop and autoplay. */
export function PlaybackSettingsSheet({ visible, onClose, rate, onRate, loop, onLoop }: Props) {
  const user = useUserData();
  const autoplay = user.data.settings.autoplay;
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Playback">
      <View style={styles.section}>
        <View style={styles.rowHeader}>
          <MaterialIcons name="slow-motion-video" size={22} color={colors.text} />
          <Text style={styles.label}>Playback speed</Text>
          <Text style={styles.value}>{rate === 1 ? 'Normal' : `${rate}x`}</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rates}>
          {PLAYBACK_RATES.map((r) => (
            <Pressable key={r} onPress={() => onRate(r)} style={[styles.rateChip, r === rate && styles.rateChipActive]}>
              <Text style={[styles.rateText, r === rate && styles.rateTextActive]}>{r === 1 ? 'Normal' : `${r}x`}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View style={styles.rowHeader}>
        <MaterialIcons name="repeat" size={22} color={colors.text} />
        <Text style={styles.label}>Loop video</Text>
        <Switch value={loop} onValueChange={onLoop} trackColor={{ true: colors.like }} />
      </View>

      <View style={styles.rowHeader}>
        <MaterialIcons name="playlist-play" size={22} color={colors.text} />
        <Text style={styles.label}>Autoplay next video</Text>
        <Switch value={autoplay} onValueChange={(v) => user.updateSettings({ autoplay: v })} trackColor={{ true: colors.like }} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: { paddingBottom: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 12 },
  label: { color: colors.text, fontSize: 15, flex: 1 },
  value: { color: colors.textSecondary, fontSize: 14 },
  rates: { paddingHorizontal: 20, gap: 8 },
  rateChip: { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8 },
  rateChipActive: { backgroundColor: colors.text },
  rateText: { color: colors.text, fontSize: 14, fontWeight: '500' },
  rateTextActive: { color: colors.bg },
});
