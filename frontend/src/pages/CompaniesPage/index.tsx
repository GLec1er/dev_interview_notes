import { useEffect, useMemo, useState } from 'react';
import { Box, Chip, CircularProgress, Container, Pagination, Stack } from '@mui/material';
import { BusinessOutlined as BusinessIcon, SearchOff as SearchOffIcon } from '@mui/icons-material';
import { EmptyState, PageHeader, SearchInput } from '../../components/ui';
import { companyService } from '../../services/companyService';
import { useTokens } from '../../theme/tokens';
import { COMPANY_LEVEL_LABELS } from '../../utils/difficulty';
import type { CompanyLevel } from '../../utils/difficulty';
import type { Company } from '../../types';
import { CompanyCard } from './CompanyCard';

const PAGE_LIMIT = 6;
const LEVELS: CompanyLevel[] = ['junior', 'middle', 'senior'];

interface LoadedPage {
  key: string;
  items: Company[];
  total: number;
  error: boolean;
}

export const CompaniesPage = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [selectedLevel, setSelectedLevel] = useState<CompanyLevel | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loaded, setLoaded] = useState<LoadedPage | null>(null);

  const requestKey = `${page}|${selectedLevel ?? ''}`;
  const isLoading = loaded?.key !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await companyService.getCompaniesWithQuestions(page, PAGE_LIMIT, false, selectedLevel || '');
        if (!cancelled) setLoaded({ key: requestKey, items: response.items, total: response.total, error: false });
      } catch (error) {
        console.error('Failed to load companies:', error);
        if (!cancelled) setLoaded({ key: requestKey, items: [], total: 0, error: true });
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [page, selectedLevel, requestKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const companies = useMemo(() => (isLoading ? [] : (loaded?.items ?? [])), [isLoading, loaded]);
  const filteredCompanies = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    if (!query) return companies;
    return companies.filter((company) => company.name.toLowerCase().includes(query));
  }, [companies, debouncedSearch]);

  const totalPages = Math.ceil((loaded?.total ?? 0) / PAGE_LIMIT);
  const showPagination = !isLoading && totalPages > 1 && filteredCompanies.length > 0 && !debouncedSearch;

  const handleLevelChange = (level: CompanyLevel | null) => {
    setSelectedLevel(level);
    setPage(1);
  };

  const levelChip = (level: CompanyLevel | null, label: string) => {
    const active = selectedLevel === level;
    return (
      <Chip
        key={level ?? 'all'}
        label={label}
        onClick={() => handleLevelChange(level)}
        aria-pressed={active}
        sx={{
          height: { xs: 36, sm: 32 },
          px: 0.5,
          fontSize: '0.8125rem',
          cursor: 'pointer',
          color: active ? c.text : c.textMuted,
          backgroundColor: active ? c.accentSoft : 'transparent',
          borderColor: active ? c.accentBorder : c.border,
          '&:hover': { backgroundColor: active ? c.accentSoft : c.surfaceHover, borderColor: active ? c.accentBorder : c.borderStrong },
        }}
      />
    );
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
          <CircularProgress size={28} />
        </Box>
      );
    }
    if (loaded?.error) {
      return (
        <EmptyState
          icon={<BusinessIcon />}
          title="Не удалось загрузить компании"
          description="Проверьте соединение и обновите страницу."
        />
      );
    }
    if (filteredCompanies.length === 0) {
      return debouncedSearch ? (
        <EmptyState
          icon={<SearchOffIcon />}
          title="Компании не найдены"
          description="Попробуйте изменить запрос или сбросить фильтр."
        />
      ) : (
        <EmptyState icon={<BusinessIcon />} title="Нет доступных компаний" description="Компании появятся здесь, когда их добавят." />
      );
    }
    return (
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: 2 }}>
        {filteredCompanies.map((company) => (
          <CompanyCard key={company.id} company={company} />
        ))}
      </Box>
    );
  };

  return (
    <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
      <PageHeader title="Компании" description="Вопросы, которые задают на собеседованиях в конкретных компаниях">
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'stretch', sm: 'center' }}>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Поиск компании"
            sx={{ flex: 1, maxWidth: { sm: 360 } }}
          />
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }} role="group" aria-label="Уровень">
            {levelChip(null, 'Все')}
            {LEVELS.map((level) => levelChip(level, COMPANY_LEVEL_LABELS[level]))}
          </Stack>
        </Stack>
      </PageHeader>

      {renderContent()}

      {showPagination && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
          <Pagination
            count={totalPages}
            page={page}
            onChange={(_, value) => setPage(value)}
            shape="rounded"
            siblingCount={0}
            sx={{
              '& .MuiPaginationItem-root': {
                minWidth: 36,
                height: 36,
                color: c.textMuted,
                border: `1px solid ${c.border}`,
                backgroundColor: c.surface,
                '&:hover': { borderColor: c.borderStrong, backgroundColor: c.surfaceHover },
                '&.Mui-selected': {
                  color: c.onInverse,
                  backgroundColor: c.inverse,
                  borderColor: c.inverse,
                  '&:hover': { backgroundColor: c.inverse },
                },
              },
              '& .MuiPaginationItem-ellipsis': { border: 0, backgroundColor: 'transparent' },
            }}
          />
        </Box>
      )}
    </Container>
  );
};
