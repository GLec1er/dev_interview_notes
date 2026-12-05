import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControl,
  FormControlLabel,
  InputLabel,
  ListItemText,
  MenuItem,
  OutlinedInput,
  Select,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { WorkOutline } from '@mui/icons-material';
import { EmptyState, FilterBar, SearchInput } from '../../components/ui';
import { useJobsFeed, useJobsMeta } from '../../queries/jobs';
import type { FeedSort, JobFilters } from '../../types/jobs';
import { useJobFilters } from './filters';
import { DEFAULT_FILTERS, REGIONS, ROLES, WORKPLACES, activeFilterCount, dateTime } from './format';
import { JobCard } from './JobCard';

function MultiSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T[];
  options: { value: T; label: string }[];
  onChange: (v: T[]) => void;
}) {
  const id = `jobs-${label}`;
  return (
    <FormControl size="small" sx={{ minWidth: 150 }}>
      <InputLabel id={id}>{label}</InputLabel>
      <Select
        labelId={id}
        multiple
        value={value}
        onChange={(e) => onChange(e.target.value as T[])}
        input={<OutlinedInput label={label} />}
        renderValue={(v) => options.filter((o) => v.includes(o.value)).map((o) => o.label).join(', ')}
      >
        {options.map((o) => (
          <MenuItem key={o.value} value={o.value} dense>
            <Checkbox size="small" checked={value.includes(o.value)} />
            <ListItemText primary={o.label} />
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}

const SORTS: { value: FeedSort; label: string }[] = [
  { value: 'score', label: 'По score' },
  { value: 'match', label: 'По совпадению с резюме' },
  { value: 'new', label: 'Сначала новые' },
];

export const FeedTab = () => {
  const [filters, setFilters] = useJobFilters();
  const [q, setQ] = useState(filters.q);
  const meta = useJobsMeta();
  const feed = useJobsFeed(filters);
  const set = <K extends keyof JobFilters>(key: K, value: JobFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));

  // Поиск с задержкой: не дёргаем API на каждую букву
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === q ? f : { ...f, q })), 300);
    return () => clearTimeout(t);
  }, [q, setFilters]);

  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const total = feed.data?.pages[0]?.total ?? 0;
  const hasResume = !!meta.data?.has_resume;
  const companies = meta.data?.companies ?? [];

  return (
    <Stack spacing={2.5}>
      <FilterBar
        activeCount={activeFilterCount(filters)}
        onReset={() => {
          setQ('');
          setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
        }}
        leading={<SearchInput value={q} onChange={setQ} placeholder="Название, компания, город" maxLength={200} />}
      >
        <MultiSelect label="География" value={filters.regions} options={REGIONS} onChange={(v) => set('regions', v)} />
        <MultiSelect label="Формат" value={filters.workplace} options={WORKPLACES} onChange={(v) => set('workplace', v)} />
        <MultiSelect label="Направление" value={filters.roles} options={ROLES} onChange={(v) => set('roles', v)} />
        <Autocomplete
          multiple
          size="small"
          limitTags={1}
          options={companies.map((c) => c.company)}
          value={filters.companies}
          onChange={(_, v) => set('companies', v)}
          getOptionLabel={(name) => {
            const n = companies.find((c) => c.company === name)?.count;
            return n ? `${name} (${n})` : name;
          }}
          renderInput={(params) => <TextField {...params} label="Компании" />}
          sx={{ minWidth: 200 }}
        />
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel id="jobs-score">Score от</InputLabel>
          <Select labelId="jobs-score" label="Score от" value={filters.min_score} onChange={(e) => set('min_score', Number(e.target.value))}>
            {[0, 20, 30, 40, 50, 60].map((v) => (
              <MenuItem key={v} value={v}>
                {v || 'любой'}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {hasResume && (
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel id="jobs-match">Совпадение от</InputLabel>
            <Select labelId="jobs-match" label="Совпадение от" value={filters.min_match} onChange={(e) => set('min_match', Number(e.target.value))}>
              {[0, 30, 50, 70, 90].map((v) => (
                <MenuItem key={v} value={v}>
                  {v ? `${v}%` : 'любое'}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <FormControlLabel control={<Checkbox size="small" checked={filters.with_salary} onChange={(e) => set('with_salary', e.target.checked)} />} label="С зарплатой" />
        <FormControlLabel control={<Checkbox size="small" checked={filters.mobility} onChange={(e) => set('mobility', e.target.checked)} />} label="Виза или релокация" />
        <FormControlLabel control={<Checkbox size="small" checked={filters.new_only} onChange={(e) => set('new_only', e.target.checked)} />} label="Новые за 3 дня" />
        <FormControlLabel control={<Checkbox size="small" checked={filters.show_hidden} onChange={(e) => set('show_hidden', e.target.checked)} />} label="Скрытые" />
      </FilterBar>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          {feed.isPending ? 'Загрузка…' : `Найдено: ${total}`}
          {meta.data?.last_collected_at && ` · сбор ${dateTime(meta.data.last_collected_at)}`}
        </Typography>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="jobs-sort">Сортировка</InputLabel>
          <Select labelId="jobs-sort" label="Сортировка" value={filters.sort} onChange={(e) => set('sort', e.target.value as FeedSort)}>
            {SORTS.filter((s) => s.value !== 'match' || hasResume).map((s) => (
              <MenuItem key={s.value} value={s.value}>
                {s.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      {meta.data && !hasResume && (
        <Alert severity="info" action={<Button component={RouterLink} to="/jobs/resume" size="small">Добавить</Button>}>
          Добавьте резюме — у каждой вакансии появится процент совпадения навыков.
        </Alert>
      )}

      {feed.isError && <Alert severity="error">Не удалось загрузить вакансии. Попробуйте позже.</Alert>}
      {feed.isPending ? (
        <Stack spacing={2}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} variant="rounded" height={140} />
          ))}
        </Stack>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<WorkOutline />}
          title={meta.data?.total_open ? 'Ничего не нашлось' : 'Вакансий пока нет'}
          description={
            meta.data?.total_open
              ? 'Попробуйте ослабить фильтры.'
              : 'Сбор идёт на сервере по расписанию. Админ может запустить его вручную в админке → «Сбор вакансий».'
          }
        />
      ) : (
        <Stack spacing={1.5} sx={{ opacity: feed.isPlaceholderData ? 0.6 : 1, transition: 'opacity .15s' }}>
          {items.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </Stack>
      )}
      {feed.hasNextPage && (
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <Button variant="outlined" onClick={() => feed.fetchNextPage()} disabled={feed.isFetchingNextPage} startIcon={feed.isFetchingNextPage ? <CircularProgress size={14} /> : undefined}>
            Показать ещё
          </Button>
        </Box>
      )}
    </Stack>
  );
};
