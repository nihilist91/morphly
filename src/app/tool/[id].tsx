import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { acceptFiles, InputList } from '@/components/InputList';
import { Input, Notice, OptionsForm, ToolIcon } from '@/components/kit';
import { ResultPanel } from '@/components/ResultPanel';
import { Button, Card, ProgressBar, T } from '@/components/ui';
import { ToolError } from '@/engine/bytes';
import { errorText } from '@/lib/errors';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import type { FileRef } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { acceptsFile, TOOL_BY_ID, type OptValues } from '@/tools/catalog';
import { renameOpts, runTool, type RunResult } from '@/tools/runners';
import { renamePlan } from '@/engine/rename';
import { useTheme } from '@/theme';

type Phase = 'edit' | 'running' | 'done';

export default function ToolScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tool = TOOL_BY_ID[id];
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const optionsFor = useApp((s) => s.optionsFor);
  // Files handed over (open-any-file, "continue with…", history) arrive through the store's inbox.
  const [files, setFiles] = useState<FileRef[]>(() => {
    const inbox = useApp.getState().inbox ?? [];
    return tool ? inbox.filter((f) => acceptsFile(tool, f.name)).slice(0, tool.max ?? 999) : [];
  });
  const [opts, setOpts] = useState<OptValues>(() => optionsFor(id));
  const [phase, setPhase] = useState<Phase>('edit');
  const [progress, setProgress] = useState({ p: 0, label: '' });
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needPw, setNeedPw] = useState(false);
  const [password, setPassword] = useState('');
  // Keep the chain only when we came from "continue with" (openTool keeps it then).
  const [fromChain, setFromChain] = useState(() => !!useApp.getState().inbox?.length && useApp.getState().chain.length > 0);

  useEffect(() => {
    const inbox = useApp.getState().takeInbox();
    if (inbox?.length && tool) acceptFiles(tool, inbox, t); // toasts about skipped files
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!tool) return <T style={{ padding: 20 }}>{t('err.unknownTool')}</T>;

  const enough = files.length >= Math.max(1, tool.min);
  const run = async (pw?: string) => {
    setError(null);
    setPhase('running');
    setProgress({ p: 0, label: '' });
    try {
      const res = await runTool(tool.id, { inputs: files, opts, password: pw || undefined, progress: (p, label) => setProgress({ p, label: label ?? '' }) });
      const { rememberUse, addHistory, pushChain } = useApp.getState();
      rememberUse(tool.id, opts);
      addHistory({ toolId: tool.id, title: t.x(`tool.${tool.id}`), inputs: files.map((f) => ({ name: f.name, size: f.size })), outputs: res.outputs, note: res.text ?? null });
      if (!fromChain) useApp.getState().resetChain();
      pushChain({ toolId: tool.id, opts: Object.fromEntries(Object.entries(opts).filter(([k]) => !/password/i.test(k))) });
      setNeedPw(false);
      setResult(res);
      setPhase('done');
      haptic.success();
    } catch (e) {
      haptic.warn();
      const code = e instanceof ToolError ? e.code : '';
      if (code === 'needsPassword' || (code === 'wrongPassword' && pw)) setNeedPw(true);
      setError(errorText(e));
      setPhase('edit');
    }
  };

  const reset = () => {
    setFiles([]);
    setResult(null);
    setError(null);
    setPhase('edit');
    useApp.getState().resetChain();
    setFromChain(false);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: t.x(`tool.${tool.id}`) }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 + insets.bottom, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <ToolIcon tool={tool} size={52} />
          <T muted style={{ flex: 1, lineHeight: 21 }}>
            {t.x(`tool.${tool.id}.d`)}
          </T>
        </View>

        {phase === 'done' && result ? (
          <ResultPanel result={result} toolId={tool.id} onAgain={reset} />
        ) : (
          <>
            <Card>
              <T v="h2" style={{ marginBottom: 8 }}>
                {t('run.inputs')}
              </T>
              <InputList tool={tool} files={files} onChange={setFiles} labels={tool.id === 'pdf-duplex' ? [t('run.duplexA'), t('run.duplexB')] : undefined} />
              {files.length > 0 && files.length < tool.min && (
                <T v="caption" style={{ color: c.warn, marginTop: 8 }}>
                  {t('run.needMore', { n: tool.min })}
                </T>
              )}
            </Card>

            {tool.options?.length ? (
              <Card>
                <T v="h2" style={{ marginBottom: 14 }}>
                  {t('run.options')}
                </T>
                <OptionsForm tool={tool} values={opts} onChange={setOpts} />
                {tool.id === 'rename' && files.length > 0 && (
                  <View style={{ marginTop: 16, gap: 4 }}>
                    <T v="label" muted style={{ fontSize: 13 }}>
                      {t('run.preview')}
                    </T>
                    {renamePlan(
                      files.slice(0, 8).map((f) => f.name),
                      renameOpts(opts),
                    ).map((n, i) => (
                      <T key={i} v="caption" numberOfLines={1}>
                        <T v="caption" faint>
                          {files[i].name} →{' '}
                        </T>
                        {n}
                      </T>
                    ))}
                    {files.length > 8 && (
                      <T v="caption" faint>
                        + {files.length - 8}
                      </T>
                    )}
                  </View>
                )}
              </Card>
            ) : null}

            {needPw && (
              <Card style={{ gap: 10 }}>
                <T v="h2">{t('run.passwordTitle')}</T>
                <T muted>{t('run.passwordBody')}</T>
                <Input value={password} onChangeText={setPassword} placeholder={t('run.passwordPh')} secureTextEntry autoFocus onSubmitEditing={() => run(password)} />
                <Button title={t('run.unlockRun')} icon="lock-open-outline" onPress={() => run(password)} disabled={!password} />
              </Card>
            )}

            {error && !needPw && <Notice tone="danger" icon="alert-circle" text={error} />}
            {error && needPw && password ? <Notice tone="danger" icon="alert-circle" text={error} /> : null}
          </>
        )}
      </ScrollView>

      {phase !== 'done' && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 16 + insets.bottom, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border, gap: 10 }}>
          {phase === 'running' ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="label">{t('run.working')}</T>
                <T v="caption" muted numberOfLines={1} style={{ maxWidth: '65%' }}>
                  {progress.label || `${Math.round(progress.p * 100)}%`}
                </T>
              </View>
              <ProgressBar value={Math.max(0.04, progress.p)} color={c.cat[tool.cat].fg} />
            </View>
          ) : (
            <Button title={t.x(`tool.${tool.id}`)} icon="flash" onPress={() => run(needPw ? password : undefined)} disabled={!enough} color={c.cat[tool.cat].fg} />
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
