import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ChoiceRow, Input, Label, Notice, toast, ToggleRow } from '@/components/kit';
import { ResultPanel } from '@/components/ResultPanel';
import { Button, Card } from '@/components/ui';
import { escapeHtml, htmlDoc, markdownToHtmlBody } from '@/engine/text';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { adopt, newJobDir } from '@/platform/files';
import { htmlToPdf } from '@/platform/media';
import { useApp } from '@/store/useApp';
import type { RunResult } from '@/tools/runners';

export default function WriteScreen() {
  const t = useT();
  const params = useLocalSearchParams<{ text?: string }>();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState(params.text ?? '');
  const [size, setSize] = useState('12');
  const [font, setFont] = useState<'sans' | 'serif'>('serif');
  const [md, setMd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);

  const make = async () => {
    if (!body.trim()) return toast(t('write.empty'));
    setBusy(true);
    setError(null);
    try {
      const inner = md ? markdownToHtmlBody(body) : `<div class="plain">${escapeHtml(body)}</div>`;
      const html = htmlDoc((title.trim() ? `<h1>${escapeHtml(title.trim())}</h1>` : '') + inner, { title: title || 'Morphly', fontSize: Number(size), font }, `${title}\n${body}`);
      const uri = await htmlToPdf(html);
      const name = `${(title.trim() || body.trim().split('\n')[0]).slice(0, 40).replace(/[\\/:*?"<>|#]+/g, '').trim() || 'document'}.pdf`;
      const f = await adopt(newJobDir(), uri, name);
      useApp.getState().addHistory({ toolId: 'write-pdf', title: t('tool.write-pdf'), inputs: [], outputs: [f], note: null });
      useApp.getState().resetChain();
      useApp.getState().pushChain({ toolId: 'write-pdf', opts: {} });
      haptic.success();
      setResult({ outputs: [f] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (result)
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ResultPanel result={result} toolId="write-pdf" onAgain={() => setResult(null)} />
      </ScrollView>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Input value={title} onChangeText={setTitle} placeholder={t('write.titlePh')} style={{ fontSize: 18, fontWeight: '700' }} />
        <Input value={body} onChangeText={setBody} placeholder={t('write.bodyPh')} multiline style={{ minHeight: 280, textAlignVertical: 'top', lineHeight: 22 }} />
        <Card style={{ gap: 14 }}>
          <View>
            <Label>{t('opt.fontSize')}</Label>
            <ChoiceRow value={size} choices={['10', '12', '14', '18'].map((v) => ({ v, l: `${v} pt` }))} onChange={setSize} />
          </View>
          <View>
            <Label>{t('opt.font')}</Label>
            <ChoiceRow
              value={font}
              choices={[
                { v: 'serif', l: 'Serif' },
                { v: 'sans', l: 'Sans' },
              ]}
              onChange={setFont}
            />
          </View>
          <ToggleRow label={t('opt.renderMarkdown')} value={md} onChange={setMd} />
        </Card>
        {error && <Notice tone="danger" text={error} />}
        <Button title={t('write.make')} icon="document-text" onPress={make} disabled={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
