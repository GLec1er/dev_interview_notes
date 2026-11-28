import { useTheme } from '@mui/material';

type Mode = 'light' | 'dark';

/**
 * Единая палитра приложения.
 * Раньше в каждом файле была своя копия с полупрозрачными «стеклянными» цветами;
 * теперь все значения сплошные, акцент один (синий), без свечения.
 * Имена ключей оставлены прежними, чтобы не переписывать все места использования.
 */
const dark = {
  primary: '#5b9dff',
  secondary: '#4a86e8',
  accent: '#5b9dff',
  blue: '#5b9dff',
  info: '#58a6ff',
  success: '#3fb950',
  error: '#f85149',
  warning: '#d29922',
  purple: '#a371f7',
  question: '#a371f7',

  background: '#0f1115',
  mainColor: '#0f1115',
  surface: '#171a21',
  surfaceDark: '#1d2129',
  gradientStart: '#171a21',
  gradientEnd: '#171a21',
  glassOverlay: 'rgba(255, 255, 255, 0.03)',
  glassHighlight: 'rgba(255, 255, 255, 0.04)',

  textPrimary: '#e6e8eb',
  textSecondary: '#9aa3ae',
  border: '#2a2f38',
  borderGlow: '#3d4450',

  easy: '#3fb950',
  medium: '#d29922',
  hard: '#f85149',
  gold: '#d4a72c',
  silver: '#9aa3ae',
  bronze: '#c07a45',
  interviewGradient: '#5b9dff',
  interviewGlow: 'rgba(91, 157, 255, 0.2)',
};

const light: typeof dark = {
  primary: '#1f6feb',
  secondary: '#1a5fcc',
  accent: '#1f6feb',
  blue: '#1f6feb',
  info: '#0969da',
  success: '#1a7f37',
  error: '#cf222e',
  warning: '#9a6700',
  purple: '#8250df',
  question: '#8250df',

  background: '#f6f7f9',
  mainColor: '#f6f7f9',
  surface: '#ffffff',
  surfaceDark: '#f1f3f5',
  gradientStart: '#ffffff',
  gradientEnd: '#ffffff',
  glassOverlay: 'rgba(0, 0, 0, 0.02)',
  glassHighlight: 'rgba(0, 0, 0, 0.02)',

  textPrimary: '#1f2328',
  textSecondary: '#59636e',
  border: '#d8dee4',
  borderGlow: '#b7c0ca',

  easy: '#1a7f37',
  medium: '#9a6700',
  hard: '#cf222e',
  gold: '#9a6700',
  silver: '#6e7781',
  bronze: '#953800',
  interviewGradient: '#1f6feb',
  interviewGlow: 'rgba(31, 111, 235, 0.15)',
};

export type GlassColors = typeof dark;

export const getGlassColors = (mode: Mode): GlassColors => (mode === 'dark' ? dark : light);

/** Палитра для текущей темы MUI — использовать внутри компонентов. */
export const useGlassColors = (): GlassColors => getGlassColors(useTheme().palette.mode);
