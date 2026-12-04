import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, Chip, Container, LinearProgress, Pagination, Stack, Typography } from '@mui/material';
import { BusinessOutlined as BusinessIcon, SearchOff as SearchOffIcon } from '@mui/icons-material';
import { EmptyState, PageHeader, SearchInput } from '../../components/ui';
import { useCompanyList } from '../../queries/companies';
import { radius, useTokens } from '../../theme/tokens';
import { OfferCollection } from '../../components/achievements/OfferCollection';
import { BadgeUnlockDialog } from '../../components/achievements/BadgeUnlockDialog';
import { useAchievements, useBadgeCelebration } from '../../components/achievements/useAchievements';
import { CompanyCard } from './CompanyCard';

const PAGE_LIMIT = 12;

/** Панель офферов: сколько пропусков собрано и какие ближе всего. */
const OffersPanel = () => {
  const { c } = useTokens();
  const achievements = useAchievements();
  const celebration = useBadgeCelebration(achievements.celebratable, achievements.ready);
  const offers = achievements.offers;
  const earned = offers.filter((o) => o.unlocked).length;
  if (offers.length === 0) return null;
  return (
    <Box
      component="section"
      aria-labelledby="offers-title"
      sx={{
        mb: 3,
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        background: `linear-gradient(120deg, ${c.surface}, ${c.panel})`,
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0,1fr)', md: '280px minmax(0,1fr)' },
        gap: { xs: 2, md: 3 },
        alignItems: 'center',
      }}
    >
      <Box>
        <Typography variant="overline" sx={{ color: '#E8B84A' }}>
          Коллекция пропусков
        </Typography>
        <Typography id="offers-title" variant="h5" component="h2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          Офферы: {earned} из {offers.length}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Проходите вопросы компании по воронке: отклик → скрининг → техсекция → финал. Все вопросы — оффер и именной пропуск.
          Чем больше вопросов у компании, тем круче пропуск: Junior, Middle или голографический Senior.
        </Typography>
        <Typography
          component={RouterLink}
          to="/profile#achievements"
          variant="body2"
          sx={{ display: 'inline-block', mt: 1.5, color: c.accent, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
        >
          Все достижения →
        </Typography>
      </Box>
      <OfferCollection offers={offers} nearest={earned > 0 ? 4 : 6} />
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Box>
  );
};

export const CompaniesPage = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [hasQuestions, setHasQuestions] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const query = useCompanyList({ page, limit: PAGE_LIMIT, q: debouncedSearch || undefined, hasQuestions: hasQuestions || undefined });
  const loaded = query.data;
  // Ответ на устаревший запрос (placeholder) не должен менять страницу для нового фильтра.
  const lastPage = loaded && !query.isPlaceholderData ? Math.max(1, Math.ceil(loaded.total / PAGE_LIMIT)) : null;
  if (lastPage !== null && page > lastPage) setPage(lastPage);

  const isError = query.isError;
  const isLoading = !isError && (query.isPending || query.isPlaceholderData || (lastPage !== null && page > lastPage));
  const totalPages = Math.ceil((loaded?.total ?? 0) / PAGE_LIMIT);
  // Прошлая сетка остаётся на экране, пока не придёт новая.
  const companies = loaded?.items ?? [];
  const from = loaded?.total ? (loaded.page - 1) * PAGE_LIMIT + 1 : 0;
  const to = from ? from + companies.length - 1 : 0;

  const renderContent = () => {
    if (isError) {
      return <EmptyState icon={<BusinessIcon />} title="Не удалось загрузить компании" description="Проверьте соединение и попробуйте ещё раз." action={<Button variant="outlined" onClick={() => void query.refetch()}>Повторить</Button>} />;
    }
    if (!isLoading && companies.length === 0) {
      return <EmptyState icon={debouncedSearch ? <SearchOffIcon /> : <BusinessIcon />} title={debouncedSearch ? 'Компании не найдены' : 'Нет доступных компаний'} description={debouncedSearch ? 'Измените запрос или сбросьте фильтр.' : 'Компании появятся здесь, когда их добавят.'} />;
    }
    return (
      <Box aria-busy={isLoading} sx={{ position: 'relative' }}>
        {isLoading && companies.length > 0 && (
          <LinearProgress aria-label="Обновляем список компаний" sx={{ position: 'absolute', top: -5, insetInline: 0, height: 2 }} />
        )}
        <Box sx={{ opacity: isLoading && companies.length > 0 ? 0.62 : 1, transition: 'opacity 120ms ease' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', '@media (min-width:600px)': { gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }, '@media (min-width:1024px)': { gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }, '@media (min-width:1536px)': { gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }, gap: 2 }}>
          {companies.map((company) => <CompanyCard key={company.id} company={company} />)}
          {isLoading && companies.length === 0 && Array.from({ length: PAGE_LIMIT }, (_, i) => <Box key={i} sx={{ minHeight: 150, borderRadius: 2, bgcolor: c.surface2, animation: 'pulse 1.4s ease-in-out infinite alternate', '@keyframes pulse': { to: { opacity: 0.45 } } }} />)}
        </Box>
        </Box>
      </Box>
    );
  };

  return (
    <Container maxWidth={false} sx={{ maxWidth: 1680, px: 2, '@media (min-width:600px)': { px: 3 }, '@media (min-width:1024px)': { px: 4 }, '@media (min-width:1536px)': { px: 6 }, pb: { xs: 6, md: 10 } }}>
      <PageHeader title="Компании" description="Вопросы, которые задают на собеседованиях в конкретных компаниях">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
          <SearchInput value={search} onChange={setSearch} placeholder="Поиск компании" maxLength={200} sx={{ flex: 1, maxWidth: { sm: 360 } }} />
          <Chip label="Есть вопросы" onClick={() => { setHasQuestions((value) => !value); setPage(1); }} aria-pressed={hasQuestions} variant={hasQuestions ? 'filled' : 'outlined'} color={hasQuestions ? 'primary' : 'default'} sx={{ height: 40 }} />
        </Stack>
      </PageHeader>
      <OffersPanel />
      {renderContent()}
      {!isError && loaded && loaded.total > 0 && (
        <Stack aria-busy={isLoading} direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between" sx={{ mt: 3 }}>
          <Typography variant="body2" color="text.secondary">{isLoading ? 'Загрузка компаний…' : `${from}–${to} из ${loaded.total}`}</Typography>
          {totalPages > 1 && <Pagination count={totalPages} page={page} onChange={(_, value) => setPage(value)} shape="rounded" siblingCount={0} />}
        </Stack>
      )}
    </Container>
  );
};
