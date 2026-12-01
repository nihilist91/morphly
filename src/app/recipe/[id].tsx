import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { I18nManager, KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InputList } from '@/components/InputList';
import { Input, Label, Notice, ToolIcon } from '@/components/kit';
import { ResultPanel } from '@/components/ResultPanel';
import { Button, Card, ProgressBar, T } from '@/components/ui';
import { ToolError } from '@/engine/bytes';
import { useT } from '@/i18n/useT';
import { errorText } from '@/lib/errors';
import { haptic } from '@/lib/haptics';
import { recipeName } from '@/lib/recipes';
import type { FileRef } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { TOOL_BY_ID } from '@/tools/catalog';
import { runSteps } from '@/tools/pipeline';
import type { RunResult } from '@/tools/runners';
import { radius, useTheme } from '@/theme';

export default function RecipeRun() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const recipe = useApp((s) => s.recipes.find((r) => r.id === id));
  const [files, setFiles] = useState<FileRef[]>([]);
  const [passwords, setPasswords] = useState<Record<number, string>>({});
  const [inputPw, setInputPw] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const [running, setRunning] = useState(false);
  const [stepState, setStepState] = useState({ i: 0, p: 0, label: '' });
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!recipe) return null;
  const first = TOOL_BY_ID[recipe.steps[0]?.toolId];
  if (!first) return null;
  // Password fields are never saved in recipes: ask for them here.
  const pwSteps = recipe.steps.map((s, i) => ({ s, i })).filter(({ s }) => TOOL_BY_ID[s.toolId]?.options?.some((f) => f.t === 'password'));

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await runSteps(recipe.steps, files, { passwords, inputPassword: inputPw || undefined, onStep: (i, p, label) => setStepState({ i, p, label: label ?? '' }) });
      const { addHistory, bumpRecipe } = useApp.getState();
      bumpRecipe(recipe.id);
      addHistory({ toolId: `recipe:${recipe.id}`, title: recipeName(recipe), inputs: files.map((f) => ({ name: f.name, size: f.size })), outputs: res.outputs, note: res.text ?? null });
      useApp.getState().resetChain();
      setResult(res);
      haptic.success();
    } catch (e) {
      haptic.warn();
      if (e instanceof ToolError && e.code === 'needsPassword') setNeedPw(true);
      const step = (e as { step?: number }).step;
      setError(step ? t('err.chainMismatch', { i: step }) : errorText(e));
    } finally {
      setRunning(false);
    }
  };

  const total = recipe.steps.length;
  const overall = (stepState.i + stepState.p) / total;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: recipeName(recipe) }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 140 + insets.bottom }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {recipe.steps.map((s, i) => {
            const tool = TOOL_BY_ID[s.toolId];
            const doneStep = result || (running && i < stepState.i);
            const active = running && i === stepState.i;
            return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {i > 0 && <Ionicons name="arrow-forward" size={14} color={c.textFaint} style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} />}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    borderRadius: radius.pill,
                    paddingStart: 4,
                    paddingEnd: 10,
                    paddingVertical: 4,
                    backgroundColor: doneStep ? c.successSoft : active ? c.primarySoft : c.surfaceAlt,
                  }}
                >
                  {tool && <ToolIcon tool={tool} size={22} />}
                  <T v="caption" style={{ fontWeight: '600', color: doneStep ? c.success : c.text }}>
                    {tool ? t.x(`tool.${tool.id}`) : s.toolId}
                  </T>
                  {doneStep ? <Ionicons name="checkmark" size={13} color={c.success} /> : null}
                </View>
              </View>
            );
          })}
        </View>

        {result ? (
          <ResultPanel
            result={result}
            showContinue={false}
            onAgain={() => {
              setResult(null);
              setFiles([]);
            }}
          />
        ) : (
          <>
            <Card>
              <T v="h2" style={{ marginBottom: 8 }}>
                {t('run.inputs')}
              </T>
              <InputList tool={first} files={files} onChange={setFiles} />
            </Card>
            {pwSteps.length > 0 && (
              <Card style={{ gap: 12 }}>
                {pwSteps.map(({ s, i }) => (
                  <View key={i}>
                    <Label>{t('recipes.passwordFor', { tool: t.x(`tool.${s.toolId}`) })}</Label>
                    <Input value={passwords[i] ?? ''} onChangeText={(v) => setPasswords({ ...passwords, [i]: v })} secureTextEntry autoCapitalize="none" />
                  </View>
                ))}
              </Card>
            )}
            {needPw && (
              <Card style={{ gap: 10 }}>
                <T v="h2">{t('run.passwordTitle')}</T>
                <Input value={inputPw} onChangeText={setInputPw} placeholder={t('run.passwordPh')} secureTextEntry autoFocus />
              </Card>
            )}
            {error && <Notice tone="danger" icon="alert-circle" text={error} />}
          </>
        )}
      </ScrollView>
      {!result && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 16 + insets.bottom, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border }}>
          {running ? (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="label">{t('recipes.stepOf', { i: stepState.i + 1, n: total, tool: t.x(`tool.${recipe.steps[stepState.i]?.toolId}`) })}</T>
                <T v="caption" muted numberOfLines={1} style={{ maxWidth: '40%' }}>
                  {stepState.label}
                </T>
              </View>
              <ProgressBar value={Math.max(0.04, overall)} color={c.primary} />
            </View>
          ) : (
            <Button title={t('recipes.run')} icon="play" onPress={run} disabled={files.length < Math.max(1, first.min)} />
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
