import { Ionicons } from '@expo/vector-icons';
import { useEffect, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { isRTL } from '@/i18n/core';
import { haptic } from '@/lib/haptics';
import { radius, useTheme } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

const MIRROR: Partial<Record<string, IconName>> = {
  'arrow-back': 'arrow-forward',
  'arrow-forward': 'arrow-back',
  'chevron-back': 'chevron-forward',
  'chevron-forward': 'chevron-back',
};
/** Directional icons point the other way in right-to-left layouts. */
export const dirIcon = (name: IconName): IconName => (isRTL() ? MIRROR[name] ?? name : name);

// ---------- Typography ----------
type Variant = 'display' | 'title' | 'h2' | 'body' | 'label' | 'caption' | 'money';
const variants: Record<Variant, TextStyle> = {
  display: { fontSize: 38, fontWeight: '700', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  title: { fontSize: 28, fontWeight: '700', letterSpacing: -0.6 },
  h2: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' },
  label: { fontSize: 14, fontWeight: '600' },
  caption: { fontSize: 12.5, fontWeight: '500' },
  money: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.3 },
};

export function T({ v = 'body', color, muted, faint, style, ...rest }: TextProps & { v?: Variant; color?: string; muted?: boolean; faint?: boolean }) {
  const c = useTheme();
  return <Text {...rest} style={[variants[v], { color: color ?? (muted ? c.textMuted : faint ? c.textFaint : c.text) }, style]} />;
}

// ---------- Pressable with spring scale + haptic ----------
const APressable = Animated.createAnimatedComponent(Pressable);

export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  hapticOnPress = true,
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; scaleTo?: number; hapticOnPress?: boolean; children?: ReactNode }) {
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      {...rest}
      onPressIn={(e) => {
        s.set(withSpring(scaleTo, { damping: 20, stiffness: 400 }));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.set(withSpring(1, { damping: 15, stiffness: 300 }));
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        if (hapticOnPress) haptic.tap();
        onPress?.(e);
      }}
      style={[style, anim]}
    >
      {children}
    </APressable>
  );
}

// ---------- Card ----------
export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const c = useTheme();
  return (
    <View
      style={[
        { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: c.dark ? StyleSheet.hairlineWidth : 0, borderColor: c.border },
        padded && { padding: 16 },
        !c.dark && styles.shadow,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ---------- Buttons ----------
export function Button({
  title,
  onPress,
  icon,
  kind = 'primary',
  disabled,
  style,
  color,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  kind?: 'primary' | 'soft' | 'ghost' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  color?: string;
}) {
  const c = useTheme();
  const accent = color ?? c.primary;
  const bg = kind === 'primary' ? accent : kind === 'soft' ? c.surfaceAlt : kind === 'danger' ? c.dangerSoft : 'transparent';
  const fg = kind === 'primary' ? (color ? '#fff' : c.onPrimary) : kind === 'danger' ? c.danger : kind === 'soft' ? c.text : accent;
  return (
    <PressableScale
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : 1 }, style]}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      {icon && <Ionicons name={dirIcon(icon)} size={18} color={fg} style={{ marginEnd: 8 }} />}
      <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{title}</Text>
    </PressableScale>
  );
}

export function IconButton({ icon, onPress, size = 22, color, bg, label }: { icon: IconName; onPress: () => void; size?: number; color?: string; bg?: string; label: string }) {
  const c = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={8}
      style={{ width: size + 20, height: size + 20, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: bg ?? c.surfaceAlt }}
    >
      <Ionicons name={dirIcon(icon)} size={size} color={color ?? c.text} />
    </PressableScale>
  );
}

// ---------- Chip & segmented ----------
export function Chip({ label, active, onPress, icon, color }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName; color?: string }) {
  const c = useTheme();
  const accent = color ?? c.primary;
  return (
    <PressableScale
      onPress={onPress}
      style={[styles.chip, { backgroundColor: active ? accent : c.surfaceAlt, borderColor: active ? accent : c.border }]}
    >
      {icon && <Ionicons name={icon} size={14} color={active ? (color ? '#fff' : c.onPrimary) : c.textMuted} style={{ marginEnd: 5 }} />}
      <Text style={{ color: active ? (color ? '#fff' : c.onPrimary) : c.text, fontWeight: '600', fontSize: 13.5 }}>{label}</Text>
    </PressableScale>
  );
}

export function Segmented<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  const c = useTheme();
  return (
    <View style={[styles.seg, { backgroundColor: c.surfaceAlt }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <PressableScale key={o.value} onPress={() => onChange(o.value)} style={[styles.segItem, active && { backgroundColor: c.surface }, active && !c.dark && styles.shadowSm]}>
            <Text style={{ color: active ? c.text : c.textMuted, fontWeight: active ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// ---------- Progress ----------
export function ProgressBar({ value, color, track, height = 6 }: { value: number; color: string; track?: string; height?: number }) {
  const c = useTheme();
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withTiming(Math.max(0, Math.min(1, value)), { duration: 600 }));
  }, [value, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track ?? c.surfaceAlt, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: color }, anim]} />
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const c = useTheme();
  return (
    <View style={styles.section}>
      <T v="h2">{title}</T>
      {action && (
        <Pressable onPress={onAction} hitSlop={10}>
          <Text style={{ color: c.primary, fontWeight: '600' }}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function EmptyState({ icon, title, body, action, onAction }: { icon: IconName; title: string; body: string; action?: string; onAction?: () => void }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 32 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
        <Ionicons name={icon} size={32} color={c.primary} />
      </View>
      <T v="h2" style={{ textAlign: 'center', marginBottom: 6 }}>
        {title}
      </T>
      <T muted style={{ textAlign: 'center', lineHeight: 21 }}>
        {body}
      </T>
      {action && onAction && <Button title={action} onPress={onAction} style={{ marginTop: 18, paddingHorizontal: 22 }} />}
    </View>
  );
}

export const styles = StyleSheet.create({
  shadow: { shadowColor: '#1A2030', shadowOpacity: 0.06, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  shadowSm: { shadowColor: '#1A2030', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 52, borderRadius: radius.md, paddingHorizontal: 16 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 34, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 3 },
  segItem: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: 11 },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 10, paddingHorizontal: 2 },
});
