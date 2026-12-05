import { Suspense, lazy } from 'react';
import { Box, Stack } from '@mui/material';
import { Outlet } from 'react-router-dom';
import { Logo } from '../ui/Logo';
import { PracticeMascot } from '../ui/PracticeMascot';
import { ThemeToggle } from '../ThemeToggle';

// Витрина справа видна только на широких экранах — не тянем её в стартовый бандл
const AuthShowcase = lazy(() => import('./AuthShowcase').then((m) => ({ default: m.AuthShowcase })));

const PANEL_BG = '#1f1b17';

export const AuthLayout = () => (
  <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)', xl: 'minmax(0, 5fr) minmax(0, 6fr)' } }}>
    <Box sx={{ display: 'flex', flexDirection: 'column', px: { xs: 2.5, sm: 4 }, py: 3, minWidth: 0 }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Logo />
        <Stack direction="row" alignItems="center" spacing={0.75}>
          <PracticeMascot />
          <ThemeToggle />
        </Stack>
      </Stack>
      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: { xs: 4, md: 6 } }}>
        <Box sx={{ width: '100%', maxWidth: 420 }}>
          <Outlet />
        </Box>
      </Box>
    </Box>

    <Box aria-label="Что есть в InterviewBox" component="aside" sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0, bgcolor: PANEL_BG }}>
      <Suspense fallback={null}>
        <AuthShowcase />
      </Suspense>
    </Box>
  </Box>
);
