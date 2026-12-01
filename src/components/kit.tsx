// Morphly building blocks on top of ui.tsx: tool tiles, file rows, option forms, inputs.
import { Ionicons } from '@expo/vector-icons';
import { Alert, I18nManager, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, ToastAndroid, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { formatBytes, kindOf, type Kind } from '@/engine/bytes';
import { tx } from '@/i18n/core';
import { useT } from '@/i18n/useT';
import type { FileRef } from '@/lib/types';
import { visibleFields, type Field, type OptValues, type ToolDef } from '@/tools/catalog';
import { radius, useTheme } from '@/theme';
import { Chip, PressableScale, T, type IconName } from './ui';

export function toast(msg: string) {
  if (Platform.OS === 'android') ToastAndroid.show(msg, ToastAndroid.SHORT);
  else Alert.alert(msg);
}

export function ToolIcon({ tool, size = 44 }: { tool: Pick<ToolDef, 'icon' | 'cat'>; size?: number }) {
  const c = useTheme();
  const col = c.cat[tool.cat];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: col.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={tool.icon as IconName} size={size * 0.5} color={col.fg} />
    </View>
  );
}

export function Badge({ kind }: { kind: NonNullable<ToolDef['badge']> }) {
  const c = useTheme();
  const t = useT();
  const map = {
    popular: { label: t('common.popular'), fg: c.accent, bg: c.dark ? '#3A221C' : '#FFEDE8' },
    new: { label: t('common.new'), fg: c.success, bg: c.successSoft },
    pro: { label: t('common.pro'), fg: c.primary, bg: c.primarySoft },
  }[kind];
  return (
    <View style={{ backgroundColor: map.bg, paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: radius.pill }}>
      <Text style={{ color: map.fg, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 }}>{map.label.toUpperCase()}</Text>
    </View>
  );
}

export function ToolCard({ tool, onPress, onLongPress, pinned, style }: { tool: ToolDef; onPress: () => void; onLongPress?: () => void; pinned?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useTheme();
  const t = useT();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityLabel={t.x(`tool.${tool.id}`)}
      style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 14, borderWidth: c.dark ? StyleSheet.hairlineWidth : 0, borderColor: c.border, minHeight: 128 }, !c.dark && s.shadow, style]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <ToolIcon tool={tool} size={42} />
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          {pinned && <Ionicons name="pin" size={14} color={c.textFaint} />}
          {tool.badge && <Badge kind={tool.badge} />}
        </View>
      </View>
      <T v="label" style={{ marginTop: 10, fontSize: 15 }} numberOfLines={1}>
        {t.x(`tool.${tool.id}`)}
      </T>
      <T v="caption" muted numberOfLines={2} style={{ marginTop: 3, lineHeight: 17 }}>
        {t.x(`tool.${tool.id}.d`)}
      </T>
    </PressableScale>
  );
}

export function ToolRow({ tool, onPress, right }: { tool: ToolDef; onPress: () => void; right?: React.ReactNode }) {
  const c = useTheme();
  const t = useT();
  return (
    <PressableScale onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 }}>
      <ToolIcon tool={tool} size={38} />
      <View style={{ flex: 1 }}>
        <T v="label">{t.x(`tool.${tool.id}`)}</T>
        <T v="caption" muted numberOfLines={1}>
          {t.x(`tool.${tool.id}.d`)}
        </T>
      </View>
      {right ?? <Ionicons name="chevron-forward" size={18} color={c.textFaint} style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} />}
    </PressableScale>
  );
}

const KIND_ICON: Record<Kind, IconName> = {
  pdf: 'document-text',
  image: 'image',
  sheet: 'grid',
  doc: 'document',
  text: 'reader',
  archive: 'archive',
  other: 'document-outline',
};
const KIND_CAT = { pdf: 'pdf', image: 'image', sheet: 'data', doc: 'docs', text: 'docs', archive: 'archive', other: 'utils' } as const;

export function FileIcon({ name, size = 36 }: { name: string; size?: number }) {
  const c = useTheme();
  const k = kindOf(name);
  const col = c.cat[KIND_CAT[k]];
  return (
    <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: col.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={KIND_ICON[k]} size={size * 0.5} color={col.fg} />
    </View>
  );
}

