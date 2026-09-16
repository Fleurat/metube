import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useParent } from '@/lib/parent';
import { colors } from '@/lib/theme';

import { PinPad } from './PinPad';

/**
 * Wraps anything that should be parents-only while parental control is on.
 * With no PIN set (parental control off) it renders its children untouched;
 * with a PIN it shows the unlock pad until the parent has entered it.
 */
export function ParentGate({ children }: { children: React.ReactNode }) {
  const parent = useParent();
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Tick while in a cooldown so the countdown text updates.
  useEffect(() => {
    if (parent.lockedUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [parent.lockedUntil]);

  const handleUnlock = useCallback(
    async (pin: string) => {
      const ok = await parent.verify(pin);
      setError(ok ? null : 'Wrong PIN');
      return ok;
    },
    [parent],
  );

  if (parent.hasPin === null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  if (!parent.hasPin || parent.unlocked) return <>{children}</>;

  const waitMs = parent.lockedUntil - now;
  const waiting = waitMs > 0;
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <PinPad
        title="Parents only"
        subtitle="Parental control is on. Enter the parent PIN to search YouTube or manage downloads."
        onSubmit={handleUnlock}
        error={waiting ? `Too many attempts — try again in ${Math.ceil(waitMs / 1000)} s` : error}
        disabled={waiting}
      />
      {parent.failedAttempts > 0 && !waiting && (
        <Text style={styles.attempts}>
          {parent.failedAttempts} wrong {parent.failedAttempts === 1 ? 'attempt' : 'attempts'}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24, backgroundColor: colors.bg },
  attempts: { color: colors.textTertiary, fontSize: 12, textAlign: 'center', marginTop: 12 },
});
