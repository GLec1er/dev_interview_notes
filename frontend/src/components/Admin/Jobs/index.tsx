import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControl,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Add, PlayArrow } from '@mui/icons-material';
import { useJobSources, useJobsAdmin, useSaveSource, useStartRun } from '../../../queries/jobs';
import { radius, useTokens } from '../../../theme/tokens';
import type { JobRun, JobSource } from '../../../types/jobs';
import { SearchInput } from '../../ui';
import { errorText } from '../../../pages/BillingPage/format';
import { dateTime } from '../../../pages/JobsPage/format';
import { SectionHeader } from '../common';

const RUN_STATUS: Record<JobRun['status'], { label: string; color: 'default' | 'info' | 'success' | 'error' }> = {
  queued: { label: 'В очереди', color: 'default' },
  running: { label: 'Идёт', color: 'info' },
  succeeded: { label: 'Готово', color: 'success' },
  failed: { label: 'Ошибка', color: 'error' },
};

const SOURCE_STATUS: Record<string, { label: string; color: 'default' | 'success' | 'warning' | 'error' }> = {
  ok: { label: 'ok', color: 'success' },
  empty: { label: 'пусто', color: 'warning' },
  error: { label: 'ошибка', color: 'error' },
};

const Card = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ mb: 1.5 }}>
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
};

const num = (stats: Record<string, unknown>, key: string) => (typeof stats[key] === 'number' ? (stats[key] as number) : null);

const RunRow = ({ run }: { run: JobRun }) => {
  const [open, setOpen] = useState(false);
  const s = run.stats;
  const errors = Array.isArray(s.errors) ? (s.errors as string[]) : [];
  const status = RUN_STATUS[run.status];
  const seconds = num(s, 'seconds');
  return (
    <>
      <TableRow>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateTime(run.created_at)}</TableCell>
        <TableCell>
          {run.trigger === 'schedule' ? 'по расписанию' : 'вручную'}
          {run.source_ids && ` · источников: ${run.source_ids.length}`}
        </TableCell>
        <TableCell>
          <Chip size="small" color={status.color} label={status.label} />
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {num(s, 'sources') != null ? `${num(s, 'ok')} ok · ${num(s, 'empty')} пусто · ${num(s, 'failed')} ошибок` : '—'}
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {num(s, 'selected') != null ? `${num(s, 'selected')} из ${num(s, 'fetched')} · +${num(s, 'new')} / −${num(s, 'closed')}` : '—'}
        </TableCell>
        <TableCell>{seconds != null ? `${Math.round(seconds)} с` : '—'}</TableCell>
        <TableCell>
          {(errors.length > 0 || run.error) && (
            <Button size="small" onClick={() => setOpen((v) => !v)}>
              {open ? 'Скрыть' : `Ошибки${errors.length ? ` (${errors.length})` : ''}`}
            </Button>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={7}>
            {run.error && (
              <Typography variant="body2" color="error" sx={{ mb: 1, overflowWrap: 'anywhere' }}>
                {run.error}
              </Typography>
            )}
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {errors.map((e) => (
                <Typography key={e} component="li" variant="caption" sx={{ overflowWrap: 'anywhere' }}>
                  {e}
                </Typography>
              ))}
            </Box>
          </TableCell>
        </TableRow>
      )}
    </>
  );
};

