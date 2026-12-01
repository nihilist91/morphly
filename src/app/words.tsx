import * as Clipboard from 'expo-clipboard';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ChoiceRow, Input, Label, MiniButton, Notice, toast, ToggleRow } from '@/components/kit';
import { Card, T } from '@/components/ui';
import { amountInWords, parseAmount, type Currency, type WordsLang } from '@/engine/words';
import { useT } from '@/i18n/useT';
import { useTheme } from '@/theme';

const ROWS: { lang: WordsLang; label: string; rtl?: boolean }[] = [
  { lang: 'fr', label: 'Français' },
  { lang: 'ar', label: 'العربية', rtl: true },
  { lang: 'en', label: 'English' },
];

export default function WordsScreen() {
  const c = useTheme();
  const t = useT();
  const [raw, setRaw] = useState('');
  const [cur, setCur] = useState<Currency>('MAD');
  const [cheque, setCheque] = useState(false);
  const amount = useMemo(() => parseAmount(raw), [raw]);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Card style={{ gap: 16 }}>
          <View>
            <Label>{t('words.amount')}</Label>
            <Input value={raw} onChangeText={setRaw} placeholder={t('words.placeholder')} keyboardType="decimal-pad" autoFocus style={{ fontSize: 26, fontWeight: '700', paddingVertical: 14 }} />
          </View>
          <View>
            <Label>{t('words.currency')}</Label>
            <ChoiceRow<Currency>
              value={cur}
              choices={[
                { v: 'MAD', l: 'MAD · DH' },
                { v: 'EUR', l: 'EUR · €' },
                { v: 'USD', l: 'USD · $' },
                { v: 'none', l: t('words.none') },
              ]}
              onChange={setCur}
            />
          </View>
          <ToggleRow label={t('words.cheque')} value={cheque} onChange={setCheque} />
        </Card>
        {raw.trim() && amount == null ? <Notice tone="warn" text={t('words.invalid')} /> : null}
        {amount != null &&
          ROWS.map((r) => {
            const text = amountInWords(amount, r.lang, cur, { cheque });
            return (
              <Card key={r.lang} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <T v="label" muted>
                    {r.label}
                  </T>
                  <MiniButton icon="copy-outline" label={t('common.copy')} onPress={() => Clipboard.setStringAsync(text).then(() => toast(t('common.copied')))} />
                </View>
                <T selectable style={{ fontSize: 18, lineHeight: 28, fontWeight: '600', textAlign: r.rtl ? 'right' : 'left', writingDirection: r.rtl ? 'rtl' : 'ltr', color: c.text }}>
                  {text}
                </T>
              </Card>
            );
          })}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
