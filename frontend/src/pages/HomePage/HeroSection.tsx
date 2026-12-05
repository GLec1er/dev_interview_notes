import { Box, Button, Container, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { AccountTreeOutlined, ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import { fonts, useTokens, wideFrame } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { HomeData } from '../../services/homeService';
import { SD_CHAPTERS } from '../SystemDesignPage/chapters';
import { PythonDemo } from './PythonDemo';

interface HeroSectionProps {
  isAuthenticated: boolean;
  stats?: HomeData['stats'];
}

export const HeroSection = ({ isAuthenticated, stats }: HeroSectionProps) => {
  const { c, mode } = useTokens();
  const dark = mode === 'dark';

  return (
    <Box
      sx={{
        overflow: 'clip', borderBottom: `1px solid ${c.border}`,
        background: dark
          ? 'radial-gradient(ellipse at 82% 25%, #302419 0, #1c1915 37%, #11100e 76%)'
          : 'radial-gradient(ellipse at 84% 28%, #fae3cb 0, #fbefe0 36%, #faf7f0 75%)',
      }}
    >
      <Container maxWidth={false} sx={wideFrame}>
        <Box
          sx={{
            display: 'grid', alignItems: 'center',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 0.9fr) minmax(0, 1.1fr)' },
            gap: { xs: 4, md: 5, lg: 9 }, py: { xs: 5, sm: 7, lg: 10 },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h1"
              sx={{ fontSize: 'clamp(2.35rem, 1.05rem + 4.1vw, 5.25rem)', maxWidth: '12ch', lineHeight: 0.99, letterSpacing: '-0.068em' }}
            >
              Практика для{' '}
              <Box component="span" sx={{ display: 'block', color: dark ? '#f1ae7f' : '#9a421f' }}>
                техсобеса
              </Box>
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 3, maxWidth: '42ch', fontSize: { xs: '1rem', lg: '1.15rem' }, lineHeight: 1.6 }}>
              Вопросы с реальных собеседований, режим интервью с оценкой ИИ, роадмапы, симулятор System Design
              и подбор вакансий — вся подготовка в одном месте.
            </Typography>
            <Stack direction="row" useFlexGap sx={{ mt: 3.5, gap: 1.25, flexWrap: 'wrap' }}>
              <Button
                component={RouterLink}
                to={isAuthenticated ? '/questions' : '/register'}
                variant="contained"
                size="large"
                endIcon={<ArrowForwardIcon />}
                sx={{
                  px: 2.5, bgcolor: '#9a421f', color: '#fff',
                  boxShadow: '0 6px 16px #9a421f42',
                  '&:hover': { bgcolor: '#7f351a', borderColor: '#7f351a' },
                }}
              >
                {isAuthenticated ? 'К вопросам' : 'Начать подготовку'}
              </Button>
              {/* Симулятор открыт гостям — самый короткий путь «пощупать» продукт без регистрации */}
              <Button
                component={RouterLink}
                to="/system-design"
                variant="outlined"
                size="large"
                startIcon={<AccountTreeOutlined />}
                sx={{
                  px: 2, color: c.text, borderColor: c.borderStrong, bgcolor: dark ? '#ffffff08' : '#ffffffaa',
                  '&:hover': { borderColor: c.accent, bgcolor: c.accentSoft },
                }}
              >
                System Design
              </Button>
            </Stack>
            <Stack
              direction="row"
              useFlexGap
              sx={{
                mt: 3, minHeight: '24px', lineHeight: '24px', gap: { xs: 1.25, sm: 2.5 }, flexWrap: 'wrap',
                color: c.textMuted, fontFamily: fonts.mono, fontSize: '0.78rem',
              }}
            >
              {!!stats?.questions_count && (
                <Box component="span">
                  <Box component="strong" sx={{ color: c.text }}>{stats.questions_count}</Box>{' '}
                  {plural(stats.questions_count, ['вопрос', 'вопроса', 'вопросов'])}
                </Box>
              )}
              {!!stats?.companies_with_questions_count && (
                <Box component="span">
                  <Box component="strong" sx={{ color: c.text }}>{stats.companies_with_questions_count}</Box>{' '}
                  {plural(stats.companies_with_questions_count, ['компания', 'компании', 'компаний'])} с вопросами
                </Box>
              )}
              <Box component="span">
                <Box component="strong" sx={{ color: c.text }}>{SD_CHAPTERS.length}</Box>{' '}
                {plural(SD_CHAPTERS.length, ['глава', 'главы', 'глав'])} System Design
              </Box>
            </Stack>
          </Box>

          <Box sx={{ position: 'relative', minWidth: 0, isolation: 'isolate', mx: { xs: '3px', md: 0 }, mb: { xs: 2, md: 1 } }}>
            <Box
              aria-hidden
              sx={{
                position: 'absolute', pointerEvents: 'none', inset: { xs: '-15px -15px -24px', md: '-40px -36px -42px' },
                backgroundImage: `linear-gradient(${dark ? '#f2b68d24' : '#9d532528'} 1px, transparent 1px), linear-gradient(90deg, ${dark ? '#f2b68d24' : '#9d532528'} 1px, transparent 1px)`,
                backgroundSize: '28px 28px',
                maskImage: 'radial-gradient(ellipse at 56% 55%, #000 40%, transparent 76%)',
              }}
            />
            <Box
              aria-hidden
              sx={{
                position: 'absolute', pointerEvents: 'none', inset: { xs: '8px 0 -8px', md: '12px -11px -12px 12px' },
                borderRadius: '24px', border: '1px solid #a66c4b',
                background: 'linear-gradient(145deg, #ce9455c4, #8c492ec4 60%, #bd755be6)',
                transform: { md: 'rotate(-2.2deg)' },
              }}
            />
            <PythonDemo />
          </Box>
        </Box>
      </Container>
    </Box>
  );
};
