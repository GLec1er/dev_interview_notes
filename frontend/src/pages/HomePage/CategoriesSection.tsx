import type { ReactElement } from 'react';
import { Box, Skeleton, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import {
  CategoryOutlined as CategoryIcon,
  CodeOutlined as CodeIcon,
  BoltOutlined as BoltIcon,
  TerminalOutlined as TerminalIcon,
  StorageOutlined as StorageIcon,
  AccountTreeOutlined as AccountTreeIcon,
  BubbleChartOutlined as BubbleChartIcon,
} from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { EmptyState, Section } from '../../components/ui';
import type { Category } from '../../types';

const CATEGORY_ICONS: Record<string, ReactElement> = {
  Django: <CodeIcon />,
  FastAPI: <BoltIcon />,
  Python: <TerminalIcon />,
  SQL: <StorageIcon />,
  'System Design': <AccountTreeIcon />,
  Алгоритмы: <BubbleChartIcon />,
};

interface CategoriesSectionProps {
  categories: Category[];
  isLoading: boolean;
  hasError: boolean;
}

export const CategoriesSection = ({ categories, isLoading, hasError }: CategoriesSectionProps) => {
  const { c } = useTokens();

  return (
    <Section title="Категории" description="Темы, которые спрашивают на собеседованиях чаще всего.">
      {isLoading ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={148} sx={{ borderRadius: `${radius.lg}px` }} />
          ))}
        </Box>
      ) : hasError ? (
        <EmptyState compact title="Не удалось загрузить категории" description="Обновите страницу или зайдите позже." />
      ) : categories.length === 0 ? (
        <EmptyState compact icon={<CategoryIcon />} title="Категории пока не добавлены" />
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
          {categories.map((category) => (
            <Box
              key={category.id}
              component={RouterLink}
              to={`/questions?category=${category.slug}`}
              sx={{
                display: 'block',
                p: 2.5,
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.lg}px`,
                backgroundColor: c.surface,
                textDecoration: 'none',
                color: 'inherit',
                transition: 'border-color 0.15s ease',
                '&:hover': { borderColor: c.borderStrong },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1 }}>
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    flexShrink: 0,
                    display: 'grid',
                    placeItems: 'center',
                    borderRadius: `${radius.md}px`,
                    border: `1px solid ${c.border}`,
                    backgroundColor: c.surface2,
                    color: c.accent,
                    '& svg': { fontSize: 18 },
                  }}
                >
                  {CATEGORY_ICONS[category.name] ?? <CategoryIcon />}
                </Box>
                <Typography variant="h6" sx={{ overflowWrap: 'anywhere' }}>
                  {category.name}
                </Typography>
              </Box>
              {category.description && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {category.description}
                </Typography>
              )}
              <Typography variant="caption" sx={{ display: 'block', mt: 1.5, color: c.textMuted }}>
                {category.question_count} {plural(category.question_count, ['вопрос', 'вопроса', 'вопросов'])}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
    </Section>
  );
};
