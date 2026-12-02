import { Box, Button, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import bit from '../../assets/mascot/bit.webp';

interface CtaSectionProps {
  isAuthenticated: boolean;
}

export const CtaSection = ({ isAuthenticated }: CtaSectionProps) => (
  <Box
    component="section"
    aria-labelledby="home-cta-heading"
    sx={{
      position: 'relative', isolation: 'isolate', overflow: 'hidden', mt: { xs: 3, md: 4 },
      p: { xs: 2, sm: 3, md: 4 }, display: 'grid', alignItems: 'center',
      gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', md: 'auto minmax(0, 1fr) auto' },
      gap: { xs: 1.5, sm: 2.5, md: 4 },
      border: '1px solid #6f4a32', borderRadius: '22px', color: '#fcf2e5',
      background: 'radial-gradient(ellipse at 85% 110%, #71482d 0%, #34281d 52%, #25211c 95%)',
      boxShadow: '0 1px 0 #846447 inset, 0 12px 30px #44281926',
      '&::before': {
        content: '""', position: 'absolute', inset: 0, zIndex: -1, pointerEvents: 'none',
        backgroundImage: 'linear-gradient(#efb5811a 1px, transparent 1px), linear-gradient(90deg, #efb5811a 1px, transparent 1px)',
        backgroundSize: '24px 24px', maskImage: 'linear-gradient(90deg, transparent, #000 65%, transparent)',
      },
    }}
  >
    <Box
      component="img"
      src={bit}
      alt=""
      loading="lazy"
      decoding="async"
      sx={{
        gridColumn: { xs: 2, md: 1 }, gridRow: 1, width: { xs: 58, sm: 82, md: 105 },
        aspectRatio: '1 / 1', objectFit: 'contain', filter: 'drop-shadow(0 8px 10px #1a100abb)',
      }}
    />
    <Box sx={{ gridColumn: { xs: 1, md: 2 }, gridRow: 1, minWidth: 0 }}>
      <Typography id="home-cta-heading" variant="h4" component="h2" sx={{ fontSize: { xs: '1.3rem', sm: '1.75rem', md: '2rem' } }}>
        Начните с одного вопроса
      </Typography>
      <Typography sx={{ mt: 0.75, maxWidth: '46ch', color: '#e4cfbb', fontSize: { xs: '0.875rem', sm: '1rem' } }}>
        {isAuthenticated
          ? 'Выберите тему, дайте короткий ответ и сверьтесь с разбором.'
          : 'Создайте аккаунт, чтобы открыть каталог и сохранять прогресс.'}
      </Typography>
    </Box>
    <Button
      component={RouterLink}
      to={isAuthenticated ? '/questions' : '/register'}
      variant="contained"
      size="large"
      endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />}
      sx={{
        gridColumn: { xs: '1 / -1', md: 3 }, justifySelf: { xs: 'start', md: 'end' },
        color: '#2d1f15', bgcolor: '#f1ba89', border: '1px solid #f9c59a',
        '&:hover': { bgcolor: '#f8cda7', borderColor: '#f8cda7' },
        '&.Mui-focusVisible': { outline: '2px solid #fde2c7', outlineOffset: 3 },
      }}
    >
      {isAuthenticated ? 'К вопросам' : 'Начать бесплатно'}
    </Button>
  </Box>
);
