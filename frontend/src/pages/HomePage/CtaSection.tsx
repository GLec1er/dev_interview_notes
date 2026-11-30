import { Box, Button, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';

interface CtaSectionProps {
  isAuthenticated: boolean;
}

export const CtaSection = ({ isAuthenticated }: CtaSectionProps) => {
  const { c } = useTokens();

  return (
    <Box
      component="section"
      sx={{
        my: { xs: 5, md: 8 },
        mb: 0,
        p: { xs: 3, md: 5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.xl}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={3}
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        justifyContent="space-between"
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h2">
            Готовы начать подготовку?
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {isAuthenticated
              ? 'Продолжите с того места, где остановились.'
              : 'Создайте аккаунт и получите доступ ко всем вопросам и прогрессу.'}
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to={isAuthenticated ? '/questions' : '/register'}
          variant="contained"
          size="large"
          endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />}
          sx={{ flexShrink: 0 }}
        >
          {isAuthenticated ? 'К вопросам' : 'Начать бесплатно'}
        </Button>
      </Stack>
    </Box>
  );
};
