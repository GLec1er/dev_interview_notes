import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Autocomplete,
  Badge,
  Box,
  Button,
  Checkbox,
  Collapse,
  FormControl,
  FormControlLabel,
  InputLabel,
  ListItemText,
  MenuItem,
  OutlinedInput,
  Pagination,
  Select,
  Skeleton,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { AutoAwesomeOutlined, ExpandLess, ExpandMore, HelpOutline, Tune, WorkOutline } from '@mui/icons-material';
import { EmptyState, SearchInput } from '../../components/ui';
import { FEED_PAGE, useJobsFeed, useJobsMeta, useMatchProfile } from '../../queries/jobs';
import { radius, useTokens } from '../../theme/tokens';
import type { FeedSort, FeedView, JobFilters, MatchProfile, MoveAxis } from '../../types/jobs';
import { useJobFilters } from './filters';
import { CountryMap } from './CountryMap';
import { DEFAULT_FILTERS, REGIONS, ROLES, WORKPLACES, activeFilterCount, dateTime, isProfileEmpty, profileSummary, vacancies } from './format';
import { JobCard } from './JobCard';
import { Searches } from './Searches';
import { ToggleChip } from './ToggleChip';

const VIEWS: { value: FeedView; label: string; hint: string }[] = [
  { value: 'all', label: 'Все', hint: '' },
  { value: 'move', label: 'Для переезда', hint: 'Работодатель с цитатой обещает визу или помощь с переездом и не запрещает найм из-за рубежа.' },
  { value: 'fx', label: 'Валютная удалёнка', hint: 'Удалённые вакансии с опубликованной зарплатой в иностранной валюте.' },
];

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

/** Как сборщик отбирает вакансии — ответ на «почему в ленте именно это». */
const HowPicked = () => {
  const { c } = useTokens();
  return (
    <Box sx={{ p: 2, borderRadius: `${radius.md}px`, border: `1px solid ${c.border}`, backgroundColor: c.surface2 }}>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        Как отбираются вакансии
      </Typography>
      <Box component="ol" sx={{ m: 0, pl: 2.5, '& li': { mb: 0.5 }, typography: 'body2', color: 'text.secondary' }}>
        <li>Сервер по расписанию обходит карьерные сайты компаний из каталога (Greenhouse, Lever, Ashby, hh.ru и др.).</li>
        <li>Остаются только Python-роли: Backend и API, Platform, Data Engineering, Applied AI. Java, фронтенд, менеджеры и т. п. отбрасываются по названию и описанию.</li>
        <li>
          Каждой вакансии считается <strong>score</strong>: плюс за слова в названии (Python, Backend, Senior…) и навыки в описании (FastAPI, PostgreSQL, Kafka…), минус за
          ограничения (гражданство США, security clearance, немецкий). В ленту попадают вакансии со score от 20.
        </li>
        <li>
          <strong>Совпадение с резюме</strong> — доля навыков вакансии, найденных в вашем основном резюме.
        </li>
        <li>Страна берётся из локации вакансии; закрытые вакансии пропадают после следующего сбора.</li>
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        Из чего сложился score конкретной вакансии — в блоке «Почему в подборке» на карточке.
      </Typography>
    </Box>
  );
};

const SORTS: { value: FeedSort; label: string }[] = [
  { value: 'match', label: 'По совпадению с резюме' },
  { value: 'score', label: 'По score' },
  { value: 'new', label: 'Сначала новые' },
];

