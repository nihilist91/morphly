import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { FileRow, MiniButton, Notice, ToolRow } from '@/components/kit';
import { Button, Card, EmptyState, SectionHeader, T } from '@/components/ui';
import { formatBytes, kindOf } from '@/engine/bytes';
import { useT } from '@/i18n/useT';
import { openTool } from '@/lib/nav';
import type { FileRef } from '@/lib/types';
import { pickFiles } from '@/platform/files';
import { useApp } from '@/store/useApp';
import { CATEGORIES, toolsFor } from '@/tools/catalog';
import { useTheme } from '@/theme';

export default function OpenScreen() {
  const c = useTheme();
  const t = useT();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [files, setFiles] = useState<FileRef[]>(() => useApp.getState().inbox ?? []);

  const pick = async () => {
    const f = await pickFiles('*', true);
    if (f.length) setFiles(f);
  };

  useEffect(() => {
    const had = useApp.getState().takeInbox();
    // Nothing handed over: open the system picker right away (after the screen has appeared).
    const timer = had?.length ? undefined : setTimeout(pick, 250);
    return () => clearTimeout(timer);
  }, []);

  if (!files.length)
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
        <EmptyState icon="folder-open-outline" title={t('home.openAny')} body={t('home.openAnyBody')} action={t('open.pick')} onAction={pick} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={t('home.fromLink')} icon="link" kind="soft" onPress={() => router.replace('/link')} style={{ flex: 1 }} />
          <Button title={t('home.fromCloud')} icon="cloud-outline" kind="soft" onPress={() => router.replace('/cloud')} style={{ flex: 1 }} />
        </View>
      </View>
    );

  const first = files[0];
  const mixed = new Set(files.map((f) => kindOf(f.name))).size > 1;
  // Multi-file tools get every file; single-file tools get the first.
  const tools = toolsFor(first.name).filter((tool) => files.length <= (tool.max ?? 999) || tool.max === 1);
  const byCat = CATEGORIES.map((cat) => ({ cat, tools: tools.filter((x) => x.cat === cat) })).filter((g) => g.tools.length);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}>
      {(from === 'share' || from === 'link' || from === 'cloud') && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={from === 'share' ? 'share-social' : from === 'link' ? 'link' : 'cloud'} size={14} color={c.primary} />
          <T v="caption" style={{ color: c.primary, fontWeight: '700' }}>
            {from === 'share' ? t('open.received') : from === 'link' ? t('open.fromLink') : t('open.fromCloud')}
          </T>
        </View>
      )}
      <Card>
        {files.slice(0, 8).map((f, i) => (
          <FileRow key={`${f.uri}${i}`} file={f} actions={files.length > 1 ? <MiniButton icon="close" label={t('common.remove')} onPress={() => setFiles(files.filter((_, k) => k !== i))} /> : undefined} />
        ))}
        {files.length > 8 && (
          <T v="caption" faint>
            + {files.length - 8} · {formatBytes(files.reduce((s, f) => s + f.size, 0))}
          </T>
        )}
        <Button title={t('open.pick')} icon="swap-horizontal" kind="ghost" onPress={pick} style={{ marginTop: 4, height: 40 }} />
      </Card>
      {mixed && <Notice text={t('open.mixed')} />}

      <T v="h2" style={{ marginTop: 6 }}>
        {t('open.what')}
      </T>
      {byCat.length === 0 ? (
        <Notice tone="warn" text={t('open.none')} />
      ) : (
        byCat.map((g) => (
          <View key={g.cat}>
            <SectionHeader title={t(`cat.${g.cat}`)} />
            <Card style={{ paddingVertical: 4 }}>
              {g.tools.map((tool) => (
                <ToolRow key={tool.id} tool={tool} onPress={() => openTool(tool.id, tool.max === 1 ? [first] : files)} />
              ))}
            </Card>
          </View>
        ))
      )}
    </ScrollView>
  );
}
