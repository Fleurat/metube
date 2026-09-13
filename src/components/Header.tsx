import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/lib/theme';
import { useSafeBack } from '@/lib/useVideoActions';

type Props = {
  title?: string;
  showLogo?: boolean;
  showBack?: boolean;
  right?: React.ReactNode;
};

/** Top app bar. With `showLogo` it renders the MeTube wordmark like the YouTube home tab. */
export function Header({ title, showLogo, showBack, right }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const goBack = useSafeBack();
  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.inner}>
        {showBack && (
          <Pressable hitSlop={12} onPress={goBack} style={styles.icon}>
            <MaterialIcons name="arrow-back" size={24} color={colors.text} />
          </Pressable>
        )}
        {showLogo ? (
          <View style={styles.logo}>
            <View style={styles.logoMark}>
              <MaterialIcons name="play-arrow" size={18} color={colors.white} />
            </View>
            <Text style={styles.wordmark}>MeTube</Text>
          </View>
        ) : (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        )}
        <View style={styles.spacer} />
        {right ?? (
          <>
            <Pressable hitSlop={8} style={styles.icon} onPress={() => router.push('/search')}>
              <MaterialIcons name="search" size={24} color={colors.text} />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.bg },
  inner: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  logo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  logoMark: {
    width: 28,
    height: 20,
    borderRadius: 6,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: { color: colors.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.8 },
  title: { color: colors.text, fontSize: 18, fontWeight: '600', flexShrink: 1 },
  spacer: { flex: 1 },
  icon: { padding: 6 },
});
