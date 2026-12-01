import type { Category } from '@/tools/catalog';

export interface Palette {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  elevated: string;
  border: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  accent: string;
  success: string;
  successSoft: string;
  warn: string;
  warnSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
  cat: Record<Category, { fg: string; bg: string }>;
}

export const light: Palette = {
  dark: false,
  bg: '#F4F4F8',
  surface: '#FFFFFF',
  surfaceAlt: '#ECECF3',
  elevated: '#FFFFFF',
  border: '#E1E1EA',
  text: '#101018',
  textMuted: '#5D5F6E',
  textFaint: '#9A9CAB',
  primary: '#5B3DF5',
  onPrimary: '#FFFFFF',
  primarySoft: '#ECE8FF',
  accent: '#FF6B4A',
  success: '#11906A',
  successSoft: '#DEF5EC',
  warn: '#C4850F',
  warnSoft: '#FBF0D9',
  danger: '#D93A3A',
  dangerSoft: '#FCE6E6',
  overlay: 'rgba(16,16,24,0.45)',
  cat: {
    pdf: { fg: '#E0433D', bg: '#FDE9E8' },
    image: { fg: '#1C7CF0', bg: '#E3F0FF' },
    data: { fg: '#0E9A6B', bg: '#DDF5EC' },
    docs: { fg: '#6C47F0', bg: '#EDE8FF' },
    archive: { fg: '#C98112', bg: '#FCF0D8' },
    utils: { fg: '#D9367F', bg: '#FCE5F0' },
  },
};

export const dark: Palette = {
  dark: true,
  bg: '#0B0B10',
  surface: '#15151D',
  surfaceAlt: '#1E1E28',
  elevated: '#1B1B24',
  border: '#272733',
  text: '#F2F2F7',
  textMuted: '#A0A1B0',
  textFaint: '#666879',
  primary: '#9C88FF',
  onPrimary: '#0B0B10',
  primarySoft: '#252046',
  accent: '#FF8A70',
  success: '#43D3A4',
  successSoft: '#10302A',
  warn: '#F2B850',
  warnSoft: '#3A2E15',
  danger: '#FF6B6B',
  dangerSoft: '#3A1D1D',
  overlay: 'rgba(0,0,0,0.6)',
  cat: {
    pdf: { fg: '#FF7A73', bg: '#3A1C1B' },
    image: { fg: '#6AAEFF', bg: '#16273D' },
    data: { fg: '#4FD8A8', bg: '#112E25' },
    docs: { fg: '#A893FF', bg: '#241E42' },
    archive: { fg: '#F2B850', bg: '#3A2E15' },
    utils: { fg: '#FF7EB3', bg: '#3A1A2A' },
  },
};

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };
