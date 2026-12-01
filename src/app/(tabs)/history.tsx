import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Alert, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileRow, MiniButton, toast, ToolIcon } from '@/components/kit';
import { saveFilesFlow } from '@/components/ResultPanel';
import { Button, Card, EmptyState, PressableScale, T } from '@/components/ui';
import { formatBytes, kindOf } from '@/engine/bytes';
import { getLang } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import { openTool } from '@/lib/nav';
import type { HistoryItem } from '@/lib/types';
import { cleanOutputs, deleteJobOf, exists, openFile, shareFiles, storageUsed } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { chainTargets, TOOL_BY_ID } from '@/tools/catalog';
import { radius, useTheme } from '@/theme';

const DAY = 86400_000;
const startOfDay = (ts: number) => new Date(new Date(ts).toDateString()).getTime();
const time = (ts: number) => new Date(ts).toLocaleTimeString(getLang() === 'ar' ? 'ar-MA' : getLang(), { hour: '2-digit', minute: '2-digit' });

function Item({ h }: { h: HistoryItem }) {
  const c = useTheme();
  const t = useT();
  const remove = useApp((s) => s.removeHistory);
  const [open, setOpen] = useState(false);
  const recipe = h.toolId.startsWith('recipe:');
  const tool = TOOL_BY_ID[recipe ? '' : h.toolId];
  const live = h.outputs.filter(exists);
  const gone = h.outputs.length > 0 && live.length === 0;
  const next = live.length ? chainTargets(kindOf(live[0].name), h.toolId).slice(0, 4) : [];
  return (
    <Card padded={false} style={{ marginBottom: 10, overflow: 'hidden' }}>
      <PressableScale onPress={() => setOpen(!open)} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
        {tool ? (
          <ToolIcon tool={tool} size={40} />
        ) : (
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="flask" size={20} color={c.primary} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <T v="label" numberOfLines={1}>
            {h.title}
          </T>
          <T v="caption" faint numberOfLines={1}>
            {time(h.createdAt)} · {h.inputs[0]?.name ?? ''}
            {h.inputs.length > 1 ? ` +${h.inputs.length - 1}` : ''}
            {gone ? ` · ${t('history.gone')}` : live.length ? ` → ${live.length === 1 ? formatBytes(live[0].size) : t('common.files', { n: live.length })}` : ''}
          </T>
        </View>
        {live.length > 0 && <MiniButton icon="share-social-outline" label={t('common.share')} onPress={() => shareFiles(live, h.title)} />}
      </PressableScale>
      {open && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: c.border }}>
          {h.note ? (
            <T selectable style={{ fontFamily: 'monospace', fontSize: 12, marginTop: 10 }}>
              {h.note}
            </T>
          ) : null}
          {live.map((f) => (
            <FileRow key={f.uri} file={f} actions={<MiniButton icon="eye-outline" label={t('common.open')} onPress={() => openFile(f)} />} />
          ))}
          {live.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Button title={t('common.save')} icon="download-outline" kind="soft" onPress={() => saveFilesFlow(live, t)} style={{ flex: 1, height: 42 }} />
              <Button
                title={t('common.delete')}
                icon="trash-outline"
                kind="danger"
                onPress={() => {
                  deleteJobOf(h.outputs);
                  remove(h.id);
                }}
                style={{ flex: 1, height: 42 }}
              />
            </View>
          )}
          {next.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {next.map((n) => (
                <PressableScale
                  key={n.id}
                  onPress={() => openTool(n.id, live)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surfaceAlt, borderRadius: radius.pill, paddingStart: 4, paddingEnd: 10, paddingVertical: 4 }}
                >
                  <ToolIcon tool={n} size={22} />
                  <T v="caption" style={{ fontWeight: '600' }}>
                    {t.x(`tool.${n.id}`)}
                  </T>
                </PressableScale>
              ))}
            </View>
          )}
          {gone && (
            <Button title={t('common.delete')} kind="ghost" onPress={() => remove(h.id)} style={{ height: 40, marginTop: 6 }} />
          )}
        </View>
      )}
    </Card>
  );
}

export default function HistoryScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const history = useApp((s) => s.history);
  const clear = useApp((s) => s.clearHistory);
  const [, force] = useState(0);
  const [now] = useState(() => Date.now());

  const sections = useMemo(() => {
    const today = startOfDay(now);
    const groups = new Map<number, HistoryItem[]>();
    for (const h of history) {
      const d = startOfDay(h.createdAt);
      groups.set(d, [...(groups.get(d) ?? []), h]);
    }
    return [...groups.entries()].map(([d, data]) => ({
      title: d === today ? t('history.today') : d === today - DAY ? t('history.yesterday') : new Date(d).toLocaleDateString(getLang() === 'ar' ? 'ar-MA' : getLang(), { weekday: 'long', day: 'numeric', month: 'long' }),
      data,
    }));
  }, [history, t, now]);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(h) => h.id}
      contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 40 }}
      ListHeaderComponent={
        <View style={{ marginBottom: 6 }}>
          <T v="title">{t('history.title')}</T>
          <T muted>{t('history.storage', { size: formatBytes(storageUsed()) })}</T>
        </View>
      }
      renderSectionHeader={({ section }) => (
        <T v="label" muted style={{ marginTop: 18, marginBottom: 8, backgroundColor: c.bg }}>
          {section.title}
        </T>
      )}
      renderItem={({ item }) => <Item h={item} />}
      ListEmptyComponent={<EmptyState icon="time-outline" title={t('history.empty')} body={t('history.emptyBody')} />}
      ListFooterComponent={
        history.length ? (
          <Button
            title={t('history.clear')}
            icon="trash-outline"
            kind="danger"
            style={{ marginTop: 20 }}
            onPress={() =>
              Alert.alert(t('history.clearConfirm'), t('common.cannotUndo'), [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('common.delete'),
                  style: 'destructive',
                  onPress: () => {
                    const freed = cleanOutputs(0);
                    clear();
                    force((n) => n + 1);
                    toast(t('settings.cleaned', { size: formatBytes(freed) }));
                  },
                },
              ])
            }
          />
        ) : undefined
      }
      stickySectionHeadersEnabled={false}
    />
  );
}
