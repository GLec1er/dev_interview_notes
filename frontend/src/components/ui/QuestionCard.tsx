import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { CheckCircle } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { radius, useTokens } from '../../theme/tokens';
import { CategoryChip, CompanyChip, DifficultyChip } from './Chips';

export interface QuestionCardData {
  id: string;
  title: string;
  difficulty?: string | null;
  category?: { name: string } | null;
  companies?: Array<{ id: string; name: string }> | null;
  is_completed?: boolean;
}

interface QuestionCardProps {
  question: QuestionCardData;
  to?: string;
  onClick?: () => void;
  /** Номер слева, например в списке вопросов компании. */
  index?: number;
  /** Кнопки справа (избранное, удалить). Клики по ним не открывают вопрос. */
  actions?: ReactNode;
  /** Дополнительная строка под мета-чипами. */
  footer?: ReactNode;
  showCompany?: boolean;
}

export const QuestionCard = ({ question, to, onClick, index, actions, footer, showCompany = true }: QuestionCardProps) => {
  const { c } = useTokens();
  const link = to ?? `/questions/${question.id}`;

  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        alignItems: 'flex-start',
        gap: { xs: 1.5, sm: 2 },
        p: { xs: 2, sm: 2.25 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        transition: 'border-color 0.15s ease, background-color 0.15s ease',
        '&:hover': { borderColor: c.borderStrong, backgroundColor: c.surfaceHover },
        '&:focus-within': { borderColor: c.accentBorder },
      }}
    >
      {index !== undefined && (
        <Typography
          component="span"
          sx={{ fontFamily: 'monospace', fontSize: '0.8125rem', color: c.textSubtle, minWidth: 24, pt: '2px', flexShrink: 0 }}
        >
          {String(index).padStart(2, '0')}
        </Typography>
      )}

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          component={onClick ? 'button' : RouterLink}
          {...(onClick ? { onClick, type: 'button' } : { to: link })}
          sx={{
            p: 0,
            border: 0,
            background: 'none',
            textAlign: 'left',
            cursor: 'pointer',
            font: 'inherit',
            fontSize: { xs: '0.9375rem', sm: '1rem' },
            fontWeight: 550,
            lineHeight: 1.45,
            color: 'text.primary',
            textDecoration: 'none',
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitLineClamp: 3,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            outline: 'none',
            // Растягиваем ссылку на всю карточку, кнопки действий лежат выше по z-index.
            '&::after': { content: '""', position: 'absolute', inset: 0, borderRadius: `${radius.lg}px` },
          }}
        >
          {question.title}
        </Typography>

        <Stack direction="row" spacing={0.75} sx={{ mt: 1.25, flexWrap: 'wrap', rowGap: 0.75 }}>
          {question.difficulty && <DifficultyChip difficulty={question.difficulty} />}
          {question.category?.name && <CategoryChip name={question.category.name} />}
          {showCompany && question.companies?.slice(0, 3).map((company) => (
            <CompanyChip key={company.id} name={company.name} />
          ))}
          {showCompany && (question.companies?.length ?? 0) > 3 && (
            <CompanyChip name={`+${(question.companies?.length ?? 0) - 3}`} />
          )}
        </Stack>
        {footer && <Box sx={{ mt: 1.25, position: 'relative', zIndex: 1 }}>{footer}</Box>}
      </Box>

      <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0, position: 'relative', zIndex: 1 }}>
        {question.is_completed && (
          <Box
            title="Выполнено"
            sx={{ display: 'flex', alignItems: 'center', color: c.success, pointerEvents: 'none', p: 0.5 }}
          >
            <CheckCircle sx={{ fontSize: 20 }} />
          </Box>
        )}
        {actions}
      </Stack>
    </Box>
  );
};
