import { Outlet, ScrollRestoration, useNavigation } from 'react-router-dom';
import { Box, CircularProgress, LinearProgress } from '@mui/material';
import { AuthProvider } from '../../context/AuthContext';

export const PageSpinner = () => (
  <Box display="flex" justifyContent="center" alignItems="center" minHeight="50vh">
    <CircularProgress />
  </Box>
);

/** Тонкая полоса сверху, пока подгружается чанк следующего маршрута. */
const NavigationProgress = () => {
  const navigation = useNavigation();
  if (navigation.state === 'idle') return null;
  return <LinearProgress sx={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 2000, height: 2 }} />;
};

export const RootLayout = () => (
  <AuthProvider>
    <NavigationProgress />
    <Outlet />
    <ScrollRestoration />
  </AuthProvider>
);
