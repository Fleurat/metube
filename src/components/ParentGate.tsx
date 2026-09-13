import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { isValidPin, useParent } from '@/lib/parent';
import { colors } from '@/lib/theme';
import { useUserData } from '@/lib/userData';

import { PinPad } from './PinPad';

/**
 * Wraps every screen in the parent zone. Shows PIN setup on first use, the
 * unlock pad while locked, and the children once unlocked.
 */
export function ParentGate({ children }: { children: React.ReactNode }) {
  const parent = useParent();
  const user = useUserData();
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // Tick while in a cooldown so the countdown text updates.
  useEffect(() => {
    if (parent.lockedUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [parent.lockedUntil]);

  const handleSetup = useCallback(
    async (pin: string) => {
      if (!isValidPin(pin)) {
        setError('Use 4 to 6 digits');
        return false;
      }
      if (firstPin === null) {
        setFirstPin(pin);
        setError(null);
        setResetKey((k) => k + 1);
        return;
      }
      if (pin !== firstPin) {
        setFirstPin(null);
        setError('PINs didn’t match — start again');
        return false;
      }
      await parent.setPin(pin);
      // Turning on the gate switches the kids' feed to downloads-only; parents can re-enable the camera roll in settings.
      user.updateSettings({ showCameraRoll: false });
      setError(null);
    },
    [firstPin, parent, user],
  );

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

  if (!parent.hasPin) {
    return (
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <PinPad
          key={resetKey}
          title={firstPin === null ? 'Create a parent PIN' : 'Confirm your PIN'}
          subtitle={
            firstPin === null
              ? 'Only people who know this PIN can search YouTube, download videos, or change what kids can see. If you forget it, the only way to reset it is to clear the app’s data.'
              : 'Enter the same PIN once more.'
          }
          onSubmit={handleSetup}
          error={error}
        />
      </ScrollView>
    );
  }

  if (!parent.unlocked) {
    const waitMs = parent.lockedUntil - now;
    const waiting = waitMs > 0;
    return (
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <PinPad
          key={resetKey}
          title="Parents only"
          subtitle="Enter the parent PIN to search YouTube and manage downloads."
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

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24, backgroundColor: colors.bg },
  attempts: { color: colors.textTertiary, fontSize: 12, textAlign: 'center', marginTop: 12 },
});
