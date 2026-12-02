import { useEffect, useState } from 'react';
import { Box, Button, Chip, Container, LinearProgress, Pagination, Stack, Typography } from '@mui/material';
import { BusinessOutlined as BusinessIcon, SearchOff as SearchOffIcon } from '@mui/icons-material';
import { EmptyState, PageHeader, SearchInput } from '../../components/ui';
import { companyService } from '../../services/companyService';
import { useTokens } from '../../theme/tokens';
import type { Company } from '../../types';
import { CompanyCard } from './CompanyCard';

const PAGE_LIMIT = 12;
interface LoadedPage { page: number; key: string; items: Company[]; total: number; error: boolean }

export const CompaniesPage = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [hasQuestions, setHasQuestions] = useState(false);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loaded, setLoaded] = useState<LoadedPage | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = `${page}|${hasQuestions}|${debouncedSearch}|${retry}`;
  const isLoading = loaded?.key !== requestKey;

  useEffect(() => {
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await companyService.getCompaniesWithQuestions(page, PAGE_LIMIT, false, '', {
          q: debouncedSearch || undefined,
          hasQuestions: hasQuestions || undefined,
          signal: controller.signal,
        });
        // A superseded response must not clamp the page for a newer filter/search.
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(response.total / PAGE_LIMIT));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setLoaded({ page, key: requestKey, items: response.items, total: response.total, error: false });
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Failed to load companies:', error);
          setLoaded({ page, key: requestKey, items: [], total: 0, error: true });
        }
      }
    };
    void load();
    return () => controller.abort();
  }, [page, hasQuestions, debouncedSearch, requestKey]);

  const totalPages = Math.ceil((loaded?.total ?? 0) / PAGE_LIMIT);
  // Keep the last successful grid visible until its replacement arrives.
  const companies = loaded && !loaded.error ? loaded.items : [];
  const from = loaded?.total ? ((loaded?.page ?? page) - 1) * PAGE_LIMIT + 1 : 0;
  const to = from ? from + companies.length - 1 : 0;

  const renderContent = () => {
    if (loaded?.key === requestKey && loaded.error) {
      return <EmptyState icon={<BusinessIcon />} title="Не удалось загрузить компании" description="Проверьте соединение и попробуйте ещё раз." action={<Button variant="outlined" onClick={() => setRetry((v) => v + 1)}>Повторить</Button>} />;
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
      {renderContent()}
      {!loaded?.error && loaded && loaded.total > 0 && (
        <Stack aria-busy={isLoading} direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between" sx={{ mt: 3 }}>
          <Typography variant="body2" color="text.secondary">{isLoading ? 'Загрузка компаний…' : `${from}–${to} из ${loaded.total}`}</Typography>
          {totalPages > 1 && <Pagination count={totalPages} page={page} onChange={(_, value) => setPage(value)} shape="rounded" siblingCount={0} />}
        </Stack>
      )}
    </Container>
  );
};
