import { Stack } from 'expo-router';
import React from 'react';

import { colors } from '@/lib/theme';

/** Parent zone: every screen below wraps itself in <ParentGate>. */
export default function ParentsLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="search" />
      <Stack.Screen name="pin" />
    </Stack>
  );
}
