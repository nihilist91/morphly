import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ChoiceRow, Input, Label, Notice } from '@/components/kit';
import { Button, Card, ProgressBar, T, type IconName } from '@/components/ui';
import { formatBytes } from '@/engine/bytes';
import { GOOGLE_FORMATS, resolveLink, type LinkPlan, type Provider } from '@/engine/links';
import type { TKey } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { downloadLink } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { radius, useTheme } from '@/theme';

const PROVIDER: Record<Provider, { icon: IconName; color: string }> = {
  gdrive: { icon: 'logo-google', color: '#1FA463' },
  gdoc: { icon: 'document-text', color: '#4285F4' },
  gsheet: { icon: 'grid', color: '#0F9D58' },
  gslides: { icon: 'easel', color: '#F4B400' },
  dropbox: { icon: 'logo-dropbox', color: '#0061FE' },
  onedrive: { icon: 'cloud', color: '#0364B8' },
  github: { icon: 'logo-github', color: '#6e5494' },
  web: { icon: 'globe-outline', color: '#5B3DF5' },
};

export default function LinkScreen() {
  const c = useTheme();
  const t = useT();
  const params = useLocalSearchParams<{ url?: string }>();
  const [raw, setRaw] = useState(params.url ?? '');
  const [format, setFormat] = useState<string | undefined>(undefined);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  let plan: LinkPlan | null = null;
  try {
    plan = raw.trim() ? resolveLink(raw, format) : null;
  } catch {
    plan = null;
  }
  const google = plan && (plan.provider === 'gdoc' || plan.provider === 'gsheet' || plan.provider === 'gslides') ? plan.provider : null;

  const go = async () => {
    setError(null);
    let p: LinkPlan;
    try {
      p = resolveLink(raw, format);
    } catch (e) {
      setError(errorText(e));
      return;
    }
    abort.current = new AbortController();
    setProgress({ done: 0, total: 0 });
    try {
      const f = await downloadLink(p, (done, total) => setProgress({ done, total }), abort.current.signal);
      haptic.success();
      useApp.getState().setInbox([f]);
      router.replace({ pathname: '/open', params: { from: 'link' } });
    } catch (e) {
      haptic.warn();
      if ((e as { code?: string }).code !== 'cancelled') setError(errorText(e));
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 12 }}>
          <Label>{t('link.label')}</Label>
          <Input value={raw} onChangeText={setRaw} placeholder={t('link.ph')} autoCapitalize="none" autoCorrect={false} keyboardType="url" multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={t('text.paste')} icon="clipboard-outline" kind="soft" onPress={async () => setRaw((await Clipboard.getStringAsync()).trim())} style={{ flex: 1, height: 44 }} />
            {!!raw && <Button title={t('common.clear')} kind="ghost" onPress={() => setRaw('')} style={{ height: 44 }} />}
          </View>
          {plan && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.surfaceAlt, borderRadius: radius.md, padding: 10 }}>
              <Ionicons name={PROVIDER[plan.provider].icon} size={22} color={PROVIDER[plan.provider].color} />
              <View style={{ flex: 1 }}>
                <T v="label">{t(`link.p.${plan.provider}` as TKey)}</T>
                <T v="caption" faint numberOfLines={1}>
                  {plan.url}
                </T>
              </View>
            </View>
          )}
          {google && (
            <View>
              <Label>{t('link.format')}</Label>
              <ChoiceRow value={format && GOOGLE_FORMATS[google].includes(format) ? format : GOOGLE_FORMATS[google][0]} choices={GOOGLE_FORMATS[google].map((f) => ({ v: f, l: f.toUpperCase() }))} onChange={setFormat} />
            </View>
          )}
        </Card>

        {error && <Notice tone="danger" icon="alert-circle" text={error} />}

        {progress ? (
          <Card style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T v="label">{t('link.downloading')}</T>
              <T v="caption" muted>
                {progress.total > 0 ? `${formatBytes(progress.done)} / ${formatBytes(progress.total)}` : formatBytes(progress.done)}
              </T>
            </View>
            <ProgressBar value={progress.total > 0 ? progress.done / progress.total : 0.1} color={c.primary} />
            <Button title={t('common.cancel')} kind="ghost" onPress={() => abort.current?.abort()} style={{ height: 40 }} />
          </Card>
        ) : (
          <Button title={t('link.download')} icon="cloud-download" onPress={go} disabled={!plan} />
        )}

        <Notice icon="information-circle" text={t('link.help')} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
