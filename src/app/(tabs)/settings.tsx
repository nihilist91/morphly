import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Directory } from 'expo-file-system';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChoiceRow, Label, toast, ToggleRow } from '@/components/kit';
import { Button, Card, T } from '@/components/ui';
import { formatBytes } from '@/engine/bytes';
import { applyDirection, type Lang } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import type { AutoClean, ThemeMode } from '@/lib/types';
import { cleanOutputs, storageUsed } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { useTheme } from '@/theme';

const LANGS: { v: Lang; l: string }[] = [
  { v: 'en', l: 'English' },
  { v: 'fr', l: 'Français' },
  { v: 'ar', l: 'العربية' },
];

export default function SettingsScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const settings = useApp((s) => s.settings);
  const set = useApp((s) => s.setSetting);
  const [used, setUsed] = useState(storageUsed());

  const setLang = (l: Lang) => {
    set('lang', l);
    if (applyDirection(l)) Alert.alert(t('settings.restartTitle'), t('settings.restartBody'));
  };

  const pickFolder = async () => {
    try {
      const d = await Directory.pickDirectoryAsync();
      set('saveDir', d.uri);
      toast(t('settings.saveFolderSet'));
    } catch {
      // cancelled
    }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
      <T v="title">{t('tabs.settings')}</T>

      <Card style={{ gap: 18 }}>
        <T v="h2">{t('settings.appearance')}</T>
        <View>
          <Label>{t('settings.language')}</Label>
          <ChoiceRow value={settings.lang} choices={LANGS} onChange={setLang} />
        </View>
        <View>
          <Label>{t('settings.theme')}</Label>
          <ChoiceRow<ThemeMode>
            value={settings.theme}
            choices={[
              { v: 'system', l: t('theme.system') },
              { v: 'light', l: t('theme.light') },
              { v: 'dark', l: t('theme.dark') },
            ]}
            onChange={(v) => set('theme', v)}
          />
        </View>
        <ToggleRow label={t('settings.haptics')} value={settings.haptics} onChange={(v) => set('haptics', v)} />
      </Card>

      <Card style={{ gap: 18 }}>
        <T v="h2">{t('settings.files')}</T>
        <View>
          <Label hint={settings.saveDir ? decodeURIComponent(settings.saveDir.split('/').pop() ?? '').replace(/^primary:/, '') : t('settings.saveFolderAsk')}>{t('settings.saveFolder')}</Label>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={t('settings.saveFolderPick')} icon="folder-outline" kind="soft" onPress={pickFolder} style={{ flex: 1, height: 44 }} />
            {settings.saveDir && <Button title={t('settings.saveFolderReset')} kind="ghost" onPress={() => set('saveDir', null)} style={{ height: 44 }} />}
          </View>
        </View>
        <View>
          <Label>{t('settings.autoClean')}</Label>
          <ChoiceRow<AutoClean>
            value={settings.autoClean}
            choices={(['never', '1', '7', '30'] as AutoClean[]).map((v) => ({ v, l: t(`clean.${v}`) }))}
            onChange={(v) => set('autoClean', v)}
          />
        </View>
        <Button
          title={`${t('settings.cleanNow')} · ${formatBytes(used)}`}
          icon="sparkles-outline"
          kind="soft"
          onPress={() => {
            const freed = cleanOutputs(0);
            useApp.getState().pruneHistory(Date.now() + 1);
            setUsed(storageUsed());
            toast(t('settings.cleaned', { size: formatBytes(freed) }));
          }}
        />
      </Card>

      <Card style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="shield-checkmark" size={20} color={c.success} />
          <T v="h2">{t('settings.privacy')}</T>
        </View>
        <T muted style={{ lineHeight: 21 }}>
          {t('settings.privacyBody')}
        </T>
      </Card>

      <T v="caption" faint style={{ textAlign: 'center', marginTop: 6 }}>
        Morphly · {t('settings.version', { v: Constants.expoConfig?.version ?? '1.0.0' })}
      </T>
    </ScrollView>
  );
}
