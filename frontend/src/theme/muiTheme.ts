import { createTheme, alpha } from '@mui/material/styles';
import type { Theme } from '@mui/material/styles';
import { fonts, getTokens, radius } from './tokens';
import type { ThemeMode } from './tokens';

export const buildTheme = (mode: ThemeMode): Theme => {
  const { c, shadow } = getTokens(mode);

  const autofill = {
    WebkitBoxShadow: `0 0 0 1000px ${c.surface} inset !important`,
    WebkitTextFillColor: `${c.text} !important`,
    caretColor: c.text,
    borderRadius: 'inherit',
  };

  return createTheme({
    palette: {
      mode,
      primary: { main: c.accent, dark: c.accentHover, light: c.accentHover, contrastText: c.onAccent },
      secondary: { main: c.textMuted, contrastText: c.bg },
      success: { main: c.success },
      warning: { main: c.warning },
      error: { main: c.danger },
      info: { main: c.info },
      background: { default: c.bg, paper: c.surface },
      text: { primary: c.text, secondary: c.textMuted, disabled: c.textSubtle },
      divider: c.border,
      action: {
        hover: alpha(c.text, 0.05),
        selected: alpha(c.accent, 0.12),
        focus: alpha(c.accent, 0.16),
      },
    },
    shape: { borderRadius: radius.md },
    typography: {
      fontFamily: fonts.sans,
      h1: { fontSize: 'clamp(2.25rem, 1.6rem + 2.6vw, 3.75rem)', fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.035em' },
      h2: { fontSize: 'clamp(1.75rem, 1.4rem + 1.4vw, 2.5rem)', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.03em' },
      h3: { fontSize: 'clamp(1.5rem, 1.3rem + 0.8vw, 2rem)', fontWeight: 650, lineHeight: 1.2, letterSpacing: '-0.025em' },
      h4: { fontSize: '1.5rem', fontWeight: 600, lineHeight: 1.3, letterSpacing: '-0.02em' },
      h5: { fontSize: '1.25rem', fontWeight: 600, lineHeight: 1.35, letterSpacing: '-0.015em' },
      h6: { fontSize: '1.0625rem', fontWeight: 600, lineHeight: 1.4, letterSpacing: '-0.01em' },
      subtitle1: { fontSize: '1rem', fontWeight: 500, lineHeight: 1.5 },
      subtitle2: { fontSize: '0.875rem', fontWeight: 600, lineHeight: 1.5 },
      body1: { fontSize: '0.9375rem', lineHeight: 1.65 },
      body2: { fontSize: '0.875rem', lineHeight: 1.6 },
      caption: { fontSize: '0.75rem', lineHeight: 1.5, color: c.textMuted },
      overline: { fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.08em', lineHeight: 1.6 },
      button: { textTransform: 'none', fontWeight: 500, fontSize: '0.875rem', letterSpacing: 0 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          html: { colorScheme: mode, WebkitTextSizeAdjust: '100%' },
          'html, body, #root': { minHeight: '100%' },
          body: {
            backgroundColor: c.bg,
            color: c.text,
            fontFeatureSettings: '"cv11", "ss01"',
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
            overflowX: 'hidden',
          },
          '#root': { display: 'flex', flexDirection: 'column', minHeight: '100vh' },
          '::selection': { backgroundColor: alpha(c.accent, 0.3) },
          'code, pre, kbd': { fontFamily: fonts.mono },
          a: { color: c.accent },
          '*': { scrollbarWidth: 'thin', scrollbarColor: `${c.borderStrong} transparent` },
          '::-webkit-scrollbar': { width: 10, height: 10 },
          '::-webkit-scrollbar-track': { background: 'transparent' },
          '::-webkit-scrollbar-thumb': {
            background: c.borderStrong,
            borderRadius: 999,
            border: `2px solid ${c.bg}`,
          },
          '::-webkit-scrollbar-thumb:hover': { background: c.textSubtle },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: { backgroundImage: 'none' },
          outlined: { borderColor: c.border },
        },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            borderRadius: radius.lg,
            transition: 'border-color 0.15s ease, background-color 0.15s ease',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: { root: { padding: 20, '&:last-child': { paddingBottom: 20 } } },
      },
      MuiButtonBase: { defaultProps: { disableRipple: true } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            borderRadius: radius.md,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease',
            '&.Mui-focusVisible': { boxShadow: shadow.focus },
          },
          sizeSmall: { padding: '4px 10px', fontSize: '0.8125rem', minHeight: 30 },
          sizeMedium: { padding: '7px 14px', minHeight: 36 },
          sizeLarge: { padding: '10px 20px', fontSize: '0.9375rem', minHeight: 44 },
          containedPrimary: {
            backgroundColor: c.inverse,
            color: c.onInverse,
            '&:hover': { backgroundColor: alpha(c.inverse, 0.86) },
          },
          containedSecondary: {
            backgroundColor: c.accent,
            color: c.onAccent,
            '&:hover': { backgroundColor: c.accentHover },
          },
          outlined: {
            borderColor: c.border,
            color: c.text,
            backgroundColor: c.surface,
            '&:hover': { borderColor: c.borderStrong, backgroundColor: c.surfaceHover },
          },
          outlinedError: {
            color: c.danger,
            borderColor: alpha(c.danger, 0.4),
            '&:hover': { borderColor: c.danger, backgroundColor: alpha(c.danger, 0.08) },
          },
          text: {
            color: c.textMuted,
            '&:hover': { color: c.text, backgroundColor: alpha(c.text, 0.05) },
          },
          textPrimary: { color: c.textMuted },
          textError: { color: c.danger },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: radius.md,
            color: c.textMuted,
            '&:hover': { color: c.text, backgroundColor: alpha(c.text, 0.06) },
            '&.Mui-focusVisible': { boxShadow: shadow.focus },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: radius.sm,
            fontWeight: 500,
            fontSize: '0.75rem',
            height: 24,
            border: `1px solid ${c.border}`,
            backgroundColor: c.surface2,
            color: c.textMuted,
          },
          label: { paddingLeft: 8, paddingRight: 8 },
          sizeSmall: { height: 22, fontSize: '0.71875rem' },
          outlined: { backgroundColor: 'transparent' },
          clickable: { '&:hover': { backgroundColor: c.surfaceHover, borderColor: c.borderStrong } },
          icon: { marginLeft: 6, fontSize: 14 },
          deleteIcon: { fontSize: 16 },
        },
      },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiFormControl: { defaultProps: { size: 'small' } },
      MuiInputLabel: {
        styleOverrides: { root: { color: c.textMuted, '&.Mui-focused': { color: c.accent } } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: radius.md,
            backgroundColor: c.surface,
            fontSize: '0.9375rem',
            transition: 'box-shadow 0.15s ease, border-color 0.15s ease',
            '& .MuiOutlinedInput-notchedOutline': { borderColor: c.border },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: c.borderStrong },
            '&.Mui-focused': { boxShadow: shadow.focus },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: c.accent, borderWidth: 1 },
            '&.Mui-error .MuiOutlinedInput-notchedOutline': { borderColor: c.danger },
            '& input:-webkit-autofill': autofill,
            '& input:-webkit-autofill:hover': autofill,
            '& input:-webkit-autofill:focus': autofill,
          },
          input: { '&::placeholder': { color: c.textSubtle, opacity: 1 } },
        },
      },
      MuiSelect: { defaultProps: { MenuProps: { slotProps: { paper: { sx: { mt: 0.5 } } } } } },
      MuiMenu: {
        styleOverrides: {
          paper: {
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            borderRadius: radius.lg,
            boxShadow: shadow.lg,
            minWidth: 180,
          },
          list: { padding: 4 },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: radius.sm,
            fontSize: '0.875rem',
            minHeight: 36,
            gap: 10,
            '&:hover': { backgroundColor: c.surfaceHover },
            '&.Mui-selected': { backgroundColor: c.accentSoft },
            '&.Mui-selected:hover': { backgroundColor: c.accentSoft },
          },
        },
      },
      MuiListItemIcon: { styleOverrides: { root: { minWidth: 32, color: c.textMuted } } },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: radius.md,
            '&:hover': { backgroundColor: c.surfaceHover },
            '&.Mui-selected': { backgroundColor: c.accentSoft, color: c.text },
            '&.Mui-selected:hover': { backgroundColor: c.accentSoft },
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            borderRadius: radius.xl,
            boxShadow: shadow.lg,
          },
        },
      },
      MuiBackdrop: {
        styleOverrides: { root: { '&:not(.MuiBackdrop-invisible)': { backgroundColor: c.overlay, backdropFilter: 'blur(4px)' } } },
      },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.125rem', fontWeight: 600, padding: '20px 24px 12px' } } },
      MuiDialogContent: { styleOverrides: { root: { padding: '8px 24px' } } },
      MuiDialogActions: { styleOverrides: { root: { padding: '16px 24px 20px', gap: 8 } } },
      MuiDrawer: {
        styleOverrides: { paper: { backgroundColor: c.bg, borderColor: c.border, backgroundImage: 'none' } },
      },
      MuiTabs: {
        styleOverrides: {
          root: { minHeight: 40, borderBottom: `1px solid ${c.border}` },
          indicator: { height: 2, backgroundColor: c.text, borderRadius: 2 },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 40,
            minWidth: 0,
            padding: '8px 12px',
            fontWeight: 500,
            color: c.textMuted,
            '&:hover': { color: c.text },
            '&.Mui-selected': { color: c.text },
          },
        },
      },
      MuiTableContainer: {
        styleOverrides: { root: { border: `1px solid ${c.border}`, borderRadius: radius.lg, backgroundColor: c.surface } },
      },
      MuiTableCell: {
        styleOverrides: {
          root: { borderBottom: `1px solid ${c.border}`, fontSize: '0.875rem', padding: '10px 16px' },
          head: {
            color: c.textMuted,
            fontWeight: 500,
            fontSize: '0.75rem',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            backgroundColor: c.surface2,
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: { '&:last-child td': { borderBottom: 0 }, '&.MuiTableRow-hover:hover': { backgroundColor: c.surfaceHover } },
        },
      },
      MuiTablePagination: { styleOverrides: { root: { color: c.textMuted, borderTop: `1px solid ${c.border}` } } },
      MuiTooltip: {
        defaultProps: { arrow: false, enterDelay: 300 },
        styleOverrides: {
          tooltip: {
            backgroundColor: c.inverse,
            color: c.onInverse,
            fontSize: '0.75rem',
            fontWeight: 500,
            borderRadius: radius.sm,
            padding: '4px 8px',
          },
        },
      },
      MuiAccordion: {
        defaultProps: { elevation: 0, disableGutters: true },
        styleOverrides: {
          root: {
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            borderRadius: radius.lg,
            '&:before': { display: 'none' },
            '&.Mui-expanded': { margin: 0 },
          },
        },
      },
      MuiAccordionSummary: {
        styleOverrides: { root: { minHeight: 52, padding: '0 16px' }, content: { margin: '12px 0' } },
      },
      MuiAccordionDetails: { styleOverrides: { root: { padding: '0 16px 16px' } } },
      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: radius.md, border: '1px solid', fontSize: '0.875rem', alignItems: 'center' },
          standardInfo: { backgroundColor: c.infoSoft, borderColor: alpha(c.info, 0.3), color: c.text },
          standardSuccess: { backgroundColor: c.successSoft, borderColor: alpha(c.success, 0.3), color: c.text },
          standardWarning: { backgroundColor: c.warningSoft, borderColor: alpha(c.warning, 0.3), color: c.text },
          standardError: { backgroundColor: c.dangerSoft, borderColor: alpha(c.danger, 0.3), color: c.text },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: { height: 6, borderRadius: 999, backgroundColor: c.surface2 },
          bar: { borderRadius: 999 },
        },
      },
      MuiDivider: { styleOverrides: { root: { borderColor: c.border } } },
      MuiAvatar: {
        styleOverrides: { root: { fontSize: '0.8125rem', fontWeight: 600, backgroundColor: c.surface2, color: c.text } },
      },
      MuiSwitch: {
        styleOverrides: {
          switchBase: { '&.Mui-checked + .MuiSwitch-track': { backgroundColor: c.accent, opacity: 1 } },
          track: { backgroundColor: c.borderStrong, opacity: 1 },
        },
      },
      MuiSkeleton: { styleOverrides: { root: { backgroundColor: c.surface2 } } },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            borderColor: c.border,
            color: c.textMuted,
            fontWeight: 500,
            '&.Mui-selected': { backgroundColor: c.surface2, color: c.text },
          },
        },
      },
      MuiSnackbarContent: {
        styleOverrides: { root: { backgroundColor: c.inverse, color: c.onInverse, borderRadius: radius.md } },
      },
      MuiContainer: { defaultProps: { maxWidth: 'lg' } },
      MuiLink: { defaultProps: { underline: 'hover' }, styleOverrides: { root: { color: c.accent } } },
    },
  });
};

export const darkTheme = buildTheme('dark');
export const lightTheme = buildTheme('light');
