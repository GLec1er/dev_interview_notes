import { Box, Stack, Typography } from '@mui/material';
import { WorkspacePremiumRounded as OfferIcon } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { Company } from '../../types';
import { CompanyLogo } from './CompanyLogo';
import { CompanyFunnel } from '../../components/achievements/CompanyFunnel';
import { GRADE_LABEL, funnelCaption, funnelPosition, offerGrade } from '../../components/achievements/companies';

const OFFER = '#E8B84A';

interface CompanyCardProps {
  company: Company;
}

export const CompanyCard = ({ company }: CompanyCardProps) => {
  const { c, shadow } = useTokens();
  const total = company.questions_count;
  const completed = company.completed_questions_count;
  const hasProgress = completed !== undefined && completed !== null && !!total && total > 0;
  const done = hasProgress ? Math.min(completed, total) : 0;
  const { stage } = funnelPosition(done, total ?? 0);
  const offer = hasProgress && done >= total;
  const grade = offerGrade(total ?? 0);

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
        position: 'relative',
        border: `1px solid ${offer ? OFFER : c.border}`,
        borderRadius: `${radius.lg}px`,
        boxShadow: offer && grade === 'senior' ? `0 0 0 1px ${OFFER}, 0 0 22px rgba(232,184,74,.25)` : 'none',
        backgroundColor: c.panel,
        color: 'inherit',
        textDecoration: 'none',
        transition: 'border-color 0.15s ease',
        '&:hover': { borderColor: c.borderStrong },
        '&:focus-visible': { outline: 'none', borderColor: c.accentBorder, boxShadow: shadow.focus },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
        <CompanyLogo company={company} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}>{company.name}</Typography>
        </Box>
        {offer && (
          <Stack
            direction="row"
            spacing={0.5}
            alignItems="center"
            sx={{ flexShrink: 0, px: 1, py: 0.25, borderRadius: 99, color: '#1a1206', backgroundColor: OFFER, fontSize: '0.6875rem', fontWeight: 800 }}
          >
            <OfferIcon sx={{ fontSize: 14 }} />
            <span>Оффер · {GRADE_LABEL[grade]}</span>
          </Stack>
        )}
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

      {total !== undefined && (
        <Box sx={{ mt: 'auto' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1} sx={{ mb: 1 }}>
            <Typography variant="body2" sx={{ color: c.textMuted }}>
              {total} {plural(total, ['вопрос', 'вопроса', 'вопросов'])}
            </Typography>
            {hasProgress && stage && !offer && (
              <Typography variant="caption" sx={{ color: c.accent, fontWeight: 700 }}>
                {stage.label}
              </Typography>
            )}
          </Stack>
          {hasProgress && <CompanyFunnel variant="mini" done={done} total={total} />}
          {hasProgress && (
            <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: c.textSubtle }}>
              {funnelCaption(done, total)}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
};
