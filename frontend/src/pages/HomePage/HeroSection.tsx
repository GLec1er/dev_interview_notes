import type { ReactNode } from 'react';
import { Box, Button, Container, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowForward as ArrowForwardIcon } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { CategoryChip, DifficultyChip } from '../../components/ui';
import type { Question } from '../../types';

export interface HomeStats {
  questions: number;
  categories: number;
  companies: number;
}

const CODE_KEYWORD = 'keyword';
const CODE_STRING = 'string';
const CODE_COMMENT = 'comment';

type Segment = { text: string; kind?: typeof CODE_KEYWORD | typeof CODE_STRING | typeof CODE_COMMENT };

// Иллюстративный сниппет для превью: раскрашен токенами, без подсветчика синтаксиса.
const SNIPPET: Segment[][] = [
  [{ text: '# Кэшируем результат функции', kind: CODE_COMMENT }],
  [
    { text: 'def', kind: CODE_KEYWORD },
    { text: ' cache(func):' },
  ],
  [{ text: '    store = {}' }],
  [
    { text: '    def', kind: CODE_KEYWORD },
    { text: ' wrapper(*args):' },
  ],
  [
    { text: '        if', kind: CODE_KEYWORD },
    { text: ' args ' },
    { text: 'not in', kind: CODE_KEYWORD },
    { text: ' store:' },
  ],
  [{ text: '            store[args] = func(*args)' }],
  [
    { text: '        return', kind: CODE_KEYWORD },
    { text: ' store[args]' },
  ],
  [
    { text: '    return', kind: CODE_KEYWORD },
    { text: ' wrapper' },
  ],
  [],
  [{ text: '@cache' }],
  [
    { text: 'def', kind: CODE_KEYWORD },
    { text: ' fib(n: ' },
    { text: 'int', kind: CODE_STRING },
    { text: ') -> ' },
    { text: 'int', kind: CODE_STRING },
    { text: ':' },
  ],
  [
    { text: '    return', kind: CODE_KEYWORD },
    { text: ' n ' },
    { text: 'if', kind: CODE_KEYWORD },
    { text: ' n < 2 ' },
    { text: 'else', kind: CODE_KEYWORD },
    { text: ' fib(n - 1) + fib(n - 2)' },
  ],
];

const StatsRow = ({ stats }: { stats: HomeStats }) => {
  const { c } = useTokens();
  const items: string[] = [];
  if (stats.questions >= 50) {
    items.push(`${stats.questions} ${plural(stats.questions, ['вопрос', 'вопроса', 'вопросов'])}`);
  } else {
    items.push('Растущая база вопросов');
  }
  if (stats.categories > 0) {
    items.push(`${stats.categories} ${plural(stats.categories, ['категория', 'категории', 'категорий'])}`);
  }
  if (stats.companies > 0) {
    items.push(`${stats.companies} ${plural(stats.companies, ['компания', 'компании', 'компаний'])}`);
  }

  return (
    <Stack
      direction="row"
      divider={
        <Box component="span" sx={{ color: c.textSubtle }}>
          ·
        </Box>
      }
      spacing={1.25}
      sx={{ flexWrap: 'wrap', rowGap: 0.5, color: c.textMuted, fontSize: '0.875rem' }}
    >
      {items.map((item) => (
        <Box component="span" key={item}>
          {item}
        </Box>
      ))}
    </Stack>
  );
};

