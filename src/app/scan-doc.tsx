// Smart scan: Google's document scanner (edges, perspective, cleanup) + optional OCR text layer.
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Notice, ToggleRow } from '@/components/kit';
import { ResultPanel } from '@/components/ResultPanel';
import { Button, Card, ProgressBar, T } from '@/components/ui';
import { addTextLayer, imagesToPdf } from '@/engine/pdf';
import type { OcrPage } from '@/engine/ocr';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import type { FileRef } from '@/lib/types';
import { newJobDir, readBytes, writeFile } from '@/platform/files';
import { nativeAvailable, ocrUri, scan } from '@/platform/ocr';
import { useApp } from '@/store/useApp';
import type { RunResult } from '@/tools/runners';
import { radius, useTheme } from '@/theme';

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');

export default function SmartScan() {
  const c = useTheme();
  const t = useT();
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  const [ocr, setOcr] = useState(true);
  const [jpgs, setJpgs] = useState(false);
  const [busy, setBusy] = useState<{ p: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);

  const start = async () => {
    setError(null);
    try {
      const r = await scan(0, true);
      if (!r || !r.pages.length) return;
      setBusy({ p: 0, label: '' });
      const dir = newJobDir();
      const name = `scan_${stamp()}`;
      let pdfBytes: Uint8Array;
      if (r.pdf) pdfBytes = await readBytes(r.pdf);
      else pdfBytes = await imagesToPdf(await Promise.all(r.pages.map(async (u) => ({ bytes: await readBytes(u), type: 'jpg' as const }))), { pageSize: 'a4' });
      if (ocr) {
        const pages: OcrPage[] = [];
        for (let i = 0; i < r.pages.length; i++) {
          setBusy({ p: i / r.pages.length, label: `OCR ${i + 1}/${r.pages.length}` });
          pages.push(await ocrUri(r.pages[i]));
        }
        pdfBytes = await addTextLayer(pdfBytes, pages);
      }
      const outputs: FileRef[] = [await writeFile(dir, `${name}.pdf`, pdfBytes)];
      if (jpgs) for (let i = 0; i < r.pages.length; i++) outputs.push(await writeFile(dir, `${name}_p${i + 1}.jpg`, await readBytes(r.pages[i])));
      useApp.getState().addHistory({ toolId: 'doc-scan', title: t('tool.doc-scan'), inputs: [], outputs, note: null });
      useApp.getState().resetChain();
      useApp.getState().pushChain({ toolId: 'doc-scan', opts: {} });
      haptic.success();
      setResult({ outputs });
    } catch (e) {
      haptic.warn();
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  // Opened from the home-screen widget: go straight to the camera.
  useEffect(() => {
    if (auto !== '1' || !nativeAvailable) return;
    const timer = setTimeout(start, 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (result)
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ResultPanel result={result} toolId="doc-scan" onAgain={() => setResult(null)} />
      </ScrollView>
    );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
        <View style={{ width: 76, height: 76, borderRadius: 24, backgroundColor: c.cat.pdf.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="scan" size={38} color={c.cat.pdf.fg} />
        </View>
        <T muted style={{ textAlign: 'center', lineHeight: 21, paddingHorizontal: 8 }}>
          {t('scan2.body')}
        </T>
      </Card>
      <Card style={{ gap: 4 }}>
        <ToggleRow label={t('scan2.ocr')} value={ocr} onChange={setOcr} />
        <T v="caption" faint style={{ marginBottom: 6 }}>
          {t('scan2.ocrHint')}
        </T>
        <ToggleRow label={t('scan2.jpgs')} value={jpgs} onChange={setJpgs} />
      </Card>
      {!nativeAvailable && <Notice tone="warn" text={t('err.scannerUnavailable')} />}
      {error && <Notice tone="danger" icon="alert-circle" text={error} />}
      {busy ? (
        <Card style={{ gap: 8, borderRadius: radius.lg }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="label">{t('run.working')}</T>
            <T v="caption" muted>
              {busy.label}
            </T>
          </View>
          <ProgressBar value={Math.max(0.05, busy.p)} color={c.cat.pdf.fg} />
        </Card>
      ) : (
        <Button title={t('scan2.start')} icon="camera" onPress={start} color={c.cat.pdf.fg} disabled={!nativeAvailable} />
      )}
    </ScrollView>
  );
}