export function FileRow({ file, sub, actions }: { file: Pick<FileRef, 'name' | 'size'>; sub?: string; actions?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <FileIcon name={file.name} />
      <View style={{ flex: 1 }}>
        <T v="label" numberOfLines={1} style={{ fontSize: 14 }}>
          {file.name}
        </T>
        <T v="caption" faint>
          {sub ?? formatBytes(file.size)}
        </T>
      </View>
      {actions}
    </View>
  );
}

export function MiniButton({ icon, onPress, label, color, disabled }: { icon: IconName; onPress: () => void; label: string; color?: string; disabled?: boolean }) {
  const c = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      hitSlop={6}
      style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceAlt, opacity: disabled ? 0.35 : 1 }}
    >
      <Ionicons name={icon} size={17} color={color ?? c.text} />
    </PressableScale>
  );
}

export function Input({ style, ...rest }: TextInputProps) {
  const c = useTheme();
  return (
    <TextInput
      placeholderTextColor={c.textFaint}
      {...rest}
      style={[{ backgroundColor: c.surfaceAlt, color: c.text, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15.5, textAlign: I18nManager.isRTL ? 'right' : 'left' }, style]}
    />
  );
}

export function Label({ children, hint }: { children: string; hint?: string }) {
  return (
    <View style={{ marginBottom: 8 }}>
      <T v="label" muted style={{ fontSize: 13 }}>
        {children}
      </T>
      {hint ? (
        <T v="caption" faint style={{ marginTop: 2 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function ChoiceRow<V extends string>({ value, choices, onChange, color }: { value: V; choices: { v: V; l: string }[]; onChange: (v: V) => void; color?: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingEnd: 8 }}>
      {choices.map((ch) => (
        <Chip key={ch.v} label={ch.l} active={ch.v === value} onPress={() => onChange(ch.v)} color={color} />
      ))}
    </ScrollView>
  );
}

export function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useTheme();
  return (
    <PressableScale onPress={() => onChange(!value)} scaleTo={0.99} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, gap: 12 }}>
      <T style={{ flex: 1 }}>{label}</T>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: c.primary, false: c.border }} thumbColor={c.dark ? '#fff' : '#fff'} />
    </PressableScale>
  );
}

/** Renders a tool's option schema; hidden fields follow their `when` conditions. */
export function OptionsForm({ tool, values, onChange, only }: { tool: ToolDef; values: OptValues; onChange: (v: OptValues) => void; only?: (f: Field) => boolean }) {
  const set = (k: string, v: string | boolean) => onChange({ ...values, [k]: v });
  const fields = visibleFields(tool, values).filter((f) => !only || only(f));
  return (
    <View style={{ gap: 18 }}>
      {fields.map((f) => {
        const hint = f.hint ? tx(f.hint) : undefined;
        if (f.t === 'toggle') return <ToggleRow key={f.k} label={tx(f.l)} value={!!values[f.k]} onChange={(v) => set(f.k, v)} />;
        if (f.t === 'select')
          return (
            <View key={f.k}>
              <Label hint={hint}>{tx(f.l)}</Label>
              <ChoiceRow value={String(values[f.k])} choices={f.c.map((ch) => ({ v: ch.v, l: tx(ch.l) }))} onChange={(v) => set(f.k, v)} />
            </View>
          );
        return (
          <View key={f.k}>
            <Label hint={hint}>{tx(f.l)}</Label>
            <Input
              value={String(values[f.k] ?? '')}
              onChangeText={(v) => set(f.k, v)}
              placeholder={'ph' in f ? f.ph : undefined}
              secureTextEntry={f.t === 'password'}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType={f.t === 'number' ? 'number-pad' : 'default'}
              multiline={f.t === 'multiline'}
            />
          </View>
        );
      })}
    </View>
  );
}

export function Notice({ icon = 'information-circle', text, tone = 'info' }: { icon?: IconName; text: string; tone?: 'info' | 'warn' | 'danger' | 'success' }) {
  const c = useTheme();
  const map = { info: [c.primary, c.primarySoft], warn: [c.warn, c.warnSoft], danger: [c.danger, c.dangerSoft], success: [c.success, c.successSoft] }[tone];
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: map[1], borderRadius: radius.md, padding: 12 }}>
      <Ionicons name={icon} size={18} color={map[0]} style={{ marginTop: 1 }} />
      <T style={{ flex: 1, color: map[0], lineHeight: 20 }}>{text}</T>
    </View>
  );
}

const s = StyleSheet.create({
  shadow: { shadowColor: '#1A1530', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
});
