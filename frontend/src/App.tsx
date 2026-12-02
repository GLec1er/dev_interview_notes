import { ThemeProvider as MuiThemeProvider, CssBaseline } from '@mui/material';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { ThemeProvider } from './context/ThemeContext';
import { useTheme } from './context/theme-context';
import { darkTheme, lightTheme } from './theme/muiTheme';
import AppContent from './AppContent';

function AppWithTheme() {
  const { mode } = useTheme();

  return (
    <MuiThemeProvider theme={mode === 'light' ? lightTheme : darkTheme}>
      <CssBaseline />
      <AppContent />
    </MuiThemeProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AppWithTheme />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
