import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, I18nManager, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ToolIcon } from '@/components/kit';
import { Button, Card, EmptyState, IconButton, PressableScale, T } from '@/components/ui';
import { recipeName } from '@/lib/recipes';
import { useT } from '@/i18n/useT';
import type { Recipe } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { TOOL_BY_ID } from '@/tools/catalog';
import { radius, useTheme } from '@/theme';

function RecipeCard({ r }: { r: Recipe }) {
  const c = useTheme();
  const t = useT();
  const del = useApp((s) => s.deleteRecipe);
  const first = TOOL_BY_ID[r.steps[0]?.toolId];
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T v="h2" style={{ fontSize: 17 }}>
            {recipeName(r)}
          </T>
          <T v="caption" faint style={{ marginTop: 2 }}>
            {t('recipes.steps', { n: r.steps.length })}
            {r.uses ? ` · ${t('recipes.used', { n: r.uses })}` : ''}
          </T>
        </View>
        <IconButton icon="create-outline" size={18} label={t('recipes.edit')} onPress={() => router.push({ pathname: '/recipe-edit', params: { id: r.id } })} />
        <IconButton
          icon="trash-outline"
          size={18}
          color={c.danger}
          label={t('common.delete')}
          onPress={() =>
            Alert.alert(t('recipes.deleteConfirm', { name: recipeName(r) }), undefined, [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('common.delete'), style: 'destructive', onPress: () => del(r.id) },
            ])
          }
        />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 12 }}>
        {r.steps.map((s, i) => {
          const tool = TOOL_BY_ID[s.toolId];
          if (!tool) return null;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {i > 0 && <Ionicons name="arrow-forward" size={14} color={c.textFaint} style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} />}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surfaceAlt, borderRadius: radius.pill, paddingStart: 4, paddingEnd: 10, paddingVertical: 4 }}>
                <ToolIcon tool={tool} size={22} />
                <T v="caption" style={{ fontWeight: '600' }}>
                  {t.x(`tool.${tool.id}`)}
                </T>
              </View>
            </View>
          );
        })}
      </View>
      <Button
        title={t('recipes.run')}
        icon="play"
        onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } })}
        style={{ marginTop: 14, height: 46 }}
        color={first ? c.cat[first.cat].fg : undefined}
      />
    </Card>
  );
}

export default function RecipesScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const recipes = useApp((s) => s.recipes);
  return (
    <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <T v="title">{t('recipes.title')}</T>
          <T muted>{t('recipes.subtitle')}</T>
        </View>
        <PressableScale
          onPress={() => router.push('/recipe-edit')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.primary, paddingHorizontal: 14, height: 40, borderRadius: radius.pill }}
        >
          <Ionicons name="add" size={18} color={c.onPrimary} />
          <T v="label" style={{ color: c.onPrimary }}>
            {t('common.new')}
          </T>
        </PressableScale>
      </View>
      {recipes.length === 0 ? (
        <EmptyState icon="flask-outline" title={t('recipes.empty')} body={t('recipes.emptyBody')} action={t('recipes.new')} onAction={() => router.push('/recipe-edit')} />
      ) : (
        recipes.map((r) => <RecipeCard key={r.id} r={r} />)
      )}
    </ScrollView>
  );
}
