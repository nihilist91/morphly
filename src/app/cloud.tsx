// Drive, OneDrive, Dropbox, Nextcloud… live inside Android's own file picker: this screen shows how to reach them.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Button, Card, T, type IconName } from '@/components/ui';
import type { TKey } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import { pickFiles } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { useTheme } from '@/theme';

const LOGOS: { icon: IconName; color: string; name: string }[] = [
  { icon: 'logo-google', color: '#1FA463', name: 'Drive' },
  { icon: 'cloud', color: '#0364B8', name: 'OneDrive' },
  { icon: 'logo-dropbox', color: '#0061FE', name: 'Dropbox' },
  { icon: 'server-outline', color: '#0082C9', name: 'Nextcloud' },
];

function Step({ n, text }: { n: number; text: string }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <T v="label" style={{ color: c.primary }}>
          {n}
        </T>
      </View>
      <T style={{ flex: 1, lineHeight: 21, marginTop: 2 }}>{text}</T>
    </View>
  );
}

export default function CloudScreen() {
  const c = useTheme();
  const t = useT();

  const browse = async () => {
    const files = await pickFiles('*', true);
    if (!files.length) return;
    useApp.getState().setInbox(files);
    router.replace({ pathname: '/open', params: { from: 'cloud' } });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, paddingVertical: 8 }}>
        {LOGOS.map((l) => (
          <View key={l.name} style={{ alignItems: 'center', gap: 4 }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={l.icon} size={26} color={l.color} />
            </View>
            <T v="caption" muted>
              {l.name}
            </T>
          </View>
        ))}
      </View>

      <Card style={{ gap: 14 }}>
        <T v="h2">{t('cloud.openTitle')}</T>
        {(['cloud.step1', 'cloud.step2', 'cloud.step3'] as TKey[]).map((k, i) => (
          <Step key={k} n={i + 1} text={t(k)} />
        ))}
        <Button title={t('cloud.browse')} icon="folder-open" onPress={browse} />
      </Card>

      <Card style={{ gap: 10 }}>
        <T v="h2">{t('cloud.linkTitle')}</T>
        <T muted style={{ lineHeight: 21 }}>
          {t('cloud.linkBody')}
        </T>
        <Button title={t('tool.link-open')} icon="link" kind="soft" onPress={() => router.push('/link')} />
      </Card>

      <Card style={{ gap: 10 }}>
        <T v="h2">{t('cloud.saveTitle')}</T>
        <T muted style={{ lineHeight: 21 }}>
          {t('cloud.saveBody')}
        </T>
      </Card>
    </ScrollView>
  );
}
