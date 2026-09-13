import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Header } from '@/components/Header';
import { ParentGate } from '@/components/ParentGate';
import { PinPad } from '@/components/PinPad';
import { isValidPin, useParent } from '@/lib/parent';
import { colors } from '@/lib/theme';

type Mode = 'change' | 'remove';
type Step = 'current' | 'new' | 'confirm';

/** Change or remove the parent PIN. Always re-asks for the current PIN first. */
export default function PinScreen() {
  const { mode } = useLocalSearchParams<{ mode?: Mode }>();
  return (
    <View style={styles.root}>
      <ParentGate>
        <Header title={mode === 'remove' ? 'Remove PIN' : 'Change PIN'} showBack right={<View />} />
        <PinFlow mode={mode === 'remove' ? 'remove' : 'change'} />
      </ParentGate>
    </View>
  );
}

function PinFlow({ mode }: { mode: Mode }) {
  const router = useRouter();
  const parent = useParent();
  const [step, setStep] = useState<Step>('current');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const advance = useCallback((s: Step) => {
    setStep(s);
    setError(null);
    setResetKey((k) => k + 1);
  }, []);

  const submit = useCallback(
    async (pin: string) => {
      if (step === 'current') {
        if (mode === 'remove') {
          const ok = await parent.removePin(pin);
          if (!ok) {
            setError('Wrong PIN');
            return false;
          }
          router.dismissTo('/');
          return;
        }
        // Verify without changing lock state: changePin re-checks, so just remember it.
        const ok = await parent.verify(pin);
        if (!ok) {
          setError('Wrong PIN');
          return false;
        }
        setCurrent(pin);
        advance('new');
        return;
      }
      if (step === 'new') {
        if (!isValidPin(pin)) {
          setError('Use 4 to 6 digits');
          return false;
        }
        setNext(pin);
        advance('confirm');
        return;
      }
      if (pin !== next) {
        setError('PINs didn’t match — enter the new PIN again');
        advance('new');
        return false;
      }
      const ok = await parent.changePin(current, pin);
      if (!ok) {
        setError('Could not change PIN');
        return false;
      }
      router.back();
    },
    [step, mode, parent, router, advance, next, current],
  );

  const titles: Record<Step, string> = {
    current: 'Enter your current PIN',
    new: 'Choose a new PIN',
    confirm: 'Confirm the new PIN',
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <PinPad
        key={resetKey}
        title={titles[step]}
        subtitle={mode === 'remove' && step === 'current' ? 'Removing the PIN turns the parent gate off and shows the whole camera roll again.' : undefined}
        onSubmit={submit}
        error={error}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingBottom: 40 },
});
