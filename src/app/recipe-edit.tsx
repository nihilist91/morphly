import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { Input, Label, MiniButton, Notice, OptionsForm, toast, ToolIcon, ToolRow } from '@/components/kit';
import { Button, Card, Chip, PressableScale, T } from '@/components/ui';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { recipeName } from '@/lib/recipes';
import type { Step } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { CATEGORIES, defaultOptions, recipeable, TOOL_BY_ID, TOOLS, type Category } from '@/tools/catalog';
import { firstIncompatible } from '@/tools/pipeline';
import { useTheme } from '@/theme';

const REP: Record<string, string> = { pdf: 'pdf', image: 'jpg', sheet: 'xlsx', text: 'txt', archive: 'zip', doc: 'docx' };

export default function RecipeEdit() {
  const c = useTheme();
  const t = useT();
  const params = useLocalSearchParams<{ id?: string; steps?: string }>();
  const existing = useApp((s) => s.recipes.find((r) => r.id === params.id));
  const [name, setName] = useState(existing ? recipeName(existing) : '');
  const [steps, setSteps] = useState<Step[]>(() => {
    if (existing) return existing.steps;
    try {
      return params.steps ? (JSON.parse(params.steps) as Step[]) : [];
    } catch {
      return [];
    }
  });
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(steps.length === 0);
  const [cat, setCat] = useState<Category | 'all'>('all');

  const bad = firstIncompatible(steps);
  const candidates = useMemo(() => {
    const last = steps.length ? TOOL_BY_ID[steps[steps.length - 1].toolId] : null;
    const ext = last && last.out !== 'same' ? REP[last.out] : null;
    return TOOLS.filter(recipeable)
      .filter((tool) => cat === 'all' || tool.cat === cat)
      .filter((tool) => !last || last.out === 'same' || (ext && (tool.accepts === '*' || tool.accepts.includes(ext))));
  }, [steps, cat]);

  const save = () => {
    if (!steps.length) return toast(t('recipes.needSteps'));
    if (!name.trim()) return toast(t('recipes.needName'));
    // Keep the built-in i18n name if the user didn't rename it.
    const keepKey = existing && recipeName(existing) === name.trim();
    useApp.getState().saveRecipe({ id: existing?.id, name: keepKey ? existing!.name : name.trim(), steps });
    haptic.success();
    toast(t('run.recipeSaved'));
    router.back();
  };

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    setSteps(next);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <Stack.Screen options={{ title: existing ? t('recipes.edit') : t('recipes.new') }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
        <View>
          <Label>{t('recipes.name')}</Label>
          <Input value={name} onChangeText={setName} placeholder={t('recipes.namePh')} />
        </View>

        {steps.map((s, i) => {
          const tool = TOOL_BY_ID[s.toolId];
          if (!tool) return null;
          return (
            <Card key={`${s.toolId}-${i}`} style={bad === i ? { borderWidth: 1.5, borderColor: c.danger } : undefined}>
              <PressableScale onPress={() => setOpen(open === i ? null : i)} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T v="label" faint style={{ width: 18 }}>
                  {i + 1}
                </T>
                <ToolIcon tool={tool} size={36} />
                <T v="label" style={{ flex: 1 }}>
                  {t.x(`tool.${tool.id}`)}
                </T>
                <MiniButton icon="arrow-up" label="up" onPress={() => move(i, -1)} disabled={i === 0} />
                <MiniButton icon="arrow-down" label="down" onPress={() => move(i, 1)} disabled={i === steps.length - 1} />
                <MiniButton icon="close" label={t('common.remove')} color={c.danger} onPress={() => setSteps(steps.filter((_, k) => k !== i))} />
              </PressableScale>
              {open === i && tool.options?.length ? (
                <View style={{ marginTop: 14 }}>
                  <OptionsForm
                    tool={tool}
                    values={s.opts}
                    only={(f) => f.t !== 'password'}
                    onChange={(v) => setSteps(steps.map((x, k) => (k === i ? { ...x, opts: v } : x)))}
                  />
                </View>
              ) : null}
            </Card>
          );
        })}

        {bad > 0 && <Notice tone="danger" icon="alert-circle" text={t('err.chainMismatch', { i: bad + 1 })} />}

        {adding ? (
          <Card>
            <T v="h2" style={{ marginBottom: 8 }}>
              {t('recipes.pickTool')}
            </T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
              <Chip label={t('cat.all')} active={cat === 'all'} onPress={() => setCat('all')} />
              {CATEGORIES.map((k) => (
                <Chip key={k} label={t(`cat.${k}`)} active={cat === k} onPress={() => setCat(k)} color={c.cat[k].fg} />
              ))}
            </ScrollView>
            {candidates.map((tool) => (
              <ToolRow
                key={tool.id}
                tool={tool}
                onPress={() => {
                  haptic.tap();
                  setSteps([...steps, { toolId: tool.id, opts: useApp.getState().optionsFor(tool.id) ?? defaultOptions(tool) }]);
                  setAdding(false);
                  setOpen(steps.length);
                }}
              />
            ))}
          </Card>
        ) : (
          <Button title={t('recipes.addStep')} icon="add" kind="soft" onPress={() => setAdding(true)} />
        )}
      </ScrollView>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.border }}>
        <Button title={t('common.save')} icon="checkmark" onPress={save} disabled={bad > 0} />
      </View>
    </KeyboardAvoidingView>
  );
}