const Overview = () => {
  const overview = useJobsAdmin();
  const start = useStartRun();
  const active = overview.data?.runs.some((r) => r.status === 'queued' || r.status === 'running') ?? false;

  if (overview.isPending) return <Skeleton variant="rounded" height={200} />;
  if (overview.isError) return <Alert severity="error">Не удалось загрузить сводку сбора.</Alert>;
  const o = overview.data;

  return (
    <Card
      title="Сбор"
      action={
        <Button variant="contained" startIcon={<PlayArrow />} disabled={active || start.isPending} onClick={() => start.mutate(undefined)}>
          {active ? 'Сбор идёт…' : 'Собрать всё'}
        </Button>
      }
    >
      <Typography variant="body2" color="text.secondary">
        Источников включено {o.sources_enabled} из {o.sources_total}
        {o.sources_failing > 0 && `, с ошибкой при последней проверке — ${o.sources_failing}`} · открытых вакансий {o.postings_open} · расписание: раз в {o.interval_hours} ч
        {o.next_scheduled_at ? `, следующий запуск ≈ ${dateTime(o.next_scheduled_at)}` : ''}.
      </Typography>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        Полный сбор идёт несколько минут в отдельном процессе jobs-worker. Источник с ошибкой сохраняет прежние вакансии; ответивший закрывает те, которых больше нет.
      </Typography>
      {start.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(start.error, 'Не удалось запустить сбор')}
        </Alert>
      )}
      {o.runs.length > 0 && (
        <TableContainer sx={{ mt: 2 }}>
          <Table size="small" aria-label="Запуски сбора">
            <TableHead>
              <TableRow>
                <TableCell>Создан</TableCell>
                <TableCell>Запуск</TableCell>
                <TableCell>Статус</TableCell>
                <TableCell>Источники</TableCell>
                <TableCell>Вакансии</TableCell>
                <TableCell>Время</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {o.runs.map((r) => (
                <RunRow key={r.id} run={r} />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};

const AddSource = ({ platforms, onDone }: { platforms: string[]; onDone: () => void }) => {
  const save = useSaveSource();
  const [platform, setPlatform] = useState('greenhouse');
  const [slug, setSlug] = useState('');
  const [company, setCompany] = useState('');
  const [careersUrl, setCareersUrl] = useState('');
  const valid = !!slug.trim() && !!company.trim() && (!careersUrl.trim() || /^https?:\/\/\S+$/.test(careersUrl.trim()));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    save.mutate(
      { data: { platform, slug: slug.trim(), company: company.trim(), careers_url: careersUrl.trim() || null } },
      { onSuccess: onDone },
    );
  };
  return (
    <Box component="form" onSubmit={submit} sx={{ mb: 2 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel id="source-platform">Платформа</InputLabel>
          <Select labelId="source-platform" label="Платформа" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {platforms.map((p) => (
              <MenuItem key={p} value={p}>
                {p}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <TextField size="small" label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} sx={{ flex: 1 }} />
        <TextField size="small" label="Компания" value={company} onChange={(e) => setCompany(e.target.value)} sx={{ flex: 1 }} />
        <TextField size="small" label="Страница вакансий" value={careersUrl} onChange={(e) => setCareersUrl(e.target.value)} sx={{ flex: 1.5 }} />
        <Button type="submit" variant="contained" disabled={!valid || save.isPending}>
          Добавить
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
        Slug — идентификатор компании на платформе, например <code>anthropic</code> для boards.greenhouse.io/anthropic. Платформа manual — только ссылка, без сбора.
      </Typography>
      {save.isError && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {errorText(save.error, 'Не удалось добавить источник')}
        </Alert>
      )}
    </Box>
  );
};

const SourceRow = ({ source }: { source: JobSource }) => {
  const save = useSaveSource();
  const start = useStartRun();
  const manual = source.platform === 'manual';
  const status = source.last_status ? SOURCE_STATUS[source.last_status] : null;
  return (
    <TableRow>
      <TableCell>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {source.careers_url ? (
            <Link href={source.careers_url} target="_blank" rel="noopener noreferrer" underline="hover">
              {source.company}
            </Link>
          ) : (
            source.company
          )}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {source.catalog ?? (source.origin === 'admin' ? 'добавлен вручную' : '')}
        </Typography>
      </TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>
        {source.platform}
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
          {source.slug}
        </Typography>
      </TableCell>
      <TableCell>
        {status ? (
          <Tooltip title={source.last_error ?? ''} disableHoverListener={!source.last_error}>
            <Chip size="small" color={status.color} label={status.label} />
          </Tooltip>
        ) : (
          <Typography variant="caption" color="text.secondary">
            {manual ? 'без сбора' : 'не проверялся'}
          </Typography>
        )}
        {source.moved_to && (
          <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
            переехал: {source.moved_to}
          </Typography>
        )}
      </TableCell>
      <TableCell>{source.jobs_count}</TableCell>
      <TableCell sx={{ whiteSpace: 'nowrap' }}>{source.last_checked_at ? dateTime(source.last_checked_at) : '—'}</TableCell>
      <TableCell>
        <Switch
          size="small"
          checked={source.enabled}
          disabled={manual || save.isPending}
          onChange={(e) => save.mutate({ id: source.id, data: { enabled: e.target.checked } })}
          slotProps={{ input: { 'aria-label': `Собирать ${source.company}` } }}
        />
      </TableCell>
      <TableCell>
        {!manual && (
          <Button size="small" disabled={!source.enabled || start.isPending || start.isSuccess} onClick={() => start.mutate([source.id])}>
            {start.isSuccess ? 'В очереди' : 'Собрать'}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
};

const Sources = ({ platforms }: { platforms: string[] }) => {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [enabled, setEnabled] = useState('');
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setQuery(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const sources = useJobSources({
    q: query || undefined,
    status: status || undefined,
    enabled: enabled ? enabled === 'yes' : undefined,
  });

  return (
    <Card
      title={`Источники${sources.data ? ` · ${sources.data.length}` : ''}`}
      action={
        <Button startIcon={<Add />} onClick={() => setAdding((v) => !v)}>
          Добавить источник
        </Button>
      }
    >
      <Collapse in={adding} unmountOnExit>
        <AddSource platforms={platforms} onDone={() => setAdding(false)} />
      </Collapse>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
        <Box sx={{ flex: 1 }}>
          <SearchInput value={q} onChange={setQ} placeholder="Компания, slug, каталог" maxLength={200} />
        </Box>
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel id="source-status">Статус</InputLabel>
          <Select labelId="source-status" label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
            <MenuItem value="">Любой</MenuItem>
            <MenuItem value="ok">ok</MenuItem>
            <MenuItem value="empty">Пусто</MenuItem>
            <MenuItem value="error">Ошибка</MenuItem>
            <MenuItem value="never">Не проверялся</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel id="source-enabled">Сбор</InputLabel>
          <Select labelId="source-enabled" label="Сбор" value={enabled} onChange={(e) => setEnabled(e.target.value)}>
            <MenuItem value="">Все</MenuItem>
            <MenuItem value="yes">Включён</MenuItem>
            <MenuItem value="no">Выключен</MenuItem>
          </Select>
        </FormControl>
      </Stack>
      {sources.isPending ? (
        <Skeleton variant="rounded" height={240} />
      ) : sources.isError ? (
        <Alert severity="error">Не удалось загрузить источники.</Alert>
      ) : (
        <TableContainer sx={{ maxHeight: 640 }}>
          <Table size="small" stickyHeader aria-label="Источники вакансий">
            <TableHead>
              <TableRow>
                <TableCell>Компания</TableCell>
                <TableCell>Платформа</TableCell>
                <TableCell>Статус</TableCell>
                <TableCell>Вакансий</TableCell>
                <TableCell>Проверен</TableCell>
                <TableCell>Сбор</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {sources.data.map((s) => (
                <SourceRow key={s.id} source={s} />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};

export const AdminJobs = () => {
  const overview = useJobsAdmin();
  return (
    <Box>
      <SectionHeader title="Сбор вакансий" count="Источники и запуски парсера раздела «Вакансии»" />
      <Stack spacing={2.5}>
        <Overview />
        <Sources platforms={overview.data?.platforms ?? []} />
      </Stack>
    </Box>
  );
};