/** Строка над лентой: почему показано именно это, и как поменять или сбросить подбор. */
const PickBanner = ({
  personal,
  profile,
  hasResume,
  onReset,
  onRestore,
}: {
  personal: boolean;
  profile: MatchProfile | undefined;
  hasResume: boolean;
  onReset: () => void;
  onRestore: () => void;
}) => {
  const { c } = useTokens();
  const summary = profile ? profileSummary(profile) : '';
  const answered = !!profile && !isProfileEmpty(profile);
  const picked = personal && (answered || hasResume);
  const text = !personal
    ? 'Показаны все вакансии, без вашего подбора.'
    : answered
      ? `Подобрано под ${hasResume ? 'ваше резюме и ответы' : 'ваши ответы'}: ${summary}`
      : hasResume
        ? 'Сверху — вакансии, которые лучше всего совпадают с вашим резюме.'
        : 'Подбора пока нет: загрузите резюме и ответьте на три вопроса — сверху окажутся подходящие вакансии.';
  return (
    <Box
      role="status"
      aria-label="Подбор"
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', md: 'row' },
        gap: 1.5,
        alignItems: { md: 'center' },
        justifyContent: 'space-between',
        p: 2,
        borderRadius: `${radius.md}px`,
        border: `1px solid ${picked ? c.accent : c.border}`,
        backgroundColor: picked ? c.accentSoft : c.surface2,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ minWidth: 0 }}>
        <AutoAwesomeOutlined sx={{ color: picked ? c.accent : 'text.secondary', mt: '2px' }} fontSize="small" />
        <Typography variant="body2" sx={{ fontWeight: picked ? 600 : 400 }}>
          {text}
        </Typography>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
        <Button size="small" variant={picked ? 'outlined' : 'contained'} component={RouterLink} to="/jobs/setup">
          {answered ? 'Изменить подбор' : 'Настроить подбор'}
        </Button>
        {personal && answered && (
          <Button size="small" color="inherit" onClick={onReset}>
            Сбросить подбор
          </Button>
        )}
        {!personal && (
          <Button size="small" color="inherit" onClick={onRestore}>
            Вернуть подбор
          </Button>
        )}
      </Stack>
    </Box>
  );
};

