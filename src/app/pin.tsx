import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Header } from '@/components/Header';
import { PinPad } from '@/components/PinPad';
import { isValidPin, useParent } from '@/lib/parent';
import { colors } from '@/lib/theme';

type Mode = 'create' | 'change' | 'remove';
type Step = 'current' | 'new' | 'confirm';

const TITLES: Record<Mode, string> = { create: 'Turn on parental control', change: 'Change PIN', remove: 'Turn off parental control' };

/**
 * Parental-control PIN flows. `create` turns the feature on (no PIN exists
 * yet); `change` / `remove` always ask for the current PIN first, so this
 * screen never needs the ParentGate.
 */
export default function PinScreen() {
  const { mode: raw } = useLocalSearchParams<{ mode?: Mode }>();
  const mode: Mode = raw === 'change' || raw === 'remove' ? raw : 'create';
  return (
    <View style={styles.root}>
      <Header title={TITLES[mode]} showBack right={<View />} />
      <PinFlow mode={mode} />
    </View>
  );
}

function PinFlow({ mode }: { mode: Mode }) {
  const router = useRouter();
  const parent = useParent();
  const [step, setStep] = useState<Step>(mode === 'create' ? 'new' : 'current');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const advance = useCallback((s: Step) => {
    setStep(s);
    setError(null);
    setResetKey((k) => k + 1);
  }, []);

  const finish = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const submit = useCallback(
    async (pin: string) => {
      if (step === 'current') {
        if (mode === 'remove') {
          const ok = await parent.removePin(pin);
          if (!ok) {
            setError('Wrong PIN');
            return false;
          }
          finish();
          return;
        }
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
      if (mode === 'create') {
        await parent.setPin(pin);
      } else {
        const ok = await parent.changePin(current, pin);
        if (!ok) {
          setError('Could not change PIN');
          return false;
        }
      }
      finish();
    },
    [step, mode, parent, finish, advance, next, current],
  );

  const titles: Record<Step, string> = {
    current: 'Enter your current PIN',
    new: mode === 'create' ? 'Choose a parent PIN' : 'Choose a new PIN',
    confirm: 'Confirm the PIN',
  };
  const subtitles: Partial<Record<Step, string>> = {
    new:
      mode === 'create'
        ? 'With parental control on, only someone who knows this PIN can search YouTube, download or delete videos, or change settings. If you forget it, the only way to reset it is to clear the app’s data.'
        : undefined,
    current: mode === 'remove' ? 'Turning parental control off lets anyone using this phone search YouTube and download videos.' : undefined,
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <PinPad key={resetKey} title={titles[step]} subtitle={subtitles[step]} onSubmit={submit} error={error} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingBottom: 40 },
});
