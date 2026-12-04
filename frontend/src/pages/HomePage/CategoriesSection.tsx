import { Box, Skeleton, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowOutward } from '@mui/icons-material';
import { Section } from '../../components/ui';
import { fonts, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { HomeCategory } from '../../services/homeService';
import python from '../../assets/roadmaps/python.webp';
import sql from '../../assets/roadmaps/sql.webp';
import algorithms from '../../assets/roadmaps/algorithms.webp';
import pandas from '../../assets/roadmaps/pandas.svg';
import aiCoding from '../../assets/roadmaps/ai-coding.svg';
import lowLevelDesign from '../../assets/roadmaps/low-level-design.svg';
import behavioral from '../../assets/roadmaps/behavioral.svg';
import machineLearning from '../../assets/roadmaps/machine-learning.svg';
import fallbackCover from '../../assets/roadmaps/default.svg';

const covers: Partial<Record<string, string>> = {
  python, databases: sql, algorithms, pandas,
  'ai-coding': aiCoding, 'low-level-design': lowLevelDesign, behavioral, 'machine-learning': machineLearning,
};
// Новая тема без своей обложки получает общую, а не пустую карточку.
const coverFor = (slug: string) => covers[slug] ?? fallbackCover;

export const CategoriesSection = ({ categories, isLoading }: { categories: HomeCategory[]; isLoading: boolean }) => {
  const { shadow } = useTokens();
  return (
    <Section title="Выберите тему" sx={{ pt: { xs: 5, md: 7 }, pb: { xs: 2, md: 3 }, minWidth: 0 }}>
      {/* Тем со временем становится больше: сетка растёт рядами, а не одной колонкой вниз. */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1.5 }}>
        {isLoading ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} variant="rounded" height={97} />) : categories.map((item) => (
          <Box
            key={item.slug}
            component={RouterLink}
            to={`/questions?category=${encodeURIComponent(item.slug)}`}
            sx={{
              position: 'relative', isolation: 'isolate', overflow: 'hidden', display: 'flex',
              alignItems: 'center', justifyContent: 'space-between', gap: 1.25, minWidth: 0, minHeight: 97,
              p: 2, border: '1px solid #574936', borderRadius: '15px',
              color: '#fff9ee', bgcolor: '#302a20', boxShadow: shadow.sm, textDecoration: 'none',
              '&:hover': { borderColor: '#b5774e' }, '&:focus-visible': { outline: '2px solid #c47e56', outlineOffset: 3 },
            }}
          >
            <Box
              component="img"
              src={coverFor(item.slug)}
              alt=""
              loading="lazy"
              decoding="async"
              sx={{ position: 'absolute', inset: '0 0 0 auto', height: '100%', width: '83%', objectFit: 'cover', filter: item.slug === 'databases' ? 'grayscale(1) sepia(0.65) hue-rotate(58deg)' : 'grayscale(1) sepia(0.85)', zIndex: -2 }}
            />
            <Box
              aria-hidden
              sx={{ position: 'absolute', inset: 0, zIndex: -1, background: 'linear-gradient(90deg, #251f16 4%, #2c251cf5 35%, #302a2077)' }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{item.name}</Typography>
              <Typography sx={{ mt: 0.4, fontFamily: fonts.mono, color: '#f0dcc3', fontSize: '0.75rem' }}>
                {item.questions_count} {plural(item.questions_count, ['вопрос', 'вопроса', 'вопросов'])}
              </Typography>
            </Box>
            <ArrowOutward aria-hidden sx={{ fontSize: 17, flexShrink: 0, color: '#fff6e3' }} />
          </Box>
        ))}
      </Box>
    </Section>
  );
};
