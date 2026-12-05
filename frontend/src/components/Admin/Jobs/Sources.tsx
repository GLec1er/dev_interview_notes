import { Fragment, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControl,
  IconButton,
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
import { Add, ExpandLess, ExpandMore } from '@mui/icons-material';
import { useJobSources, useSaveSource, useStartRun } from '../../../queries/jobs';
import type { JobSource } from '../../../types/jobs';
import { SearchInput } from '../../ui';
import { errorText } from '../../../pages/BillingPage/format';
import { dateTime } from '../../../pages/JobsPage/format';
import { plural } from './format';
import { Card } from './parts';
import { SIDE_COLOR, SIDE_LABEL, type ErrorKind, type ErrorKindInfo } from './kinds';

const SOURCE_STATUS: Record<
  string,
  { label: string; color: 'default' | 'success' | 'warning' | 'error' }
> = {
  ok: { label: 'ok', color: 'success' },
  empty: { label: 'пусто', color: 'warning' },
  error: { label: 'ошибка', color: 'error' },
};

const AddSource = ({ platforms, onDone }: { platforms: string[]; onDone: () => void }) => {
  const save = useSaveSource();
  const [platform, setPlatform] = useState('greenhouse');
  const [slug, setSlug] = useState('');
  const [company, setCompany] = useState('');
  const [careersUrl, setCareersUrl] = useState('');
  const valid =
    !!slug.trim() &&
    !!company.trim() &&
    (!careersUrl.trim() || /^https?:\/\/\S+$/.test(careersUrl.trim()));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    save.mutate(
      {
        data: {
          platform,
          slug: slug.trim(),
          company: company.trim(),
          careers_url: careersUrl.trim() || null,
        },
      },
      { onSuccess: onDone },
    );
  };
  return (
    <Box component="form" onSubmit={submit} sx={{ mb: 2 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel id="source-platform">Платформа</InputLabel>
          <Select
            labelId="source-platform"
            label="Платформа"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
          >
            {platforms.map((p) => (
              <MenuItem key={p} value={p}>
                {p}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <TextField
          size="small"
          label="Slug"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          sx={{ flex: 1 }}
        />
        <TextField
          size="small"
          label="Компания"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          sx={{ flex: 1 }}
        />
        <TextField
          size="small"
          label="Страница вакансий"
          value={careersUrl}
          onChange={(e) => setCareersUrl(e.target.value)}
          sx={{ flex: 1.5 }}
        />
        <Button type="submit" variant="contained" disabled={!valid || save.isPending}>
          Добавить
        </Button>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
        Slug — идентификатор компании на платформе, например <code>anthropic</code> для
        boards.greenhouse.io/anthropic. Платформа manual — только ссылка, без сбора.
      </Typography>
      {save.isError && (
        <Alert severity="error" sx={{ mt: 1 }}>
          {errorText(save.error, 'Не удалось добавить источник')}
        </Alert>
      )}
    </Box>
  );
};

/** Подробности ошибки: что значит, исходный текст, переезд на другую площадку. */
const SourceDetails = ({ source, info }: { source: JobSource; info?: ErrorKindInfo }) => {
  const save = useSaveSource();
  const start = useStartRun();
  const [platform, slug] = source.moved_to?.split(':', 2) ?? [];
  return (
    <Stack spacing={1} sx={{ py: 0.5 }}>
      {info && (
        <Typography variant="body2">
          <b>{info.label}</b> — {SIDE_LABEL[info.side]}. {info.hint}
        </Typography>
      )}
      {source.last_error && (
        <Box
          component="pre"
          sx={{
            m: 0,
            p: 1,
            borderRadius: 1,
            bgcolor: 'action.hover',
            fontSize: 12,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
          }}
        >
          {source.last_error}
        </Box>
      )}
      <Typography variant="caption" color="text.secondary">
        Последний успешный ответ: {source.last_ok_at ? dateTime(source.last_ok_at) : 'ни разу'}
        {source.fail_streak > 0 && ` · ошибок подряд: ${source.fail_streak}`}
        {source.last_status === 'error' &&
          (source.jobs_count > 0
            ? ` · прежние ${source.jobs_count} ${plural(source.jobs_count, ['вакансия', 'вакансии', 'вакансий'])} остаются в ленте`
            : ' · вакансий в ленте нет: источник ещё ни разу не ответил')}
        {source.auto_disabled_at && ` · выключен сборщиком ${dateTime(source.auto_disabled_at)}`}
        {source.careers_url && (
          <>
            {' · '}
            <Link href={source.careers_url} target="_blank" rel="noopener noreferrer">
              карьерный сайт
            </Link>
          </>
        )}
      </Typography>
      {platform && slug && (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <Typography variant="body2" color="warning.main">
            Компания нашлась на другой площадке: {platform}:{slug}. Вакансии оттуда уже собираются,
            но каждый сбор сначала стучится по старому адресу.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(
                { id: source.id, data: { platform, slug } },
                { onSuccess: () => start.mutate([source.id]) },
              )
            }
          >
            Перенести на {platform}
          </Button>
        </Stack>
      )}
      {save.isError && (
        <Alert severity="error">{errorText(save.error, 'Не удалось поправить источник')}</Alert>
      )}
    </Stack>
  );
};

const SourceRow = ({
  source,
  kinds,
}: {
  source: JobSource;
  kinds: Map<ErrorKind, ErrorKindInfo>;
}) => {
  const save = useSaveSource();
  const start = useStartRun();
  const [open, setOpen] = useState(false);
  const manual = source.platform === 'manual';
  const status = source.last_status ? SOURCE_STATUS[source.last_status] : null;
  const info = source.error_kind ? kinds.get(source.error_kind) : undefined;
  const expandable = !!source.last_error || !!source.moved_to || !!source.auto_disabled_at;
  return (
    <Fragment>
      <TableRow sx={open ? { '& > td': { borderBottom: 'none' } } : undefined}>
        <TableCell>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {source.careers_url ? (
              <Link
                href={source.careers_url}
                target="_blank"
                rel="noopener noreferrer"
                underline="hover"
              >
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
        <TableCell sx={{ maxWidth: 170, overflowWrap: 'anywhere' }}>
          {source.platform}
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', overflowWrap: 'anywhere' }}
          >
            {source.slug}
          </Typography>
        </TableCell>
        <TableCell sx={{ minWidth: 200 }}>
          {status ? (
            <Stack direction="row" spacing={0.75} alignItems="center" useFlexGap flexWrap="wrap">
              <Chip size="small" color={status.color} label={status.label} />
              {info && (
                <Chip
                  size="small"
                  variant="outlined"
                  color={SIDE_COLOR[info.side]}
                  label={info.label}
                />
              )}
            </Stack>
          ) : (
            <Typography variant="caption" color="text.secondary">
              {manual ? 'без сбора' : 'не проверялся'}
            </Typography>
          )}
          {source.fail_streak > 1 && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {source.fail_streak} {plural(source.fail_streak, ['ошибка', 'ошибки', 'ошибок'])}{' '}
              подряд · последний ok: {source.last_ok_at ? dateTime(source.last_ok_at) : 'ни разу'}
            </Typography>
          )}
          {source.moved_to && (
            <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
              нашёлся на {source.moved_to}
            </Typography>
          )}
        </TableCell>
        <TableCell>{source.jobs_count}</TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {source.last_checked_at ? dateTime(source.last_checked_at) : '—'}
        </TableCell>
        <TableCell>
          <Tooltip
            title={
              source.auto_disabled_at
                ? `Выключен сборщиком после серии ошибок, ${dateTime(source.auto_disabled_at)}. Включите, когда поправите адрес.`
                : ''
            }
          >
            <Switch
              size="small"
              checked={source.enabled}
              disabled={manual || save.isPending}
              onChange={(e) => save.mutate({ id: source.id, data: { enabled: e.target.checked } })}
              slotProps={{ input: { 'aria-label': `Собирать ${source.company}` } }}
            />
          </Tooltip>
          {source.auto_disabled_at && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              авто
            </Typography>
          )}
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {!manual && (
            <Button
              size="small"
              disabled={!source.enabled || start.isPending || start.isSuccess}
              onClick={() => start.mutate([source.id])}
            >
              {start.isSuccess ? 'В очереди' : 'Собрать'}
            </Button>
          )}
          {expandable && (
            <IconButton
              size="small"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? 'Скрыть подробности' : 'Подробности ошибки'}
            >
              {open ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
            </IconButton>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={7} sx={{ pt: 0 }}>
            <SourceDetails source={source} info={info} />
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  );
};

interface SourcesProps {
  platforms: string[];
  kinds: ErrorKindInfo[];
  kind: ErrorKind | '';
  onKind: (kind: ErrorKind | '') => void;
}

export const Sources = ({ platforms, kinds, kind, onKind }: SourcesProps) => {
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
    status: kind ? undefined : status || undefined,
    enabled: enabled ? enabled === 'yes' : undefined,
    kind: kind || undefined,
  });
  const byKind = new Map(kinds.map((k) => [k.kind, k]));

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
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="Компания, slug, каталог"
            maxLength={200}
          />
        </Box>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel id="source-status">Статус</InputLabel>
          <Select
            labelId="source-status"
            label="Статус"
            value={kind ? 'error' : status}
            disabled={!!kind}
            onChange={(e) => setStatus(e.target.value)}
          >
            <MenuItem value="">Любой</MenuItem>
            <MenuItem value="ok">ok</MenuItem>
            <MenuItem value="empty">Пусто</MenuItem>
            <MenuItem value="error">Ошибка</MenuItem>
            <MenuItem value="never">Не проверялся</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="source-kind">Причина ошибки</InputLabel>
          <Select
            labelId="source-kind"
            label="Причина ошибки"
            value={kind}
            onChange={(e) => onKind(e.target.value as ErrorKind | '')}
          >
            <MenuItem value="">Любая</MenuItem>
            {kinds.map((k) => (
              <MenuItem key={k.kind} value={k.kind}>
                {k.label}
                {k.count ? ` · ${k.count}` : ''}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel id="source-enabled">Сбор</InputLabel>
          <Select
            labelId="source-enabled"
            label="Сбор"
            value={enabled}
            onChange={(e) => setEnabled(e.target.value)}
          >
            <MenuItem value="">Все</MenuItem>
            <MenuItem value="yes">Включён</MenuItem>
            <MenuItem value="no">Выключен</MenuItem>
          </Select>
        </FormControl>
      </Stack>
      {kind && byKind.get(kind) && (
        <Alert severity="info" sx={{ mb: 1.5 }} onClose={() => onKind('')}>
          <b>{byKind.get(kind)!.label}.</b> {byKind.get(kind)!.hint}
        </Alert>
      )}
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
                <TableCell>Статус и причина</TableCell>
                <TableCell>Вакансий</TableCell>
                <TableCell>Проверен</TableCell>
                <TableCell>Сбор</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {sources.data.map((s) => (
                <SourceRow key={s.id} source={s} kinds={byKind} />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};
