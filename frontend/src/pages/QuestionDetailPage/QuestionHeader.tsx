import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { CheckCircle as CheckCircleIcon, ChevronRight as ChevronRightIcon } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { DifficultyChip } from '../../components/ui';
import { CompanyLogo } from '../CompaniesPage/CompanyLogo';
import { radius, useTokens } from '../../theme/tokens';
import type { Category, Question } from '../../types';
import { plural } from '../../utils/difficulty';
import { formatDate } from './utils';

interface QuestionHeaderProps {
  question: Question;
  category: Category | null;
  isCompleted: boolean;
  answersCount: number;
  menu?: ReactNode;
}

export const QuestionHeader = ({ question, category, isCompleted, answersCount, menu }: QuestionHeaderProps) => {
  const { c } = useTokens();
  const companies = question.companies ?? [];
  const updated = formatDate(question.updated_at);
  const crumbSx = {
    color: c.textMuted, textDecoration: 'none', borderRadius: `${radius.xs}px`,
    '&:hover': { color: c.text },
    '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
  };

  return (
    <Box component="header" sx={{ pt: { xs: 2.5, md: 4 } }}>
      <Box
        component="nav"
        aria-label="Навигация"
        sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5, mb: { xs: 1.5, md: 2 }, minHeight: 32, fontSize: '0.875rem' }}
      >
        <Box component={RouterLink} to="/questions" sx={crumbSx}>
          Все вопросы
        </Box>
        {category && (
          <>
            <ChevronRightIcon aria-hidden sx={{ fontSize: 16, color: c.textSubtle }} />
            <Box component={RouterLink} to={`/questions?category=${encodeURIComponent(category.slug)}`} sx={crumbSx}>
              {category.name}
            </Box>
          </>
        )}
      </Box>

      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Typography
          variant="h3"
          component="h1"
          sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: { xs: '1.625rem', md: '2.125rem' }, lineHeight: 1.18, textWrap: 'balance' }}
        >
          {question.title}
        </Typography>
        {menu && <Box sx={{ flexShrink: 0 }}>{menu}</Box>}
      </Stack>

      <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ mt: { xs: 1.5, md: 2 }, flexWrap: 'wrap', rowGap: 1 }}>
        <DifficultyChip difficulty={question.difficulty} />
        {isCompleted && (
          <Box
            component="span"
            sx={{
              display: 'inline-flex', alignItems: 'center', gap: 0.5, height: 22, px: 1,
              borderRadius: `${radius.sm}px`, bgcolor: c.successSoft, color: c.success, fontSize: '0.75rem', fontWeight: 600,
            }}
          >
            <CheckCircleIcon sx={{ fontSize: 14 }} />
            Выполнено
          </Box>
        )}
        {companies.map((company) => (
          <Box
            key={company.id}
            component={RouterLink}
            to={`/companies/${company.id}/questions`}
            title={`Вопросы ${company.name}`}
            sx={{
              display: 'inline-flex', alignItems: 'center', gap: 0.75, height: 26, pl: 0.375, pr: 1,
              border: `1px solid ${c.border}`, borderRadius: `${radius.pill}px`, bgcolor: c.surface,
              color: c.text, fontSize: '0.75rem', fontWeight: 500, textDecoration: 'none',
              '&:hover': { borderColor: c.accentBorder },
              '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
            }}
          >
            <Box component="span" sx={{ display: 'inline-flex', '& > span': { borderRadius: '50% !important' } }}>
              <CompanyLogo company={company} size={20} />
            </Box>
            {company.name}
          </Box>
        ))}
        {(updated || answersCount > 1) && (
          <Typography variant="body2" component="span" sx={{ color: c.textSubtle, ml: { sm: 0.5 } }}>
            {[updated ? `Обновлено ${updated}` : null, answersCount > 1 ? `${answersCount} ${plural(answersCount, ['ответ', 'ответа', 'ответов'])}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Typography>
        )}
      </Stack>
    </Box>
  );
};
