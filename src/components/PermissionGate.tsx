import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLibrary } from '@/lib/library';
import { colors, radius } from '@/lib/theme';

/**
 * Wraps a tab: shows the permission prompt / empty / loading states, and only
 * renders children once the gallery has been read.
 */
export function PermissionGate({ children }: { children: React.ReactNode }) {
  const lib = useLibrary();
  const router = useRouter();

  if (!lib.permission || (lib.loading && lib.videos.length === 0 && !lib.showCameraRoll)) {
    return <Centered><ActivityIndicator color={colors.text} /></Centered>;
  }

  if (lib.showCameraRoll && !lib.permission.granted) {
    return (
      <Centered>
        <MaterialIcons name="video-library" size={56} color={colors.textSecondary} />
        <Text style={styles.title}>Your videos, YouTube-style</Text>
        <Text style={styles.body}>
          MeTube plays the videos already saved on this phone. Allow access to your gallery to build your feed.
        </Text>
        {lib.permission.canAskAgain ? (
          <Pressable style={styles.button} onPress={() => lib.requestPermission()}>
            <Text style={styles.buttonText}>Allow access</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.button} onPress={() => Linking.openSettings()}>
            <Text style={styles.buttonText}>Open Settings</Text>
          </Pressable>
        )}
      </Centered>
    );
  }

  if (lib.loading && lib.videos.length === 0) {
    return (
      <Centered>
        <ActivityIndicator color={colors.text} />
        <Text style={styles.body}>Scanning your videos…</Text>
      </Centered>
    );
  }

  if (lib.error) {
    return (
      <Centered>
        <MaterialIcons name="error-outline" size={48} color={colors.textSecondary} />
        <Text style={styles.title}>Couldn&apos;t read your gallery</Text>
        <Text style={styles.body}>{lib.error}</Text>
        <Pressable style={styles.button} onPress={() => lib.refresh()}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </Centered>
    );
  }

  if (lib.videos.length === 0 && !lib.showCameraRoll) {
    return (
      <Centered>
        <MaterialIcons name="family-restroom" size={56} color={colors.textSecondary} />
        <Text style={styles.title}>No videos yet</Text>
        <Text style={styles.body}>
          Kids only see videos a parent has downloaded. Open the Parents area to search YouTube and save some.
        </Text>
        <Pressable style={styles.button} onPress={() => router.push('/parents')}>
          <MaterialIcons name="lock-outline" size={18} color={colors.bg} />
          <Text style={styles.buttonText}>Parents</Text>
        </Pressable>
      </Centered>
    );
  }

  if (lib.videos.length === 0) {
    return (
      <Centered>
        <MaterialIcons name="videocam-off" size={56} color={colors.textSecondary} />
        <Text style={styles.title}>No videos found</Text>
        <Text style={styles.body}>
          {lib.permission.accessPrivileges === 'limited'
            ? 'You gave access to a limited selection. Pick some videos to show here.'
            : 'Record or save some videos to this phone and pull to refresh.'}
        </Text>
        {lib.permission.accessPrivileges === 'limited' && (
          <Pressable style={styles.button} onPress={lib.presentPicker}>
            <Text style={styles.buttonText}>Select videos</Text>
          </Pressable>
        )}
        <Pressable style={[styles.button, styles.buttonGhost]} onPress={() => lib.refresh()}>
          <Text style={[styles.buttonText, styles.buttonGhostText]}>Rescan</Text>
        </Pressable>
      </Centered>
    );
  }

  return <>{children}</>;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <View style={styles.center}>{children}</View>;
}

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14 },
  title: { color: colors.text, fontSize: 20, fontWeight: '600', textAlign: 'center' },
  body: { color: colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.text, borderRadius: radius.pill, paddingHorizontal: 20, paddingVertical: 10, marginTop: 6 },
  buttonGhost: { backgroundColor: colors.surfaceHigh },
  buttonText: { color: colors.bg, fontWeight: '600', fontSize: 14 },
  buttonGhostText: { color: colors.text },
});
