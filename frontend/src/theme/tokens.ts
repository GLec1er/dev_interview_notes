import { useTheme } from '@mui/material/styles';

export type ThemeMode = 'light' | 'dark';

export interface Palette {
  bg: string;
  surface: string;
  surface2: string;
  surfaceHover: string;
  /** Тёплая панель списков (вопросы, компании) и её шапка с заголовками колонок. */
  panel: string;
  panelHead: string;
  /** Фон незаполненной части индикатора прогресса на тёплой панели. */
  track: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  onAccent: string;
  /** Инверсная кнопка в стиле Vercel: светлая на тёмной теме, тёмная на светлой. */
  inverse: string;
  onInverse: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  codeBg: string;
  overlay: string;
  heroGlow: string;
  gridLine: string;
}

const dark: Palette = {
  bg: '#0A0A0B',
  surface: '#111113',
  surface2: '#18181B',
  surfaceHover: '#1F1F23',
  panel: '#24201D',
  panelHead: '#2D2521',
  track: '#45372F',
  border: '#27272A',
  borderStrong: '#3F3F46',
  text: '#EDEDEF',
  textMuted: '#A1A1AA',
  textSubtle: '#71717A',
  accent: '#E3A478',
  accentHover: '#F1BD96',
  accentSoft: 'rgba(227, 164, 120, 0.12)',
  accentBorder: 'rgba(227, 164, 120, 0.35)',
  onAccent: '#0A0A0B',
  inverse: '#EDEDEF',
  onInverse: '#0A0A0B',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.12)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.12)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.12)',
  info: '#60A5FA',
  infoSoft: 'rgba(96, 165, 250, 0.12)',
  codeBg: '#161411',
  overlay: 'rgba(0, 0, 0, 0.6)',
  heroGlow: 'rgba(227, 164, 120, 0.22)',
  gridLine: 'rgba(255, 255, 255, 0.04)',
};

const light: Palette = {
  bg: '#FAFAFA',
  surface: '#FFFFFF',
  surface2: '#F4F4F5',
  surfaceHover: '#F4F4F5',
  panel: '#FFFDFA',
  panelHead: '#F7F1E9',
  track: '#E2D9CF',
  border: '#E4E4E7',
  borderStrong: '#D4D4D8',
  text: '#09090B',
  textMuted: '#52525B',
  textSubtle: '#71717A',
  accent: '#93411F',
  accentHover: '#793416',
  accentSoft: 'rgba(147, 65, 31, 0.10)',
  accentBorder: 'rgba(147, 65, 31, 0.35)',
  onAccent: '#FFFFFF',
  inverse: '#09090B',
  onInverse: '#FAFAFA',
  success: '#16A34A',
  successSoft: 'rgba(22, 163, 74, 0.10)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.10)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  info: '#2563EB',
  infoSoft: 'rgba(37, 99, 235, 0.10)',
  codeBg: '#F7F3ED',
  overlay: 'rgba(9, 9, 11, 0.4)',
  heroGlow: 'rgba(147, 65, 31, 0.16)',
  gridLine: 'rgba(0, 0, 0, 0.04)',
};

export const palettes: Record<ThemeMode, Palette> = { dark, light };

export type Difficulty = 'easy' | 'medium' | 'hard';

/** `fg` — для текста и точек (на светлой теме темнее ради контраста), `bg` — подложка чипа. */
export const difficultyPalette: Record<ThemeMode, Record<Difficulty, { fg: string; bg: string; border: string }>> = {
  dark: {
    easy: { fg: '#22C55E', bg: 'rgba(34, 197, 94, 0.12)', border: 'rgba(34, 197, 94, 0.3)' },
    medium: { fg: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(245, 158, 11, 0.3)' },
    hard: { fg: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(239, 68, 68, 0.3)' },
  },
  light: {
    easy: { fg: '#15803D', bg: 'rgba(34, 197, 94, 0.10)', border: 'rgba(21, 128, 61, 0.25)' },
    medium: { fg: '#B45309', bg: 'rgba(245, 158, 11, 0.12)', border: 'rgba(180, 83, 9, 0.25)' },
    hard: { fg: '#B91C1C', bg: 'rgba(239, 68, 68, 0.10)', border: 'rgba(185, 28, 28, 0.25)' },
  },
};

export const fonts = {
  sans: '"Inter", "Inter Fallback", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: '"JetBrains Mono", "JetBrains Mono Fallback", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

/** Радиусы в px. В `sx` передавать как строку `${radius.md}px` — число MUI умножит на shape.borderRadius. */
export const radius = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, pill: 999 };

export const shadows: Record<ThemeMode, { sm: string; md: string; lg: string; focus: string }> = {
  dark: {
    sm: '0 1px 2px rgba(0, 0, 0, 0.4)',
    md: '0 4px 16px rgba(0, 0, 0, 0.4)',
    lg: '0 16px 48px rgba(0, 0, 0, 0.5)',
    focus: '0 0 0 3px rgba(227, 164, 120, 0.35)',
  },
  light: {
    sm: '0 1px 2px rgba(9, 9, 11, 0.06)',
    md: '0 4px 16px rgba(9, 9, 11, 0.08)',
    lg: '0 16px 48px rgba(9, 9, 11, 0.12)',
    focus: '0 0 0 3px rgba(147, 65, 31, 0.25)',
  },
};

export const wideFrame = {
  maxWidth: '1680px',
  px: { xs: '16px', sm: '32px', lg: '48px' },
} as const;

export const layout = {
  headerHeight: 60,
  contentMaxWidth: 1200,
  readingWidth: 760,
};

export const transition = 'all 0.15s ease';

export interface Tokens {
  mode: ThemeMode;
  c: Palette;
  difficulty: Record<Difficulty, { fg: string; bg: string; border: string }>;
  shadow: (typeof shadows)['dark'];
}

export const getTokens = (mode: ThemeMode): Tokens => ({
  mode,
  c: palettes[mode],
  difficulty: difficultyPalette[mode],
  shadow: shadows[mode],
});

/** Токены текущей темы MUI — использовать внутри компонентов. */
export const useTokens = (): Tokens => getTokens(useTheme().palette.mode);
