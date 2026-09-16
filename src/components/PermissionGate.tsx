import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useLibrary } from '@/lib/library';
import { useParent } from '@/lib/parent';
import { colors, radius } from '@/lib/theme';

/**
 * Wraps a tab: permission prompt (Android only), loading / error / empty
 * states for the MeTube folder, then the children.
 */
export function PermissionGate({ children }: { children: React.ReactNode }) {
  const lib = useLibrary();
  const parent = useParent();
  const router = useRouter();

  if (!lib.permission) {
    return <Centered><ActivityIndicator color={colors.text} /></Centered>;
  }

  if (lib.needsPermission && !lib.permission.granted) {
    return (
      <Centered>
        <MaterialIcons name="folder-special" size={56} color={colors.textSecondary} />
        <Text style={styles.title}>Allow access to videos</Text>
        <Text style={styles.body}>
          MeTube keeps its downloads in a “MeTube” folder on this phone and needs the videos permission to read that folder. It never looks at your other videos.
        </Text>
        {lib.permission.canAskAgain ? (
          <Pressable style={styles.button} onPress={() => lib.requestPermission()}>
            <Text style={styles.buttonText}>Allow</Text>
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
        <Text style={styles.body}>Reading the MeTube folder…</Text>
      </Centered>
    );
  }

  if (lib.error) {
    return (
      <Centered>
        <MaterialIcons name="error-outline" size={48} color={colors.textSecondary} />
        <Text style={styles.title}>Couldn&apos;t read the MeTube folder</Text>
        <Text style={styles.body}>{lib.error}</Text>
        <Pressable style={styles.button} onPress={() => lib.refresh()}>
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </Centered>
    );
  }

  if (lib.videos.length === 0) {
    return (
      <Centered>
        <MaterialIcons name="download-for-offline" size={56} color={colors.textSecondary} />
        <Text style={styles.title}>No videos yet</Text>
        <Text style={styles.body}>
          Search YouTube and tap Download — videos are saved into the MeTube folder ({lib.folderLabel}) and show up here.
          {parent.hasPin ? ' Parental control is on, so searching needs the parent PIN.' : ''}
        </Text>
        <Pressable style={styles.button} onPress={() => router.push('/search')}>
          <MaterialIcons name={parent.hasPin ? 'lock-outline' : 'search'} size={18} color={colors.bg} />
          <Text style={styles.buttonText}>Search YouTube</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.buttonGhost]} onPress={() => lib.refresh()}>
          <Text style={[styles.buttonText, styles.buttonGhostText]}>Rescan folder</Text>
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
