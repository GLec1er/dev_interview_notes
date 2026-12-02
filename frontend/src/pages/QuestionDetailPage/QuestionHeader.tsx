import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { ArrowBack as ArrowBackIcon, CheckCircle as CheckCircleIcon } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { CategoryChip, CompanyChip, DifficultyChip } from '../../components/ui';
import { useTokens } from '../../theme/tokens';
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
  const meta = [
    updated ? `Обновлено ${updated}` : null,
    `${answersCount} ${plural(answersCount, ['ответ', 'ответа', 'ответов'])}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Box sx={{ pt: { xs: 3, md: 5 } }}>
      <Box
        component={RouterLink}
        to="/questions"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          minHeight: 36,
          mb: 1.5,
          color: 'text.secondary',
          fontSize: '0.8125rem',
          textDecoration: 'none',
          '&:hover': { color: 'text.primary' },
        }}
      >
        <ArrowBackIcon sx={{ fontSize: 16 }} />
        Все вопросы
      </Box>

      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Typography variant="h3" component="h1" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {question.title}
        </Typography>
        {menu && <Box sx={{ flexShrink: 0 }}>{menu}</Box>}
      </Stack>

      <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ mt: 2, flexWrap: 'wrap' }}>
        <DifficultyChip difficulty={question.difficulty} />
        {category && <CategoryChip name={category.name} />}
        {isCompleted && (
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              color: c.success,
              fontSize: '0.8125rem',
              fontWeight: 500,
            }}
          >
            <CheckCircleIcon sx={{ fontSize: 15 }} />
            Выполнено
          </Box>
        )}
        <Typography variant="body2" component="span" sx={{ color: c.textSubtle }}>
          {meta}
        </Typography>
      </Stack>
      {companies.length > 0 && (
        <Stack direction="row" spacing={1} useFlexGap alignItems="center" sx={{ mt: 1.5, flexWrap: 'wrap' }}>
          <Typography variant="body2" component="span" sx={{ color: c.textSubtle }}>
            Встречался в компаниях:
          </Typography>
          {companies.map((company) => (
            <Box
              key={company.id}
              component={RouterLink}
              to={`/companies/${company.id}/questions`}
              sx={{ textDecoration: 'none' }}
            >
              <CompanyChip name={company.name} clickable />
            </Box>
          ))}
        </Stack>
      )}
    </Box>
  );
};
