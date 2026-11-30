import { Box, Chip, LinearProgress, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { radius, useTokens } from '../../theme/tokens';
import { getCompanyLevelLabel, plural } from '../../utils/difficulty';
import type { Company } from '../../types';
import { CompanyLogo } from './CompanyLogo';

interface CompanyCardProps {
  company: Company;
}

export const CompanyCard = ({ company }: CompanyCardProps) => {
  const { c, shadow } = useTokens();
  const levelLabel = getCompanyLevelLabel(company.level);
  const total = company.questions_count;
  const completed = company.completed_questions_count;
  const hasProgress = completed !== undefined && completed !== null && !!total && total > 0;
  const percent = hasProgress ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  return (
    <Box
      component={RouterLink}
      to={`/companies/${company.id}/questions`}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        height: '100%',
        p: 2.5,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        color: 'inherit',
        textDecoration: 'none',
        transition: 'border-color 0.15s ease',
        '&:hover': { borderColor: c.borderStrong },
        '&:focus-visible': { outline: 'none', borderColor: c.accentBorder, boxShadow: shadow.focus },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
        <CompanyLogo logoUrl={company.logo_url} size={44} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{company.name}</Typography>
          {levelLabel && <Chip size="small" label={levelLabel} sx={{ mt: 0.5 }} />}
        </Box>
      </Stack>

      {company.description && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            lineHeight: 1.5,
            overflowWrap: 'anywhere',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {company.description}
        </Typography>
      )}

      {(total !== undefined || hasProgress) && (
        <Box sx={{ mt: 'auto' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
            {total !== undefined && (
              <Typography variant="body2" sx={{ color: c.textMuted }}>
                {total} {plural(total, ['вопрос', 'вопроса', 'вопросов'])}
              </Typography>
            )}
            {hasProgress && (
              <Typography variant="caption" sx={{ color: c.textSubtle, ml: 'auto' }}>
                Пройдено {percent}%
              </Typography>
            )}
          </Stack>
          {hasProgress && (
            <LinearProgress
              variant="determinate"
              value={percent}
              aria-label={`Пройдено ${percent}%`}
              sx={{ mt: 1, height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
            />
          )}
        </Box>
      )}
    </Box>
  );
};
