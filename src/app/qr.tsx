import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { ChoiceRow, Input, Label, toast } from '@/components/kit';
import { saveFilesFlow } from '@/components/ResultPanel';
import { Button, Card, T } from '@/components/ui';
import { qrMatrix, qrPayload, qrPng, qrSvg, type QrKind } from '@/engine/qr';
import type { TKey } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { newJobDir, shareFiles, writeFile } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { radius, useTheme } from '@/theme';

const KINDS: QrKind[] = ['url', 'text', 'wifi', 'phone', 'sms', 'email', 'contact', 'geo'];
const FIELDS: Record<QrKind, { k: string; multiline?: boolean; kb?: 'url' | 'phone-pad' | 'email-address' | 'decimal-pad' }[]> = {
  url: [{ k: 'url', kb: 'url' }],
  text: [{ k: 'text', multiline: true }],
  wifi: [{ k: 'ssid' }, { k: 'password' }],
  phone: [{ k: 'phone', kb: 'phone-pad' }],
  sms: [{ k: 'phone', kb: 'phone-pad' }, { k: 'message', multiline: true }],
  email: [{ k: 'email', kb: 'email-address' }, { k: 'subject' }, { k: 'body', multiline: true }],
  contact: [{ k: 'first' }, { k: 'last' }, { k: 'phone', kb: 'phone-pad' }, { k: 'email', kb: 'email-address' }, { k: 'org' }],
  geo: [{ k: 'lat', kb: 'decimal-pad' }, { k: 'lng', kb: 'decimal-pad' }],
};
const COLORS = [
  { v: '#000000', l: '⬛' },
  { v: '#5B3DF5', l: '🟪' },
  { v: '#0B3D91', l: '🟦' },
  { v: '#0E7A4F', l: '🟩' },
  { v: '#B3261E', l: '🟥' },
];

export default function QrScreen() {
  const c = useTheme();
  const t = useT();
  const [kind, setKind] = useState<QrKind>('url');
  const [f, setF] = useState<Record<string, string>>({ security: 'WPA' });
  const [fg, setFg] = useState('#000000');

  const payload = useMemo(() => {
    const p = qrPayload(kind, f);
    const filled = FIELDS[kind].some((x) => (f[x.k] ?? '').trim());
    return filled ? p : '';
  }, [kind, f]);
  const matrix = useMemo(() => {
    try {
      return payload ? qrMatrix(payload, 'M') : null;
    } catch {
      return null;
    }
  }, [payload]);
  const svg = matrix ? qrSvg(matrix, { fg, size: 260 }) : null;

  const exportAs = async (fmt: 'png' | 'svg', action: 'share' | 'save') => {
    if (!matrix) return;
    const base = `qr_${kind}_${new Date().toISOString().slice(0, 10)}`;
    const file = await writeFile(newJobDir(), `${base}.${fmt}`, fmt === 'png' ? qrPng(matrix, { fg, scale: 20 }) : qrSvg(matrix, { fg, size: 1024 }));
    useApp.getState().addHistory({ toolId: 'qr-make', title: t('tool.qr-make'), inputs: [], outputs: [file], note: payload.slice(0, 300) });
    haptic.success();
    if (action === 'share') await shareFiles([file]);
    else await saveFilesFlow([file], t);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <ChoiceRow value={kind} choices={KINDS.map((k) => ({ v: k, l: t(`qr.kind.${k}` as TKey) }))} onChange={setKind} />
        <Card style={{ alignItems: 'center', paddingVertical: 20 }}>
          {svg ? (
            <View style={{ backgroundColor: '#fff', borderRadius: radius.md, padding: 6 }}>
              <SvgXml xml={svg} width={240} height={240} />
            </View>
          ) : (
            <View style={{ width: 240, height: 240, borderRadius: radius.md, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <T muted style={{ textAlign: 'center' }}>
                {t('qr.empty')}
              </T>
            </View>
          )}
        </Card>
        <Card style={{ gap: 14 }}>
          {FIELDS[kind].map((x) => (
            <View key={x.k}>
              <Label>{t(`qr.f.${x.k}` as TKey)}</Label>
              <Input
                value={f[x.k] ?? ''}
                onChangeText={(v) => setF({ ...f, [x.k]: v })}
                keyboardType={x.kb ?? 'default'}
                autoCapitalize={x.kb || x.k === 'password' ? 'none' : 'sentences'}
                autoCorrect={false}
                multiline={x.multiline}
                style={x.multiline ? { minHeight: 90, textAlignVertical: 'top' } : undefined}
              />
            </View>
          ))}
          {kind === 'wifi' && (
            <View>
              <Label>{t('qr.f.security')}</Label>
              <ChoiceRow
                value={f.security ?? 'WPA'}
                choices={[
                  { v: 'WPA', l: 'WPA/WPA2' },
                  { v: 'WEP', l: 'WEP' },
                  { v: 'nopass', l: t('opt.none') },
                ]}
                onChange={(v) => setF({ ...f, security: v })}
              />
            </View>
          )}
          <View>
            <Label>{t('qr.color')}</Label>
            <ChoiceRow value={fg} choices={COLORS} onChange={setFg} />
          </View>
        </Card>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={`${t('common.share')} ${t('qr.png')}`} icon="share-social" onPress={() => exportAs('png', 'share').catch(() => toast(t('err.generic')))} disabled={!matrix} style={{ flex: 1 }} />
          <Button title={t('common.save')} icon="download-outline" kind="soft" onPress={() => exportAs('png', 'save').catch(() => toast(t('err.generic')))} disabled={!matrix} style={{ flex: 1 }} />
        </View>
        <Button title={`${t('common.share')} ${t('qr.svg')}`} kind="ghost" onPress={() => exportAs('svg', 'share').catch(() => toast(t('err.generic')))} disabled={!matrix} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
