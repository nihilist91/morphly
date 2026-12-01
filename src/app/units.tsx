import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ChoiceRow, Input, Label } from '@/components/kit';
import { Card, IconButton, T } from '@/components/ui';
import { convertUnit, fmtNum, UNITS, type UnitCat } from '@/engine/units';
import { parseAmount } from '@/engine/words';
import { useT } from '@/i18n/useT';
import { useTheme } from '@/theme';

const CATS = Object.keys(UNITS) as UnitCat[];

export default function UnitsScreen() {
  const c = useTheme();
  const t = useT();
  const [cat, setCat] = useState<UnitCat>('length');
  const [from, setFrom] = useState('km');
  const [to, setTo] = useState('mi');
  const [raw, setRaw] = useState('1');
  const neg = raw.trim().startsWith('-');
  const value = useMemo(() => {
    const v = parseAmount(raw.replace(/^-/, ''));
    return v == null ? null : neg ? -v : v;
  }, [raw, neg]);

  const pickCat = (k: UnitCat) => {
    setCat(k);
    setFrom(UNITS[k][0].id);
    setTo(UNITS[k][1].id);
  };
  const choices = UNITS[cat].map((u) => ({ v: u.id, l: u.label }));

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <ChoiceRow value={cat} choices={CATS.map((k) => ({ v: k, l: t(`units.cat.${k}`) }))} onChange={pickCat} />
        <Card style={{ gap: 14 }}>
          <Input value={raw} onChangeText={setRaw} keyboardType="numbers-and-punctuation" style={{ fontSize: 26, fontWeight: '700' }} />
          <ChoiceRow value={from} choices={choices} onChange={setFrom} />
          <View style={{ alignItems: 'center' }}>
            <IconButton
              icon="swap-vertical"
              label="swap"
              onPress={() => {
                setFrom(to);
                setTo(from);
              }}
            />
          </View>
          <ChoiceRow value={to} choices={choices} onChange={setTo} color={c.accent} />
          <T selectable style={{ fontSize: 30, fontWeight: '800', color: c.primary, textAlign: 'center', marginTop: 6 }}>
            {value == null ? '—' : `${fmtNum(convertUnit(cat, value, from, to))} ${UNITS[cat].find((u) => u.id === to)?.label}`}
          </T>
        </Card>
        {value != null && (
          <Card>
            <Label>{t('units.all')}</Label>
            {UNITS[cat]
              .filter((u) => u.id !== from)
              .map((u) => (
                <View key={u.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: c.border }}>
                  <T muted>{u.label}</T>
                  <T selectable v="label">
                    {fmtNum(convertUnit(cat, value, from, u.id))}
                  </T>
                </View>
              ))}
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
