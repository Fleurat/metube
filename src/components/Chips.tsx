import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colors, radius } from '@/lib/theme';

export type Chip = { key: string; label: string };

type Props = {
  chips: Chip[];
  selected: string;
  onSelect: (key: string) => void;
};

/** Horizontal filter chips, like the row under the YouTube header. */
export function Chips({ chips, selected, onSelect }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips.map((c) => {
        const active = c.key === selected;
        return (
          <Pressable key={c.key} onPress={() => onSelect(c.key)} style={[styles.chip, active && styles.chipActive]}>
            <Text style={[styles.label, active && styles.labelActive]}>{c.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  chip: { backgroundColor: colors.chip, borderRadius: radius.sm + 2, paddingHorizontal: 12, height: 32, justifyContent: 'center' },
  chipActive: { backgroundColor: colors.chipActive },
  label: { color: colors.text, fontSize: 14, fontWeight: '500' },
  labelActive: { color: colors.chipActiveText },
});
