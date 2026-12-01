import '@/lib/polyfills';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ShareReceiver } from '@/components/ShareReceiver';
import { useT } from '@/i18n/useT';
import { cleanOutputs } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { useTheme } from '@/theme';

// Open + migrate SQLite synchronously before the first frame.
useApp.getState().init();

function AutoClean() {
  useEffect(() => {
    const { settings, pruneHistory } = useApp.getState();
    if (settings.autoClean === 'never') return;
    const days = Number(settings.autoClean);
    const timer = setTimeout(() => {
      cleanOutputs(days);
      pruneHistory(Date.now() - days * 86400_000);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

export default function RootLayout() {
  const c = useTheme();
  const t = useT();

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.bg).catch(() => {});
  }, [c.bg]);

  const base = c.dark ? DarkTheme : DefaultTheme;
  const navTheme = { ...base, colors: { ...base.colors, background: c.bg, card: c.bg, text: c.text, border: c.border, primary: c.primary } };
  const modal = { presentation: 'modal', animation: 'slide_from_bottom' } as const;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.bg }}>
      <SafeAreaProvider>
        <ThemeProvider value={navTheme}>
          <StatusBar style={c.dark ? 'light' : 'dark'} />
          <AutoClean />
          <ShareReceiver />
          <Stack
            screenOptions={{
              headerShadowVisible: false,
              headerStyle: { backgroundColor: c.bg },
              headerTintColor: c.text,
              headerTitleStyle: { fontWeight: '700' },
              contentStyle: { backgroundColor: c.bg },
              animation: 'slide_from_right',
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="tool/[id]" options={{ title: '' }} />
            <Stack.Screen name="open" options={{ title: t('open.title') }} />
            <Stack.Screen name="organize" options={{ title: t('org.title') }} />
            <Stack.Screen name="sign" options={{ title: t('sign.title') }} />
            <Stack.Screen name="qr" options={{ title: t('qr.title') }} />
            <Stack.Screen name="scan" options={{ title: t('scan.title'), headerTransparent: true, headerTintColor: '#fff' }} />
            <Stack.Screen name="words" options={{ title: t('words.title') }} />
            <Stack.Screen name="units" options={{ title: t('units.title') }} />
            <Stack.Screen name="text" options={{ title: t('text.title') }} />
            <Stack.Screen name="write" options={{ title: t('write.title') }} />
            <Stack.Screen name="link" options={{ title: t('tool.link-open') }} />
            <Stack.Screen name="scan-doc" options={{ title: t('tool.doc-scan') }} />
            <Stack.Screen name="cloud" options={{ title: t('tool.cloud-open') }} />
            <Stack.Screen name="recipe/[id]" options={{ title: '' }} />
            <Stack.Screen name="recipe-edit" options={{ ...modal, title: t('recipes.new') }} />
            <Stack.Screen name="expo-sharing" options={{ headerShown: false }} />
          </Stack>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
