import { useEffect, useRef, useState } from 'react';
import { Image, ScrollView, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChoiceRow, Label, Notice, ToggleRow } from '@/components/kit';
import { usePdfSource } from '@/components/PdfSource';
import { ResultPanel } from '@/components/ResultPanel';
import { SignaturePad, SignaturePreview, trimSignature } from '@/components/SignaturePad';
import { Button, Card, PressableScale, T } from '@/components/ui';
import { withSuffix } from '@/engine/bytes';
import { signPdf, type Signature } from '@/engine/pdf';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { newJobDir, writeFile } from '@/platform/files';
import { renderPdfPage } from '@/platform/media';
import { useApp } from '@/store/useApp';
import type { RunResult } from '@/tools/runners';
import { radius, useTheme } from '@/theme';

const INKS = [
  { v: '#1a2a6c', l: '🔵' },
  { v: '#111111', l: '⚫' },
];

export default function SignScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { loaded, gate } = usePdfSource(t('sign.pick'));
  const saved = useApp((s) => s.signatures);
  const [sig, setSig] = useState<Signature | null>(saved[0] ? { paths: saved[0].paths, padW: saved[0].padW, padH: saved[0].padH } : null);
  const [drawing, setDrawing] = useState(saved.length === 0);
  const [draft, setDraft] = useState<Signature | null>(null);
  const [keep, setKeep] = useState(true);
  const [page, setPage] = useState<string>('last');
  const [ink, setInk] = useState(INKS[0].v);
  const [box, setBox] = useState({ x: 0.55, y: 0.78, w: 0.32 });
  const [preview, setPreview] = useState<{ page: number; uri: string } | null>(null);
  const [area, setArea] = useState({ w: 1, h: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const boxRef = useRef(box);
  const areaRef = useRef(area);
  const sigRatio = useRef(0.5);
  useEffect(() => {
    boxRef.current = box;
    areaRef.current = area;
    if (sig) sigRatio.current = sig.padH / sig.padW;
  }, [box, area, sig]);

  const pageIndex = loaded ? (page === 'last' || page === 'all' ? loaded.info.pages - 1 : Number(page)) : 0;

  useEffect(() => {
    if (!loaded) return;
    renderPdfPage(loaded.uri, pageIndex, 1000, 80)
      .then((r) => setPreview({ page: pageIndex, uri: r.uri }))
      .catch((e) => setError(errorText(e)));
  }, [loaded, pageIndex]);

  const start = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const dragHandlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      start.current = { x: boxRef.current.x, y: boxRef.current.y, px: e.nativeEvent.pageX, py: e.nativeEvent.pageY };
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const a = areaRef.current;
      const b = boxRef.current;
      const hRel = sigRatio.current * b.w * (a.w / a.h);
      const dx = e.nativeEvent.pageX - start.current.px;
      const dy = e.nativeEvent.pageY - start.current.py;
      const next = { ...b, x: Math.min(1 - b.w, Math.max(0, start.current.x + dx / a.w)), y: Math.min(1 - hRel, Math.max(0, start.current.y + dy / a.h)) };
      boxRef.current = next;
      setBox(next);
    },
  };

  if (gate) return gate;
  if (result)
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ResultPanel result={result} toolId="pdf-sign" />
      </ScrollView>
    );

  const info = loaded!.info;
  const sz = info.sizes[pageIndex] ?? { w: 595, h: 842 };

  const apply = async () => {
    if (!sig || !loaded) return;
    setBusy(true);
    setError(null);
    try {
      const pages = page === 'all' ? 'all' : page === 'last' ? 'last' : [Number(page)];
      const out = await signPdf(loaded.bytes, sig, { pages, box, color: ink });
      const f = await writeFile(newJobDir(), withSuffix(loaded.file.name, 'signed', 'pdf'), out);
      useApp.getState().addHistory({ toolId: 'pdf-sign', title: t('tool.pdf-sign'), inputs: [{ name: loaded.file.name, size: loaded.file.size }], outputs: [f], note: null });
      useApp.getState().resetChain();
      useApp.getState().pushChain({ toolId: 'pdf-sign', opts: {} });
      haptic.success();
      setResult({ outputs: [f] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const useDraft = () => {
    if (!draft?.paths.length) return;
    // Trim the pad to the ink's bounding box so the signature box hugs the strokes.
    const trimmed = trimSignature(draft.paths, draft.padW, draft.padH);
    setSig(trimmed);
    if (keep) useApp.getState().addSignature(trimmed);
    setDrawing(false);
  };

  const pageChoices = [
    { v: 'last', l: `${t('sign.page')} ${info.pages}` },
    ...Array.from({ length: Math.min(info.pages - 1, 30) }, (_, i) => ({ v: String(i), l: String(i + 1) })),
    ...(info.pages > 1 ? [{ v: 'all', l: t('sign.pageAll') }] : []),
  ];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 + insets.bottom }} scrollEnabled>
        {drawing || !sig ? (
          <Card style={{ gap: 12 }}>
            <T v="h2">{t('sign.draw')}</T>
            <T v="caption" muted>
              {t('sign.drawHint')}
            </T>
            <SignaturePad color={ink} onChange={(paths, w, h) => setDraft(paths.length ? { paths, padW: w, padH: h } : null)} />
            <ToggleRow label={t('sign.keep')} value={keep} onChange={setKeep} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {sig && <Button title={t('common.cancel')} kind="ghost" onPress={() => setDrawing(false)} style={{ flex: 1 }} />}
              <Button title={t('sign.place')} icon="arrow-forward" onPress={useDraft} disabled={!draft} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : (
          <>
            <Card style={{ gap: 10 }}>
              <T v="label" muted>
                {t('sign.saved')}
              </T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {saved.map((s) => (
                  <PressableScale
                    key={s.id}
                    onPress={() => setSig({ paths: s.paths, padW: s.padW, padH: s.padH })}
                    onLongPress={() => useApp.getState().removeSignature(s.id)}
                    style={{ backgroundColor: '#fff', borderRadius: radius.md, padding: 6, borderWidth: 2, borderColor: sig.paths === s.paths ? c.primary : c.border }}
                  >
                    <SignaturePreview paths={s.paths} padW={s.padW} padH={s.padH} width={120} color={ink} />
                  </PressableScale>
                ))}
                <PressableScale onPress={() => setDrawing(true)} style={{ width: 120, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="label" style={{ color: c.primary }}>
                    + {t('sign.new')}
                  </T>
                </PressableScale>
              </ScrollView>
            </Card>

            <Card style={{ gap: 14 }}>
              <View>
                <Label>{t('sign.page')}</Label>
                <ChoiceRow value={page} choices={pageChoices} onChange={setPage} />
              </View>
              <T v="caption" muted>
                {t('sign.placeHint')}
              </T>
              <View
                onLayout={(e: LayoutChangeEvent) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
                style={{ width: '100%', aspectRatio: sz.w / sz.h, backgroundColor: '#fff', borderRadius: 6, overflow: 'hidden', borderWidth: 1, borderColor: c.border }}
              >
                {preview?.page === pageIndex && <Image source={{ uri: preview.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />}
                <View
                  {...dragHandlers}
                  style={{
                    position: 'absolute',
                    left: box.x * area.w,
                    top: box.y * area.h,
                    width: box.w * area.w,
                    borderWidth: 1.5,
                    borderColor: c.primary,
                    borderStyle: 'dashed',
                    borderRadius: 4,
                    backgroundColor: 'rgba(91,61,245,0.06)',
                  }}
                >
                  <SignaturePreview paths={sig.paths} padW={sig.padW} padH={sig.padH} width={box.w * area.w - 3} color={ink} />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title={`− ${t('sign.smaller')}`} kind="soft" onPress={() => setBox({ ...box, w: Math.max(0.1, box.w - 0.05) })} style={{ flex: 1, height: 42 }} />
                <Button title={`+ ${t('sign.bigger')}`} kind="soft" onPress={() => setBox({ ...box, w: Math.min(0.9, box.w + 0.05), x: Math.min(box.x, 0.1 + (0.9 - box.w - 0.05)) })} style={{ flex: 1, height: 42 }} />
              </View>
              <View>
                <Label>{t('sign.color')}</Label>
                <ChoiceRow value={ink} choices={INKS} onChange={setInk} />
              </View>
            </Card>
          </>
        )}
        {error && <Notice tone="danger" text={error} />}
      </ScrollView>
      {sig && !drawing && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 16 + insets.bottom, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border }}>
          <Button title={t('sign.apply')} icon="create" onPress={apply} disabled={busy} color={c.cat.pdf.fg} />
        </View>
      )}
    </View>
  );
}