export const FeedTab = () => {
  const [filters, setFilters] = useJobFilters();
  const [q, setQ] = useState(filters.q);
  const meta = useJobsMeta();
  const profile = useMatchProfile();
  // Страница сбрасывается на первую при любой смене фильтров
  const filtersKey = JSON.stringify(filters);
  const [paging, setPaging] = useState({ key: filtersKey, page: 1 });
  const page = paging.key === filtersKey ? paging.page : 1;
  const feed = useJobsFeed(filters, page);
  const [howOpen, setHowOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const listTop = useRef<HTMLDivElement>(null);
  const set = <K extends keyof JobFilters>(key: K, value: JobFilters[K]) => setFilters((f) => ({ ...f, [key]: value }));

  // Поиск с задержкой: не дёргаем API на каждую букву
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === q ? f : { ...f, q })), 300);
    return () => clearTimeout(t);
  }, [q, setFilters]);

  const items = feed.data?.items ?? [];
  const total = feed.data?.total ?? 0;
  const pages = Math.ceil(total / FEED_PAGE);
  const totalOpen = meta.data?.total_open ?? 0;
  const goTo = (p: number) => {
    setPaging({ key: filtersKey, page: p });
    listTop.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const toggleCountry = (code: string) =>
    setFilters((f) => ({ ...f, countries: f.countries.includes(code) ? f.countries.filter((x) => x !== code) : [...f.countries, code] }));
  const hasResume = !!meta.data?.has_resume;
  const companies = meta.data?.companies ?? [];
  const currencies = meta.data?.currencies ?? [];
  const hint = VIEWS.find((v) => v.value === filters.view)?.hint;
  const answered = !!profile.data && !isProfileEmpty(profile.data);
  // Быстрые фильтры (новые, с зарплатой) видны всегда — не считаем их в «Ещё фильтры»
  const more = activeFilterCount(filters) - Number(filters.new_only) - Number(filters.with_salary) + Number(filters.view !== 'all');
  // Без резюме сервер сортирует по score — так и показываем
  const sort = !hasResume && filters.sort === 'match' ? 'score' : filters.sort;
  const resetFilters = () => {
    setQ('');
    setFilters((f) => ({ ...DEFAULT_FILTERS, personal: f.personal, sort: f.sort }));
  };

  return (
    <Stack spacing={2.5}>
      {/* Ждём резюме и ответы, чтобы строка подбора не мигала неверным текстом */}
      {meta.data && !profile.isPending ? (
        <PickBanner
          personal={filters.personal}
          profile={profile.data}
          hasResume={hasResume}
          onReset={() => setFilters((f) => ({ ...f, personal: false, sort: 'score' }))}
          onRestore={() => setFilters((f) => ({ ...f, personal: true, sort: 'match' }))}
        />
      ) : (
        <Skeleton variant="rounded" height={68} />
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} useFlexGap flexWrap="wrap">
        <Box sx={{ flex: { md: '1 1 260px' }, minWidth: 0, maxWidth: { md: 420 } }}>
          <SearchInput value={q} onChange={setQ} placeholder="Название, компания, город" maxLength={200} />
        </Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
          <ToggleChip label="Новые за 3 дня" on={filters.new_only} onClick={() => set('new_only', !filters.new_only)} />
          <ToggleChip label="С зарплатой" on={filters.with_salary} onClick={() => set('with_salary', !filters.with_salary)} />
          <Badge badgeContent={more} color="primary">
            <Button
              variant="outlined"
              size="small"
              startIcon={<Tune fontSize="small" />}
              endIcon={moreOpen ? <ExpandLess /> : <ExpandMore />}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              Ещё фильтры
            </Button>
          </Badge>
        </Stack>
        <FormControl size="small" sx={{ minWidth: 220, ml: { md: 'auto' } }}>
          <InputLabel id="jobs-sort">Сортировка</InputLabel>
          <Select labelId="jobs-sort" label="Сортировка" value={sort} onChange={(e) => set('sort', e.target.value as FeedSort)}>
            {SORTS.filter((s) => s.value !== 'match' || hasResume).map((s) => (
              <MenuItem key={s.value} value={s.value}>
                {s.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      <Collapse in={moreOpen}>
        <Stack
          spacing={2}
          role="group"
          aria-label="Ещё фильтры"
          sx={{ p: 2, borderRadius: `${radius.md}px`, border: 1, borderColor: 'divider' }}
        >
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ md: 'center' }}>
            <ToggleButtonGroup
              exclusive
              size="small"
              color="primary"
              aria-label="Подборка"
              value={filters.view}
              onChange={(_, v: FeedView | null) => v && setFilters((f) => ({ ...f, view: v, move_axis: '', currency: '' }))}
            >
              {VIEWS.map((v) => (
                <ToggleButton key={v.value} value={v.value} sx={{ px: 1.75 }}>
                  {v.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <Searches
              filters={filters}
              onApply={(f) => {
                setQ(f.q);
                setFilters(f);
              }}
            />
          </Stack>
          {hint && (
            <Typography variant="body2" color="text.secondary">
              {hint}
            </Typography>
          )}
          <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap" alignItems="center">
            {filters.view === 'move' && (
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel id="jobs-axis">Поддержка</InputLabel>
                <Select labelId="jobs-axis" label="Поддержка" value={filters.move_axis} onChange={(e) => set('move_axis', e.target.value as MoveAxis | '')}>
                  <MenuItem value="">любая</MenuItem>
                  <MenuItem value="visa">Визовая</MenuItem>
                  <MenuItem value="relocation">Переезд</MenuItem>
                </Select>
              </FormControl>
            )}
            {filters.view === 'fx' && (
              <FormControl size="small" sx={{ minWidth: 140 }}>
                <InputLabel id="jobs-currency">Валюта</InputLabel>
                <Select labelId="jobs-currency" label="Валюта" value={filters.currency} onChange={(e) => set('currency', e.target.value)}>
                  <MenuItem value="">любая</MenuItem>
                  {currencies.map((c) => (
                    <MenuItem key={c.currency} value={c.currency}>
                      {c.currency} ({c.count})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
            <MultiSelect label="Регион" value={filters.regions} options={REGIONS} onChange={(v) => set('regions', v)} />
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
            <FormControlLabel control={<Checkbox size="small" checked={filters.mobility} onChange={(e) => set('mobility', e.target.checked)} />} label="Виза или релокация" />
            <FormControlLabel control={<Checkbox size="small" checked={filters.show_hidden} onChange={(e) => set('show_hidden', e.target.checked)} />} label="Скрытые" />
          </Stack>
          {filters.personal && answered && (
            <Typography variant="caption" color="text.secondary">
              Фильтры сужают ваш подбор. Чтобы искать по всем вакансиям, нажмите «Сбросить подбор».
            </Typography>
          )}
        </Stack>
      </Collapse>

      {feed.data ? (
        <CountryMap
          counts={feed.data.countries}
          withoutCountry={feed.data.without_country}
          selected={filters.countries}
          onToggle={toggleCountry}
          onClear={() => set('countries', [])}
        />
      ) : (
        <Skeleton variant="rounded" height={120} />
      )}

      <Box ref={listTop} sx={{ scrollMarginTop: 80 }}>
        <Typography variant="subtitle1" component="p" sx={{ fontWeight: 650 }}>
          {feed.isPending
            ? 'Загрузка…'
            : totalOpen && total !== totalOpen
              ? `${vacancies(total)} из ${totalOpen.toLocaleString('ru-RU')} ${filters.personal && answered ? 'подходят под ваш подбор' : 'подходят под фильтры'}`
              : `${vacancies(total)} в ленте`}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {pages > 1 && `Страница ${page} из ${pages} · `}
          {meta.data?.last_collected_at ? `последний сбор ${dateTime(meta.data.last_collected_at)} · ` : ''}
          <Button size="small" startIcon={<HelpOutline fontSize="small" />} onClick={() => setHowOpen((v) => !v)} sx={{ p: 0, minWidth: 0, verticalAlign: 'baseline' }}>
            Как отбираются вакансии?
          </Button>
        </Typography>
      </Box>

      <Collapse in={howOpen} unmountOnExit>
        <HowPicked />
      </Collapse>

      {meta.data && !hasResume && (
        <Alert severity="info" action={<Button component={RouterLink} to="/jobs/resume" size="small">Загрузить</Button>}>
          Загрузите резюме (PDF или текст) — лента отсортируется по совпадению навыков, у каждой вакансии появится процент.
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
          title={!totalOpen ? 'Вакансий пока нет' : filters.personal && answered ? 'Под ваш подбор ничего не нашлось' : 'Ничего не нашлось'}
          description={
            !totalOpen
              ? 'Сбор идёт на сервере по расписанию. Админ может запустить его вручную в админке → «Сбор вакансий».'
              : filters.personal && answered
                ? 'Расширьте ответы — например, добавьте страны или удалёнку — или посмотрите все вакансии.'
                : 'Попробуйте ослабить фильтры.'
          }
          action={
            totalOpen ? (
              <Stack direction="row" spacing={1} justifyContent="center" useFlexGap flexWrap="wrap">
                {filters.personal && answered ? (
                  <>
                    <Button variant="contained" component={RouterLink} to="/jobs/setup">
                      Изменить подбор
                    </Button>
                    <Button onClick={() => setFilters((f) => ({ ...f, personal: false }))}>Показать все вакансии</Button>
                  </>
                ) : (
                  <Button variant="contained" onClick={resetFilters}>
                    Сбросить фильтры
                  </Button>
                )}
              </Stack>
            ) : undefined
          }
        />
      ) : (
        <Stack spacing={1.5} sx={{ opacity: feed.isPlaceholderData ? 0.6 : 1, transition: 'opacity .15s' }}>
          {items.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </Stack>
      )}
      {pages > 1 && (
        <Box sx={{ display: 'flex', justifyContent: 'center' }}>
          <Pagination count={pages} page={page} onChange={(_, p) => goTo(p)} color="primary" shape="rounded"
            siblingCount={1}
            boundaryCount={1}
            getItemAriaLabel={(type, p, selected) =>
              type === 'page' ? `Страница ${p}${selected ? ', текущая' : ''}` : type === 'next' ? 'Следующая страница' : type === 'previous' ? 'Предыдущая страница' : type === 'first' ? 'Первая страница' : 'Последняя страница'
            }
          />
        </Box>
      )}
      {more + Number(filters.new_only) + Number(filters.with_salary) > 0 && items.length > 0 && (
        <Box sx={{ textAlign: 'center' }}>
          <Button size="small" color="inherit" onClick={resetFilters}>
            Сбросить фильтры
          </Button>
        </Box>
      )}
    </Stack>
  );
};
