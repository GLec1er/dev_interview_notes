import { Box, Button, Skeleton, Typography } from '@mui/material';
import { ArrowOutward } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { Section } from '../../components/ui';
import { CompanyLogo } from '../CompaniesPage/CompanyLogo';
import { fonts, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { HomeCompany } from '../../services/homeService';

export const CompaniesSection = ({ companies, isLoading }: { companies: HomeCompany[]; isLoading: boolean }) => {
  const { c, mode, shadow } = useTokens();
  return (
    <Section
      title="Вопросы по компаниям"
      action={<Button component={RouterLink} to="/companies" endIcon={<ArrowOutward fontSize="small" />}>Все компании</Button>}
      sx={{ pt: { xs: 4, md: 5 }, pb: { xs: 5, md: 7 }, minWidth: 0 }}
    >
      {/* Бэкенд отдаёт до 12 компаний: 12 делится на 2, 3, 4 и 6 колонок, ряды без хвостов.
          На телефоне в одну колонку оставляем первые 6, остальное — по «Все компании». */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))', xl: 'repeat(6, minmax(0, 1fr))' },
          gap: 1, p: { xs: 1, sm: 1.5 }, border: `1px solid ${c.border}`, borderRadius: '19px',
          background: mode === 'dark' ? 'linear-gradient(150deg, #30251c, #1e1b17 65%)' : 'linear-gradient(145deg, #fbebd9, #f7f2e8 65%)',
          boxShadow: `0 1px 5px ${c.overlay} inset`,
        }}
      >
        {isLoading ? Array.from({ length: 12 }, (_, i) => <Skeleton key={i} variant="rounded" height={92} sx={{ display: { xs: i < 6 ? 'block' : 'none', sm: 'block' } }} />) : companies.map((company, index) => (
          <Box
            key={company.id}
            component={RouterLink}
            to={`/companies/${company.id}/questions`}
            sx={{
              display: { xs: index < 6 ? 'flex' : 'none', sm: 'flex' }, alignItems: 'center', gap: 1.5, minWidth: 0, minHeight: 92, p: 1.5,
              color: 'inherit', textDecoration: 'none', border: `1px solid ${c.border}`,
              borderRadius: '12px', bgcolor: c.surface, boxShadow: shadow.sm,
              '@media (prefers-reduced-motion: no-preference)': { transition: 'box-shadow 150ms ease, transform 150ms ease', '&:hover': { transform: 'translateY(-2px)' } },
              '&:hover': { borderColor: c.accentBorder, boxShadow: shadow.md },
              '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
            }}
          >
            <CompanyLogo company={{ ...company, logo_url: company.logo_url ?? undefined }} size={48} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{company.name}</Typography>
              <Typography variant="caption" sx={{ fontFamily: fonts.mono, color: c.textMuted }}>
                {company.questions_count} {plural(company.questions_count, ['вопрос', 'вопроса', 'вопросов'])}
              </Typography>
            </Box>
          </Box>
        ))}
      </Box>
    </Section>
  );
};
