import { useTheme } from '@mui/material';
import { palettes, difficultyPalette } from './tokens';

type Mode = 'light' | 'dark';

/**
 * @deprecated Временный адаптер старых ключей на theme/tokens.ts. Удаляется после переноса всех экранов.
 */
const build = (mode: Mode) => {
  const c = palettes[mode];
  const d = difficultyPalette[mode];
  return {
    primary: c.accent,
    secondary: c.accentHover,
    accent: c.accent,
    blue: c.info,
    info: c.info,
    success: c.success,
    error: c.danger,
    warning: c.warning,
    purple: c.accent,
    question: c.accent,
    background: c.bg,
    mainColor: c.bg,
    surface: c.surface,
    surfaceDark: c.surface2,
    gradientStart: c.surface,
    gradientEnd: c.surface,
    glassOverlay: c.gridLine,
    glassHighlight: c.gridLine,
    textPrimary: c.text,
    textSecondary: c.textMuted,
    border: c.border,
    borderGlow: c.borderStrong,
    easy: d.easy.fg,
    medium: d.medium.fg,
    hard: d.hard.fg,
    gold: c.warning,
    silver: c.textMuted,
    bronze: c.warning,
    interviewGradient: c.accent,
    interviewGlow: c.accentSoft,
  };
};

export type GlassColors = ReturnType<typeof build>;

export const getGlassColors = (mode: Mode): GlassColors => build(mode);

export const useGlassColors = (): GlassColors => getGlassColors(useTheme().palette.mode);
