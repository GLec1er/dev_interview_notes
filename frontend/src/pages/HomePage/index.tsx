import { useEffect, useState } from 'react';
import { Box, Button, Container, Typography } from '@mui/material';
import { useAuth } from '../../context/auth-context';
import { homeService } from '../../services/homeService';
import type { HomeData } from '../../services/homeService';
import { wideFrame } from '../../theme/tokens';
import { HeroSection } from './HeroSection';
import { CategoriesSection } from './CategoriesSection';
import { CompaniesSection } from './CompaniesSection';
import { HowItWorksSection } from './HowItWorksSection';
import { CtaSection } from './CtaSection';

export const HomePage = () => {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState<HomeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    homeService.getHome(controller.signal).then((result) => {
      setData(result); setHasError(false); setIsLoading(false);
    }).catch(() => {
      if (!controller.signal.aborted) { setHasError(true); setIsLoading(false); }
    });
    return () => controller.abort();
  }, [attempt]);
  const categories = data?.categories ?? [];
  const companies = data?.companies ?? [];
  const showCategories = isLoading || categories.length > 0;
  const showCompanies = isLoading || companies.length > 0;

  return (
    <Box sx={{ pb: { xs: 4, md: 5 } }}>
      <HeroSection isAuthenticated={isAuthenticated} stats={data?.stats} />
      <Container maxWidth={false} sx={wideFrame}>
        {hasError ? (
          <Box role="alert" sx={{ py: 6 }}>
            <Typography>Не удалось загрузить темы и компании.</Typography>
            <Button onClick={() => { setIsLoading(true); setHasError(false); setAttempt((n) => n + 1); }}>Попробовать снова</Button>
          </Box>
        ) : (showCategories || showCompanies) && (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: showCategories && showCompanies ? 'minmax(0, 4fr) minmax(0, 8fr)' : 'minmax(0, 1fr)' }, gap: { xs: 0, lg: 5 } }}>
            {showCategories && <CategoriesSection categories={categories} isLoading={isLoading} />}
            {showCompanies && <CompaniesSection companies={companies} isLoading={isLoading} />}
          </Box>
        )}
        <HowItWorksSection />
        <CtaSection isAuthenticated={isAuthenticated} />
      </Container>
    </Box>
  );
};
