import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Notice, toast } from '@/components/kit';
import { usePdfSource } from '@/components/PdfSource';
import { ResultPanel } from '@/components/ResultPanel';
import { Button, PressableScale, T, type IconName } from '@/components/ui';
import { withSuffix } from '@/engine/bytes';
import { reorderPdf } from '@/engine/pdf';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { newJobDir, writeFile } from '@/platform/files';
import { renderPdfThumbs } from '@/platform/media';
import { useApp } from '@/store/useApp';
import type { RunResult } from '@/tools/runners';
import { radius, useTheme } from '@/theme';

interface PageItem {
  key: string;
  src: number;
  rotate: number;
}

function Action({ icon, label, onPress, color }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  const c = useTheme();
  return (
    <PressableScale onPress={onPress} style={{ alignItems: 'center', gap: 3, flex: 1, paddingVertical: 6 }}>
      <Ionicons name={icon} size={22} color={color ?? c.text} />
      <T v="caption" style={{ color: color ?? c.text }}>
        {label}
      </T>
    </PressableScale>
  );
}

export default function Organize() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { loaded, gate } = usePdfSource(t('org.pick'));
  const [thumbs, setThumbs] = useState<string[]>([]);
  // null = untouched: one item per page of the loaded PDF.
  const [edited, setPages] = useState<PageItem[] | null>(null);
  const pages: PageItem[] = edited ?? Array.from({ length: loaded?.info.pages ?? 0 }, (_, i) => ({ key: `p${i}`, src: i, rotate: 0 }));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loaded) return;
    renderPdfThumbs(loaded.uri, 320)
      .then((r) => setThumbs(r.map((x) => x.uri)))
      .catch((e) => setError(errorText(e)));
  }, [loaded]);

  const cols = 3;
  const cell = (width - 32 - (cols - 1) * 10) / cols;

  if (gate) return gate;
  if (result)
    return (
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <ResultPanel result={result} toolId="pdf-organize" />
      </ScrollView>
    );

  const toggle = (k: string) => {
    haptic.tap();
    const n = new Set(sel);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setSel(n);
  };
  const rotate = () => setPages(pages.map((p) => (sel.has(p.key) ? { ...p, rotate: (p.rotate + 90) % 360 } : p)));
  const remove = () => {
    setPages(pages.filter((p) => !sel.has(p.key)));
    setSel(new Set());
  };
  const duplicate = () => {
    const out: PageItem[] = [];
    for (const p of pages) {
      out.push(p);
      if (sel.has(p.key)) out.push({ ...p, key: `${p.key}-${Date.now()}-${Math.random()}` });
    }
    setPages(out);
  };
  const shift = (d: -1 | 1) => {
    const arr = [...pages];
    const idx = arr.map((p, i) => (sel.has(p.key) ? i : -1)).filter((i) => i >= 0);
    if (d === -1 ? idx[0] === 0 : idx[idx.length - 1] === arr.length - 1) return;
    for (const i of d === -1 ? idx : [...idx].reverse()) [arr[i], arr[i + d]] = [arr[i + d], arr[i]];
    setPages(arr);
  };

  const save = async () => {
    if (!loaded) return;
    setBusy(true);
    setError(null);
    try {
      const out = await reorderPdf(
        loaded.bytes,
        pages.map((p) => ({ src: p.src, rotate: p.rotate })),
      );
      const f = await writeFile(newJobDir(), withSuffix(loaded.file.name, 'organized', 'pdf'), out);
      useApp.getState().addHistory({ toolId: 'pdf-organize', title: t('tool.pdf-organize'), inputs: [{ name: loaded.file.name, size: loaded.file.size }], outputs: [f], note: null });
      useApp.getState().resetChain();
      useApp.getState().pushChain({ toolId: 'pdf-organize', opts: {} });
      haptic.success();
      setResult({ outputs: [f] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 200 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <T muted>{sel.size ? t('org.selected', { n: sel.size }) : t('org.hint')}</T>
          <PressableScale onPress={() => setSel(sel.size === pages.length ? new Set() : new Set(pages.map((p) => p.key)))} hitSlop={10}>
            <T v="label" style={{ color: c.primary }}>
              {t('org.selectAll')}
            </T>
          </PressableScale>
        </View>
        {error && <Notice tone="danger" text={error} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {pages.map((p, i) => {
            const on = sel.has(p.key);
            const info = loaded!.info.sizes[p.src];
            const ratio = info ? info.h / info.w : 1.414;
            const h = Math.min(cell * 1.5, cell * ratio);
            return (
              <PressableScale key={p.key} onPress={() => toggle(p.key)} style={{ width: cell, alignItems: 'center' }}>
                <View
                  style={[
                    styles.thumb,
                    { width: cell, height: cell * 1.45, borderColor: on ? c.primary : c.border, borderWidth: on ? 2.5 : StyleSheet.hairlineWidth, backgroundColor: c.surface },
                  ]}
                >
                  {thumbs[p.src] ? (
                    <Image source={{ uri: thumbs[p.src] }} style={{ width: cell - 12, height: h - 12, transform: [{ rotate: `${p.rotate}deg` }] }} resizeMode="contain" />
                  ) : (
                    <Ionicons name="document-outline" size={28} color={c.textFaint} />
                  )}
                  {on && (
                    <View style={[styles.check, { backgroundColor: c.primary }]}>
                      <Ionicons name="checkmark" size={14} color={c.onPrimary} />
                    </View>
                  )}
                </View>
                <T v="caption" muted style={{ marginTop: 4 }}>
                  {i + 1}
                  {p.rotate ? ` · ${p.rotate}°` : ''}
                </T>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 + insets.bottom, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border, gap: 8 }}>
        {sel.size > 0 && (
          <View style={{ flexDirection: 'row' }}>
            <Action icon="refresh" label={t('org.rotate')} onPress={rotate} />
            <Action icon="copy-outline" label={t('org.duplicate')} onPress={duplicate} />
            <Action icon="arrow-back" label={t('org.earlier')} onPress={() => shift(-1)} />
            <Action icon="arrow-forward" label={t('org.later')} onPress={() => shift(1)} />
            <Action icon="trash-outline" label={t('org.delete')} onPress={remove} color={c.danger} />
          </View>
        )}
        <Button
          title={`${t('org.save')} · ${t('common.pages', { n: pages.length })}`}
          icon="checkmark"
          onPress={() => (pages.length ? save() : toast(t('err.wouldBeEmpty')))}
          disabled={busy}
          color={c.cat.pdf.fg}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  check: { position: 'absolute', top: 6, end: 6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
