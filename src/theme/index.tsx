import { useColorScheme } from 'react-native';
import { useApp } from '@/store/useApp';
import { dark, light, type Palette } from './colors';

export * from './colors';

export function useTheme(): Palette {
  const system = useColorScheme();
  const mode = useApp((s) => s.settings.theme);
  const isDark = mode === 'system' ? system === 'dark' : mode === 'dark';
  return isDark ? dark : light;
}
