import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { avatarColor, initialOf } from '@/lib/format';
import { colors } from '@/lib/theme';

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: avatarColor(name) }]}>
      <Text style={[styles.letter, { fontSize: size * 0.45 }]}>{initialOf(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
  letter: { color: colors.white, fontWeight: '600' },
});
