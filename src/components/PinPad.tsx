import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/lib/theme';

type Props = {
  title: string;
  subtitle?: string;
  /** Called when the user confirms (4–6 digits) */
  onSubmit: (pin: string) => Promise<boolean | void> | boolean | void;
  /** Visible error under the dots (e.g. "Wrong PIN") */
  error?: string | null;
  disabled?: boolean;
};

const MAX = 6;
const MIN = 4;

/** Numeric keypad with masked dots, in the style of the iOS passcode screen. Remount (change `key`) to clear it. */
export function PinPad({ title, subtitle, onSubmit, error, disabled }: Props) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  const press = useCallback(
    (digit: string) => {
      if (disabled || busy) return;
      Haptics.selectionAsync().catch(() => {});
      setPin((p) => (p.length >= MAX ? p : p + digit));
    },
    [disabled, busy],
  );

  const backspace = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setPin((p) => p.slice(0, -1));
  }, []);

  const submit = useCallback(async () => {
    if (pin.length < MIN || busy) return;
    setBusy(true);
    try {
      const ok = await onSubmit(pin);
      if (ok === false) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  }, [pin, busy, onSubmit]);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];

  return (
    <View style={styles.root}>
      <MaterialIcons name="lock-outline" size={36} color={colors.text} />
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

      <View style={styles.dots}>
        {Array.from({ length: MAX }).map((_, i) => (
          <View key={i} style={[styles.dot, i < pin.length && styles.dotFilled, i >= MIN && i >= pin.length && styles.dotOptional]} />
        ))}
      </View>
      <Text style={[styles.error, !error && styles.errorHidden]}>{error ?? ' '}</Text>

      <View style={styles.grid}>
        {keys.map((k) => {
          if (k === 'back') {
            return (
              <Pressable key={k} onPress={backspace} disabled={!pin.length} style={({ pressed }) => [styles.key, styles.keyGhost, pressed && styles.keyPressed]}>
                <MaterialIcons name="backspace" size={24} color={pin.length ? colors.text : colors.textTertiary} />
              </Pressable>
            );
          }
          if (k === 'ok') {
            const ready = pin.length >= MIN && !disabled && !busy;
            return (
              <Pressable key={k} onPress={submit} disabled={!ready} style={({ pressed }) => [styles.key, styles.keyOk, !ready && styles.keyOkDisabled, pressed && styles.keyPressed]}>
                <MaterialIcons name="check" size={26} color={ready ? colors.bg : colors.textTertiary} />
              </Pressable>
            );
          }
          return (
            <Pressable key={k} onPress={() => press(k)} disabled={disabled} style={({ pressed }) => [styles.key, pressed && styles.keyPressed, disabled && styles.keyDisabled]}>
              <Text style={styles.keyText}>{k}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 12, gap: 10 },
  title: { color: colors.text, fontSize: 20, fontWeight: '600', textAlign: 'center' },
  subtitle: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  dots: { flexDirection: 'row', gap: 14, marginTop: 8 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colors.text },
  dotFilled: { backgroundColor: colors.text },
  dotOptional: { borderColor: colors.textTertiary },
  error: { color: colors.red, fontSize: 13, minHeight: 18 },
  errorHidden: { opacity: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 84 + 2 * 12, gap: 12, justifyContent: 'center', marginTop: 6 },
  key: { width: 84, height: 64, borderRadius: 32, backgroundColor: colors.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  keyGhost: { backgroundColor: 'transparent' },
  keyOk: { backgroundColor: colors.text },
  keyOkDisabled: { backgroundColor: colors.surface },
  keyPressed: { opacity: 0.7 },
  keyDisabled: { opacity: 0.4 },
  keyText: { color: colors.text, fontSize: 26, fontWeight: '500' },
});
