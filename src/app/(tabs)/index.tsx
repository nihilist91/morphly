import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast, ToolCard } from '@/components/kit';
import { Chip, PressableScale, SectionHeader, T } from '@/components/ui';
import { en } from '@/i18n/en';
import { tx } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import { haptic } from '@/lib/haptics';
import { openTool } from '@/lib/nav';
import { useApp } from '@/store/useApp';
import { CATEGORIES, TOOL_BY_ID, TOOLS, type Category, type ToolDef } from '@/tools/catalog';
import { radius, useTheme } from '@/theme';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ًͯ-ٟ]/g, '');

function Grid({ tools, favorites, onLong }: { tools: ToolDef[]; favorites: string[]; onLong: (id: string) => void }) {
  return (
    <View style={styles.grid}>
      {tools.map((tool) => (
        <ToolCard key={tool.id} tool={tool} pinned={favorites.includes(tool.id)} onPress={() => openTool(tool.id)} onLongPress={() => onLong(tool.id)} style={styles.cell} />
      ))}
    </View>
  );
}

export default function ToolsScreen() {
  const c = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const favorites = useApp((s) => s.favorites);
  const toolPrefs = useApp((s) => s.toolPrefs);
  const toggleFavorite = useApp((s) => s.toggleFavorite);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Category | 'all'>('all');

  const onLong = (id: string) => {
    haptic.medium();
    const was = useApp.getState().favorites.includes(id);
    toggleFavorite(id);
    toast(t(was ? 'home.unpinned' : 'home.pinned'));
  };

  const results = useMemo(() => {
    const needle = norm(q.trim());
    return TOOLS.filter((tool) => cat === 'all' || tool.cat === cat).filter((tool) => {
      if (!needle) return true;
      const hay = norm([tx(`tool.${tool.id}`), tx(`tool.${tool.id}.d`), en[`tool.${tool.id}` as keyof typeof en] ?? '', tool.keywords ?? '', Array.isArray(tool.accepts) ? tool.accepts.join(' ') : ''].join(' '));
      return needle.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [q, cat, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const recent = useMemo(
    () =>
      Object.entries(toolPrefs)
        .filter(([id, p]) => p.lastUsed && TOOL_BY_ID[id] && !favorites.includes(id))
        .sort((a, b) => (b[1].lastUsed ?? 0) - (a[1].lastUsed ?? 0))
        .slice(0, 4)
        .map(([id]) => TOOL_BY_ID[id]),
    [toolPrefs, favorites],
  );
  const pinned = favorites.map((id) => TOOL_BY_ID[id]).filter(Boolean);
  const browsing = !q.trim() && cat === 'all';

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      {/* header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[styles.logo, { backgroundColor: c.primary }]}>
          <Ionicons name="shuffle" size={24} color={c.onPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="title">{t('home.title')}</T>
          <T muted style={{ marginTop: -2 }}>
            {t('home.tagline')}
          </T>
        </View>
      </View>
      <View style={[styles.privacy, { backgroundColor: c.successSoft }]}>
        <Ionicons name="shield-checkmark" size={14} color={c.success} />
        <T v="caption" style={{ color: c.success, fontWeight: '700' }}>
          {t('home.private')}
        </T>
      </View>

      {/* open any file */}
      <PressableScale onPress={() => router.push('/open')} style={[styles.hero, { backgroundColor: c.primary }]}>
        <View style={{ flex: 1 }}>
          <T v="h2" style={{ color: c.onPrimary, fontSize: 20 }}>
            {t('home.openAny')}
          </T>
          <T style={{ color: c.onPrimary, opacity: 0.85, marginTop: 4, lineHeight: 20 }}>{t('home.openAnyBody')}</T>
        </View>
        <View style={[styles.heroIcon, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
          <Ionicons name="folder-open" size={28} color={c.onPrimary} />
        </View>
      </PressableScale>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <PressableScale onPress={() => router.push('/link')} style={[styles.quick, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="link" size={18} color={c.primary} />
          <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {t('home.fromLink')}
          </T>
        </PressableScale>
        <PressableScale onPress={() => router.push('/cloud')} style={[styles.quick, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="cloud-outline" size={18} color={c.primary} />
          <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {t('home.fromCloud')}
          </T>
        </PressableScale>
      </View>

      {/* search */}
      <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="search" size={18} color={c.textFaint} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('home.search', { n: TOOLS.length })}
          placeholderTextColor={c.textFaint}
          style={{ flex: 1, color: c.text, fontSize: 15.5, paddingVertical: 12 }}
          returnKeyType="search"
        />
        {!!q && (
          <PressableScale onPress={() => setQ('')} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={c.textFaint} />
          </PressableScale>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 12 }} style={{ marginHorizontal: -16 }}>
        <View style={{ width: 8 }} />
        <Chip label={t('cat.all')} active={cat === 'all'} onPress={() => setCat('all')} />
        {CATEGORIES.map((k) => (
          <Chip key={k} label={t(`cat.${k}`)} active={cat === k} onPress={() => setCat(k)} color={c.cat[k].fg} />
        ))}
        <View style={{ width: 8 }} />
      </ScrollView>

      {browsing ? (
        <>
          {pinned.length > 0 && (
            <>
              <SectionHeader title={t('home.favorites')} />
              <Grid tools={pinned} favorites={favorites} onLong={onLong} />
            </>
          )}
          {recent.length > 0 && (
            <>
              <SectionHeader title={t('home.recent')} />
              <Grid tools={recent} favorites={favorites} onLong={onLong} />
            </>
          )}
          {CATEGORIES.map((k) => (
            <View key={k}>
              <SectionHeader title={t(`cat.${k}`)} />
              <Grid tools={TOOLS.filter((tool) => tool.cat === k)} favorites={favorites} onLong={onLong} />
            </View>
          ))}
          <T v="caption" faint style={{ textAlign: 'center', marginTop: 20 }}>
            {t('home.pinHint')}
          </T>
        </>
      ) : results.length ? (
        <Grid tools={results} favorites={favorites} onLong={onLong} />
      ) : (
        <T muted style={{ textAlign: 'center', marginTop: 40 }}>
          {t('home.noResults', { q })}
        </T>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  logo: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, marginTop: 12 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.xl, padding: 18, marginTop: 16 },
  quick: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10 },
  heroIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: radius.md, paddingHorizontal: 14, marginTop: 16, borderWidth: StyleSheet.hairlineWidth },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  cell: { width: '48.5%' },
});
