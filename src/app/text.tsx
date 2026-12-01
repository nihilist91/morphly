import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Input, toast } from '@/components/kit';
import { Button, Chip, T } from '@/components/ui';
import { textStats, transformText, type TextOp } from '@/engine/text';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { newJobDir, shareFiles, writeFile } from '@/platform/files';
import { useApp } from '@/store/useApp';

const OPS: TextOp[] = ['upper', 'lower', 'title', 'sentence', 'trim', 'dedupe', 'sort', 'arabicDigits', 'latinDigits', 'noDiacritics', 'slug'];

export default function TextScreen() {
  const t = useT();
  const [text, setText] = useState('');
  const stats = useMemo(() => textStats(text), [text]);

  const saveTxt = async () => {
    const f = await writeFile(newJobDir(), `text_${new Date().toISOString().slice(0, 10)}.txt`, text);
    useApp.getState().addHistory({ toolId: 'text-tools', title: t('tool.text-tools'), inputs: [], outputs: [f], note: null });
    await shareFiles([f]);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Input value={text} onChangeText={setText} placeholder={t('text.placeholder')} multiline style={{ minHeight: 220, textAlignVertical: 'top', lineHeight: 22 }} />
        <T v="caption" muted>
          {t('text.stats', { words: stats.words, chars: stats.chars, lines: stats.lines, min: stats.readMin })}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {OPS.map((op) => (
            <Chip
              key={op}
              label={t(`text.op.${op}`)}
              onPress={() => {
                haptic.tap();
                setText(transformText(text, op));
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <Button title={t('text.paste')} icon="clipboard-outline" kind="soft" onPress={async () => setText(text + (await Clipboard.getStringAsync()))} style={{ flex: 1 }} />
          <Button title={t('common.copy')} icon="copy-outline" kind="soft" onPress={() => Clipboard.setStringAsync(text).then(() => toast(t('common.copied')))} disabled={!text} style={{ flex: 1 }} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title={t('text.toPdf')} icon="document-text-outline" onPress={() => router.push({ pathname: '/write', params: { text } })} disabled={!text.trim()} style={{ flex: 1 }} />
          <Button title={t('text.saveTxt')} icon="share-outline" kind="soft" onPress={saveTxt} disabled={!text} style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
