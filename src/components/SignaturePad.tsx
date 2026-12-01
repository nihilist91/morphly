import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useT } from '@/i18n/useT';
import { radius, useTheme } from '@/theme';
import { PressableScale, T } from './ui';

type Pt = [number, number];

/** Smooth path through the points (quadratic curves via midpoints). */
export function strokePath(pts: Pt[]): string {
  if (!pts.length) return '';
  const r = (n: number) => Math.round(n * 10) / 10;
  if (pts.length < 3) return `M ${r(pts[0][0])} ${r(pts[0][1])} ` + pts.map((p) => `L ${r(p[0])} ${r(p[1])}`).join(' ');
  let d = `M ${r(pts[0][0])} ${r(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q ${r(pts[i][0])} ${r(pts[i][1])} ${r(mx)} ${r(my)}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${r(last[0])} ${r(last[1])}`;
}

export function SignaturePad({ onChange, height = 200, color = '#1a2a6c' }: { onChange: (paths: string[], w: number, h: number) => void; height?: number; color?: string }) {
  const c = useTheme();
  const [paths, setPaths] = useState<string[]>([]);
  const [live, setLive] = useState('');
  const pts = useRef<Pt[]>([]);
  const size = useRef({ w: 300, h: height });
  const all = useRef<string[]>([]);

  // Plain responder props: handlers only touch refs when a finger moves, never during render.
  const handlers = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      pts.current = [[e.nativeEvent.locationX, e.nativeEvent.locationY]];
      setLive(strokePath(pts.current));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const { locationX: x, locationY: y } = e.nativeEvent;
      const last = pts.current[pts.current.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) > 1.5) {
        pts.current.push([x, y]);
        setLive(strokePath(pts.current));
      }
    },
    onResponderRelease: () => {
      const d = pts.current.length === 1 ? `${strokePath(pts.current)} L ${pts.current[0][0] + 0.5} ${pts.current[0][1] + 0.5}` : strokePath(pts.current);
      all.current = [...all.current, d];
      setPaths(all.current);
      setLive('');
      onChange(all.current, size.current.w, size.current.h);
    },
  };

  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  };

  return (
    <View>
      <View onLayout={onLayout} {...handlers} style={{ height, borderRadius: radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: height * 0.28, borderBottomWidth: 1, borderColor: '#d5d7de', borderStyle: 'dashed' }} />
        <Svg width="100%" height="100%" pointerEvents="none">
          {[...paths, live].filter(Boolean).map((d, i) => (
            <Path key={i} d={d} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>
      <PadClear
        onClear={() => {
          all.current = [];
          setPaths([]);
          onChange([], size.current.w, size.current.h);
        }}
        visible={paths.length > 0}
      />
    </View>
  );
}

function PadClear({ onClear, visible }: { onClear: () => void; visible: boolean }) {
  const c = useTheme();
  const t = useT();
  if (!visible) return null;
  return (
    <PressableScale onPress={onClear} hitSlop={8} style={{ position: 'absolute', top: 8, end: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5 }}>
      <Ionicons name="refresh" size={14} color={c.text} />
      <T v="caption">{t('common.clear')}</T>
    </PressableScale>
  );
}

/** Static preview of a saved signature. */
export function SignaturePreview({ paths, padW, padH, width = 140, color = '#1a2a6c' }: { paths: string[]; padW: number; padH: number; width?: number; color?: string }) {
  return (
    <Svg width={width} height={(width * padH) / padW} viewBox={`0 0 ${padW} ${padH}`}>
      {paths.map((d, i) => (
        <Path key={i} d={d} stroke={color} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** Crops the drawing to its ink (plus a small margin) so the placed signature box hugs the strokes. */
export function trimSignature(paths: string[], padW: number, padH: number): { paths: string[]; padW: number; padH: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const pair = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  for (const d of paths)
    for (const m of d.matchAll(pair)) {
      const x = +m[1];
      const y = +m[2];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  if (!Number.isFinite(minX)) return { paths, padW, padH };
  const m = 6;
  const dx = minX - m;
  const dy = minY - m;
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    paths: paths.map((d) => d.replace(pair, (_, x, y) => `${r(+x - dx)} ${r(+y - dy)}`)),
    padW: Math.max(20, maxX - minX + m * 2),
    padH: Math.max(10, maxY - minY + m * 2),
  };
}
