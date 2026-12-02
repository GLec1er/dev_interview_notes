import { Box, Stack, Typography } from '@mui/material';
import { CheckCircleOutline } from '@mui/icons-material';
import { Outlet } from 'react-router-dom';
import { useTokens } from '../../theme/tokens';
import { Logo } from '../ui/Logo';
import { PracticeMascot } from '../ui/PracticeMascot';
import { ThemeToggle } from '../ThemeToggle';

const POINTS = [
  'Реальные вопросы с собеседований в IT-компаниях',
  'Подробные ответы с примерами кода',
  'Прогресс, избранное и режим собеседования',
];

export const AuthLayout = () => {
  const { c } = useTokens();

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', px: { xs: 2.5, sm: 4 }, py: 3, minWidth: 0 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Logo />
          <Stack direction="row" alignItems="center" spacing={0.75}>
            <PracticeMascot />
            <ThemeToggle />
          </Stack>
        </Stack>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', py: { xs: 4, md: 6 } }}>
          <Box sx={{ width: '100%', maxWidth: 400 }}>
            <Outlet />
          </Box>
        </Box>
      </Box>

      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          position: 'relative',
          overflow: 'hidden',
          borderLeft: `1px solid ${c.border}`,
          backgroundColor: c.surface,
          backgroundImage: `radial-gradient(60% 50% at 70% 20%, ${c.heroGlow}, transparent 70%), linear-gradient(${c.gridLine} 1px, transparent 1px), linear-gradient(90deg, ${c.gridLine} 1px, transparent 1px)`,
          backgroundSize: '100% 100%, 32px 32px, 32px 32px',
          alignItems: 'center',
          px: 8,
        }}
      >
        <Box sx={{ maxWidth: 440 }}>
          <Typography variant="overline" sx={{ color: c.accent }}>
            InterviewBox
          </Typography>
          <Typography variant="h3" sx={{ mt: 1, mb: 3 }}>
            Готовьтесь к собеседованиям системно
          </Typography>
          <Stack spacing={1.5}>
            {POINTS.map((p) => (
              <Stack key={p} direction="row" spacing={1.25} alignItems="flex-start">
                <CheckCircleOutline sx={{ fontSize: 18, color: c.accent, mt: '3px' }} />
                <Typography color="text.secondary">{p}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      </Box>
    </Box>
  );
};
