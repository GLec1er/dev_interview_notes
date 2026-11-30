import { Box, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { BusinessOutlined as BusinessIcon } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import { getCompanyLevelLabel, plural } from '../../utils/difficulty';
import { Section } from '../../components/ui';
import type { Company } from '../../types';

interface CompaniesSectionProps {
  companies: Company[];
}

export const CompaniesSection = ({ companies }: CompaniesSectionProps) => {
  const { c } = useTokens();

  if (companies.length === 0) return null;

  return (
    <Section title="Компании" description="Вопросы из собеседований конкретных компаний.">
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
        {companies.map((company) => (
          <Box
            key={company.id}
            component={RouterLink}
            to={`/companies/${company.id}/questions`}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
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
            <Box
              sx={{
                width: 40,
                height: 40,
                flexShrink: 0,
                display: 'grid',
                placeItems: 'center',
                borderRadius: `${radius.md}px`,
                backgroundColor: '#fff',
                border: `1px solid ${c.border}`,
                overflow: 'hidden',
                color: c.textSubtle,
              }}
            >
              {company.logo_url ? (
                <Box
                  component="img"
                  src={company.logo_url}
                  alt=""
                  sx={{ width: 28, height: 28, objectFit: 'contain' }}
                />
              ) : (
                <BusinessIcon sx={{ fontSize: 20 }} />
              )}
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 550, lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                {company.name}
              </Typography>
              <Typography variant="caption" sx={{ color: c.textMuted }}>
                {[
                  getCompanyLevelLabel(company.level),
                  company.questions_count !== undefined
                    ? `${company.questions_count} ${plural(company.questions_count, ['вопрос', 'вопроса', 'вопросов'])}`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Section>
  );
};
