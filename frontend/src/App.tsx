import { ThemeProvider as MuiThemeProvider, createTheme, CssBaseline } from '@mui/material';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { getGlassColors } from './theme/glass';
import AppContent from './AppContent';

const FONT_STACK = '"Onest", "Helvetica Neue", Arial, sans-serif';

const buildTheme = (mode: 'light' | 'dark') => {
  const c = getGlassColors(mode);

  const autofill = {
    WebkitBoxShadow: `0 0 0 1000px ${c.surface} inset !important`,
    WebkitTextFillColor: `${c.textPrimary} !important`,
    caretColor: c.textPrimary,
    borderRadius: 'inherit',
  };

  return createTheme({
    palette: {
      mode,
      primary: { main: c.primary },
      secondary: { main: c.secondary },
      success: { main: c.success },
      warning: { main: c.warning },
      error: { main: c.error },
      info: { main: c.info },
      background: { default: c.background, paper: c.surface },
      text: { primary: c.textPrimary, secondary: c.textSecondary },
      divider: c.border,
    },
    typography: {
      fontFamily: FONT_STACK,
      h1: { fontWeight: 700, letterSpacing: '-0.01em' },
      h2: { fontWeight: 700, letterSpacing: '-0.01em' },
      h3: { fontWeight: 600 },
      h4: { fontWeight: 600 },
      h5: { fontWeight: 600 },
      h6: { fontWeight: 600 },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiPaper: {
        // В тёмной теме MUI накладывает на Paper полупрозрачный белый градиент — выключаем
        styleOverrides: { root: { backgroundImage: 'none' } },
      },
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            border: `1px solid ${c.border}`,
            transition: 'border-color 0.15s ease',
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 8, transition: 'background-color 0.15s ease, border-color 0.15s ease' },
        },
      },
      MuiChip: {
        styleOverrides: { root: { fontWeight: 500, borderRadius: 6 } },
      },
      MuiAccordion: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            border: `1px solid ${c.border}`,
            '&:before': { display: 'none' },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            '& input:-webkit-autofill': autofill,
            '& input:-webkit-autofill:hover': autofill,
            '& input:-webkit-autofill:focus': autofill,
          },
        },
      },
    },
  });
};

const lightTheme = buildTheme('light');
const darkTheme = buildTheme('dark');

function AppWithTheme() {
  const { mode } = useTheme();
  const theme = mode === 'light' ? lightTheme : darkTheme;

  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      <AppContent />
    </MuiThemeProvider>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AppWithTheme />
    </ThemeProvider>
  );
}

export default App;