const CodeBlock = () => {
  const { c } = useTokens();
  const colorFor = (kind?: Segment['kind']): string => {
    if (kind === CODE_KEYWORD) return c.accent;
    if (kind === CODE_STRING) return c.success;
    if (kind === CODE_COMMENT) return c.textSubtle;
    return c.text;
  };

  return (
    <Box
      component="pre"
      sx={{
        m: 0,
        mt: 2,
        p: 2,
        borderTop: `1px solid ${c.border}`,
        backgroundColor: c.codeBg,
        borderRadius: `0 0 ${radius.lg}px ${radius.lg}px`,
        fontFamily: fonts.mono,
        fontSize: '0.75rem',
        lineHeight: 1.7,
        overflowX: 'auto',
        color: c.text,
      }}
    >
      {SNIPPET.map((line, i) => (
        <Box component="div" key={i} sx={{ minHeight: line.length ? undefined : '1em' }}>
          {line.map((seg, j) => (
            <Box component="span" key={j} sx={{ color: colorFor(seg.kind) }}>
              {seg.text}
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
};

const PreviewCard = ({ preview }: { preview: Question | null }) => {
  const { c } = useTokens();
  const title = preview?.title ?? 'Что такое декораторы в Python и как они работают?';
  const difficulty = preview?.difficulty ?? 'medium';
  const categoryName = preview ? (preview.category?.name ?? null) : 'Python';

  const body: ReactNode = (
    <>
      <Box sx={{ p: 2.5, pb: 2 }}>
        <Stack direction="row" spacing={0.75} sx={{ mb: 1.5, flexWrap: 'wrap', rowGap: 0.75 }}>
          <DifficultyChip difficulty={difficulty} />
          {categoryName && <CategoryChip name={categoryName} />}
        </Stack>
        <Typography sx={{ fontWeight: 550, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{title}</Typography>
      </Box>
      <CodeBlock />
    </>
  );

  const cardSx = {
    border: `1px solid ${c.border}`,
    borderRadius: `${radius.lg}px`,
    backgroundColor: c.surface,
    overflow: 'hidden',
    textAlign: 'left' as const,
    transition: 'border-color 0.15s ease',
    ...(preview
      ? {
          textDecoration: 'none',
          display: 'block',
          '&:hover': { borderColor: c.borderStrong },
        }
      : {}),
  };

  return preview ? (
    <Box component={RouterLink} to={`/questions/${preview.id}`} sx={cardSx}>
      {body}
    </Box>
  ) : (
    <Box sx={cardSx}>{body}</Box>
  );
};

interface HeroSectionProps {
  isAuthenticated: boolean;
  stats: HomeStats;
  preview: Question | null;
}

export const HeroSection = ({ isAuthenticated, stats, preview }: HeroSectionProps) => {
  const { c } = useTokens();

  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderBottom: `1px solid ${c.border}`,
      }}
    >
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 60% 55% at 50% -10%, ${c.heroGlow}, transparent 70%)`,
          pointerEvents: 'none',
        }}
      />
      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(${c.gridLine} 1px, transparent 1px), linear-gradient(90deg, ${c.gridLine} 1px, transparent 1px)`,
          backgroundSize: '44px 44px',
          maskImage: 'radial-gradient(ellipse 70% 65% at 50% 0%, black 25%, transparent 75%)',
          WebkitMaskImage: 'radial-gradient(ellipse 70% 65% at 50% 0%, black 25%, transparent 75%)',
          pointerEvents: 'none',
        }}
      />
      <Container maxWidth="lg" sx={{ position: 'relative' }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.05fr) minmax(0, 0.95fr)' },
            gap: { xs: 5, md: 6 },
            alignItems: 'center',
            py: { xs: 7, md: 12 },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h1" sx={{ fontSize: { xs: '2.125rem', sm: '2.75rem', md: '3.25rem' } }}>
              Готовьтесь к техническим собеседованиям системно
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 2.5, maxWidth: 520, fontSize: { xs: '1rem', md: '1.125rem' } }}>
              Вопросы с реальных собеседований, развёрнутые ответы и отслеживание прогресса — всё в одном месте.
            </Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 4 }}>
              <Button
                component={RouterLink}
                to={isAuthenticated ? '/questions' : '/register'}
                variant="contained"
                size="large"
                endIcon={<ArrowForwardIcon sx={{ fontSize: 18 }} />}
              >
                {isAuthenticated ? 'К вопросам' : 'Начать бесплатно'}
              </Button>
              <Button component={RouterLink} to="/companies" variant="outlined" size="large">
                Смотреть компании
              </Button>
            </Stack>
            <Box sx={{ mt: 3 }}>
              <StatsRow stats={stats} />
            </Box>
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <PreviewCard preview={preview} />
          </Box>
        </Box>
      </Container>
    </Box>
  );
};
