import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PlaylistPickerProvider } from '@/components/PlaylistPicker';
import { DownloadsProvider } from '@/lib/downloads';
import { LibraryProvider } from '@/lib/library';
import { ParentProvider } from '@/lib/parent';
import { QueueProvider } from '@/lib/queue';
import { colors } from '@/lib/theme';
import { UserDataProvider } from '@/lib/userData';

SplashScreen.preventAutoHideAsync().catch(() => {});

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.bg, card: colors.bg, border: colors.border, primary: colors.red, text: colors.text },
};

export default function RootLayout() {
  useEffect(() => {
    // YouTube is portrait-only outside the fullscreen player; the Player unlocks when needed.
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <ThemeProvider value={theme}>
          <UserDataProvider>
            <ParentProvider>
              <DownloadsProvider>
                <LibraryProvider>
                  <QueueProvider>
                   <PlaylistPickerProvider>
                    <StatusBar style="light" />
                    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
                      <Stack.Screen name="(tabs)" />
                      <Stack.Screen name="watch" options={{ animation: 'slide_from_bottom', gestureEnabled: true, gestureDirection: 'vertical' }} />
                      <Stack.Screen name="search" options={{ animation: 'fade' }} />
                      <Stack.Screen name="channel/[id]" />
                      <Stack.Screen name="playlist/[id]" />
                      <Stack.Screen name="downloads" />
                      <Stack.Screen name="pin" options={{ animation: 'fade' }} />
                    </Stack>
                   </PlaylistPickerProvider>
                  </QueueProvider>
                </LibraryProvider>
              </DownloadsProvider>
            </ParentProvider>
          </UserDataProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
