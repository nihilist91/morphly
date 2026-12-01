import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { formatBytes, kindOf, savedPct } from '@/engine/bytes';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { openTool } from '@/lib/nav';
import type { FileRef } from '@/lib/types';
import { openFile, SaveDirLost, saveToDevice, shareFiles } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { chainTargets } from '@/tools/catalog';
import type { RunResult } from '@/tools/runners';
import { radius, useTheme } from '@/theme';
import { FileRow, Input, MiniButton, Notice, toast, ToolIcon } from './kit';
import { Button, Card, PressableScale, T } from './ui';

export async function saveFilesFlow(files: FileRef[], t: ReturnType<typeof useT>) {
  const { settings, setSetting } = useApp.getState();
  try {
    const r = await saveToDevice(files, settings.saveDir);
    if (!settings.saveDir) setSetting('saveDir', r.dir);
    haptic.success();
    toast(t('run.saved', { n: r.count }));
  } catch (e) {
    if (e instanceof SaveDirLost) {
      setSetting('saveDir', null);
      toast(t('run.saveFailed'));
      return saveFilesFlow(files, t);
    }
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) toast(t('run.saveFailed'));
  }
}

export function SavingsLine({ before, after }: { before?: number; after?: number }) {
  const c = useTheme();
  const t = useT();
  if (!before || !after) return null;
  const pct = savedPct(before, after);
  const good = pct > 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <View style={{ backgroundColor: good ? c.successSoft : c.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
        <T v="label" style={{ color: good ? c.success : c.textMuted, fontSize: 13 }}>
          {good ? t('run.saving', { pct, before: formatBytes(before), after: formatBytes(after) }) : t('run.grew', { before: formatBytes(before), after: formatBytes(after) })}
        </T>
      </View>
    </View>
  );
}

function HashVerify({ hashes }: { hashes: NonNullable<RunResult['hashes']> }) {
  const c = useTheme();
  const t = useT();
  const [q, setQ] = useState('');
  const verdict = (() => {
    const v = q.trim().toLowerCase().replace(/\s+/g, '');
    if (v.length < 8) return null;
    for (const h of hashes)
      for (const [algo, val] of [
        ['MD5', h.md5],
        ['SHA-1', h.sha1],
        ['SHA-256', h.sha256],
        ['SHA-512', h.sha512],
      ] as const)
        if (val.toLowerCase() === v) return { ok: true, algo: hashes.length > 1 ? `${algo} · ${h.name}` : algo };
    return { ok: false, algo: '' };
  })();
  return (
    <View style={{ marginTop: 14, gap: 10 }}>
      {hashes.map((h) => (
        <View key={h.name} style={{ gap: 6 }}>
          {hashes.length > 1 && <T v="label">{h.name}</T>}
          {(
            [
              ['MD5', h.md5],
              ['SHA-1', h.sha1],
              ['SHA-256', h.sha256],
              ['SHA-512', h.sha512],
            ] as const
          ).map(([k, v]) => (
            <PressableScale
              key={k}
              onPress={() => Clipboard.setStringAsync(v).then(() => toast(t('common.copied')))}
              style={{ backgroundColor: c.surfaceAlt, borderRadius: radius.sm, padding: 10 }}
            >
              <T v="caption" faint>
                {k}
              </T>
              <T selectable style={{ fontFamily: 'monospace', fontSize: 12.5 }}>
                {v}
              </T>
            </PressableScale>
          ))}
        </View>
      ))}
      <Input value={q} onChangeText={setQ} placeholder={t('run.verify')} autoCapitalize="none" autoCorrect={false} style={{ fontFamily: 'monospace', fontSize: 13 }} />
      {verdict && <Notice tone={verdict.ok ? 'success' : 'danger'} icon={verdict.ok ? 'checkmark-circle' : 'close-circle'} text={verdict.ok ? t('run.match', { algo: verdict.algo }) : t('run.noMatch')} />}
    </View>
  );
}

export function ResultPanel({ result, toolId, onAgain, showContinue = true }: { result: RunResult; toolId?: string; onAgain?: () => void; showContinue?: boolean }) {
  const c = useTheme();
  const t = useT();
  const chain = useApp((s) => s.chain);
  const outs = result.outputs;
  const kinds = new Set(outs.map((o) => kindOf(o.name)));
  const next = showContinue && outs.length && kinds.size === 1 ? chainTargets([...kinds][0], toolId).slice(0, 10) : [];

  return (
    <View style={{ gap: 14 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.successSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={26} color={c.success} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="h2">{t('run.done')}</T>
            {outs.length > 0 && (
              <T v="caption" muted>
                {outs.length === 1 ? t('common.file') : t('common.files', { n: outs.length })} · {formatBytes(outs.reduce((s, o) => s + o.size, 0))}
              </T>
            )}
          </View>
        </View>
        <SavingsLine before={result.before} after={result.after} />
        {result.notice && (
          <View style={{ marginTop: 12 }}>
            <Notice tone={result.notice === 'rasterized' ? 'warn' : 'info'} text={t(`notice.${result.notice}`)} />
          </View>
        )}
        {result.hashes ? <HashVerify hashes={result.hashes} /> : null}
        {!result.hashes && result.text && result.text.length > 12 ? (
          <View style={{ marginTop: 12, backgroundColor: c.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 8 }}>
            <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
              <T selectable style={{ lineHeight: 21 }}>
                {result.text}
              </T>
            </ScrollView>
            <MiniButton icon="copy-outline" label={t('common.copy')} onPress={() => Clipboard.setStringAsync(result.text!).then(() => toast(t('common.copied')))} />
          </View>
        ) : null}
        {outs.length > 0 && (
          <View style={{ marginTop: 10 }}>
            {outs.slice(0, 60).map((f) => (
              <FileRow
                key={f.uri}
                file={f}
                actions={
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <MiniButton icon="eye-outline" label={t('common.open')} onPress={() => openFile(f)} />
                    <MiniButton icon="share-social-outline" label={t('common.share')} onPress={() => shareFiles([f])} />
                  </View>
                }
              />
            ))}
            {outs.length > 60 && (
              <T v="caption" faint>
                + {outs.length - 60}
              </T>
            )}
          </View>
        )}
        {outs.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Button title={t('common.share')} icon="share-social" onPress={() => shareFiles(outs, toolId ? t.x(`tool.${toolId}`) : undefined)} style={{ flex: 1 }} />
            <Button title={t('common.save')} icon="download-outline" kind="soft" onPress={() => saveFilesFlow(outs, t)} style={{ flex: 1 }} />
          </View>
        )}
        {outs.length > 0 && (
          <T v="caption" faint style={{ marginTop: 8, textAlign: 'center' }}>
            {t('run.cloudHint')}
          </T>
        )}
      </Card>

      {next.length > 0 && (
        <View>
          <T v="label" muted style={{ marginBottom: 8, marginStart: 2 }}>
            {t('run.continueWith')}
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingEnd: 8 }}>
            {next.map((tool) => (
              <PressableScale
                key={tool.id}
                onPress={() => {
                  openTool(tool.id, outs, { keepChain: true });
                }}
                style={{ backgroundColor: c.surface, borderRadius: radius.md, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: c.border }}
              >
                <ToolIcon tool={tool} size={30} />
                <T v="label" style={{ fontSize: 13.5 }}>
                  {t.x(`tool.${tool.id}`)}
                </T>
              </PressableScale>
            ))}
          </ScrollView>
        </View>
      )}

      {chain.length >= 2 && (
        <Card style={{ gap: 10 }}>
          <T v="caption" muted>
            {t('run.chain', { steps: chain.map((s) => t.x(`tool.${s.toolId}`)).join(' → ') })}
          </T>
          <Button
            title={t('run.saveRecipe')}
            icon="flask-outline"
            kind="soft"
            onPress={() => router.push({ pathname: '/recipe-edit', params: { steps: JSON.stringify(chain) } })}
          />
        </Card>
      )}

      {onAgain && <Button title={t('run.again')} icon="refresh" kind="ghost" onPress={onAgain} />}
    </View>
  );
}
