import React, { Fragment, useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Collapse,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { HistoryEdu as AuditIcon, KeyboardArrowDown as ExpandIcon, KeyboardArrowUp as CollapseIcon } from '@mui/icons-material';
import { ADMIN_PAGE_SIZES, useDebouncedValue } from '../../../queries/admin';
import { periodSince, useAuditEntities, useAuditLog, type AuditLogEntry, type Period } from '../../../queries/adminLogs';
import { radius, useTokens } from '../../../theme/tokens';
import { plural } from '../../../utils/difficulty';
import { EmptyState, SearchInput } from '../../ui';
import { SectionHeader } from '../common';
import { PERIODS, formatFull, formatRelative } from '../Activity/format';

const COLUMNS = 7;
const METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
const METHOD_LABEL: Record<string, string> = { POST: 'создание', PUT: 'изменение', PATCH: 'изменение', DELETE: 'удаление' };

const MethodChip = ({ method }: { method: string }) => {
  const { c } = useTokens();
  const color = method === 'POST' ? c.success : method === 'DELETE' ? c.danger : method === 'PUT' || method === 'PATCH' ? c.warning : c.textMuted;
  return (
    <Tooltip title={METHOD_LABEL[method] ?? method}>
      <Chip
        size="small"
        label={method}
        sx={{ fontFamily: 'monospace', fontWeight: 600, color, backgroundColor: alpha(color, 0.12), borderColor: alpha(color, 0.3) }}
      />
    </Tooltip>
  );
};

const splitAction = (action: string) => {
  const space = action.indexOf(' ');
  return space > 0 ? { method: action.slice(0, space), path: action.slice(space + 1) } : { method: '', path: action };
};

const show = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isChange = (v: unknown): v is { from?: unknown; to?: unknown } => isRecord(v) && ('from' in v || 'to' in v) && Object.keys(v).every((k) => k === 'from' || k === 'to');

const KeyValueList = ({ data }: { data: Record<string, unknown> }) => (
  <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(120px, max-content) 1fr', columnGap: 2, rowGap: 0.5 }}>
    {Object.entries(data).map(([key, value]) => (
      <Fragment key={key}>
        <Typography component="dt" variant="caption" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
          {key}
        </Typography>
        <Typography component="dd" variant="body2" sx={{ m: 0, wordBreak: 'break-word' }}>
          {show(value)}
        </Typography>
      </Fragment>
    ))}
  </Box>
);

/** diff: {поле: {from,to}} — таблица «было → стало»; {created|deleted: {...}} — список; иначе JSON. */
const DiffView = ({ diff }: { diff: Record<string, unknown> | null }) => {
  const { c } = useTokens();
  if (!diff || Object.keys(diff).length === 0) return <Typography variant="body2" color="text.secondary">Изменения не записаны</Typography>;

  const wrapper = Object.keys(diff).length === 1 ? Object.keys(diff)[0] : null;
  if (wrapper && (wrapper === 'created' || wrapper === 'deleted') && isRecord(diff[wrapper])) {
    return (
      <Box>
        <Typography variant="caption" sx={{ fontWeight: 600, color: wrapper === 'created' ? c.success : c.danger }}>
          {wrapper === 'created' ? 'Создано' : 'Удалено'}
        </Typography>
        <Box sx={{ mt: 0.5 }}>
          <KeyValueList data={diff[wrapper] as Record<string, unknown>} />
        </Box>
      </Box>
    );
  }

  const changes = Object.entries(diff).filter(([, v]) => isChange(v));
  const rest = Object.fromEntries(Object.entries(diff).filter(([, v]) => !isChange(v)));
  if (changes.length === 0) {
    return (
      <Box component="pre" sx={{ m: 0, p: 1.5, fontSize: 12, overflowX: 'auto', backgroundColor: c.codeBg, borderRadius: `${radius.md}px` }}>
        {JSON.stringify(diff, null, 2)}
      </Box>
    );
  }
  return (
    <Stack spacing={1}>
      <Table size="small" aria-label="Изменения">
        <TableHead>
          <TableRow>
            <TableCell>Поле</TableCell>
            <TableCell>Было</TableCell>
            <TableCell>Стало</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map(([field, value]) => {
            const change = value as { from?: unknown; to?: unknown };
            return (
              <TableRow key={field}>
                <TableCell sx={{ fontFamily: 'monospace' }}>{field}</TableCell>
                <TableCell sx={{ color: c.danger, wordBreak: 'break-word' }}>{show(change.from)}</TableCell>
                <TableCell sx={{ color: c.success, wordBreak: 'break-word' }}>{show(change.to)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {Object.keys(rest).length > 0 && <KeyValueList data={rest} />}
    </Stack>
  );
};

const AuditRow = ({ entry }: { entry: AuditLogEntry }) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(false);
  const { method, path } = splitAction(entry.action);
  return (
    <>
      <TableRow hover sx={{ '& > td': { borderBottom: open ? 'none' : undefined } }}>
        <TableCell padding="checkbox">
          <IconButton size="small" aria-label={open ? 'Свернуть' : 'Подробнее'} onClick={() => setOpen((v) => !v)}>
            {open ? <CollapseIcon fontSize="small" /> : <ExpandIcon fontSize="small" />}
          </IconButton>
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          <Tooltip title={formatFull(entry.created_at)}>
            <span>{formatRelative(entry.created_at)}</span>
          </Tooltip>
        </TableCell>
        <TableCell>
          <Typography variant="body2" noWrap sx={{ maxWidth: 200 }} title={entry.actor_email ?? undefined}>
            {entry.actor_email ?? '—'}
          </Typography>
        </TableCell>
        <TableCell>{method ? <MethodChip method={method} /> : '—'}</TableCell>
        <TableCell sx={{ minWidth: 220 }}>
          <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 12.5, overflowWrap: 'anywhere' }}>
            {path}
          </Typography>
        </TableCell>
        <TableCell>
          <Typography variant="body2">{entry.entity}</Typography>
          {entry.entity_id && (
            <Tooltip title={entry.entity_id}>
              <Typography variant="caption" color="text.secondary" component="div" noWrap sx={{ fontFamily: 'monospace', maxWidth: 140 }}>
                {entry.entity_id}
              </Typography>
            </Tooltip>
          )}
        </TableCell>
        <TableCell sx={{ fontFamily: 'monospace', fontSize: 12.5, whiteSpace: 'nowrap' }}>{entry.ip ?? '—'}</TableCell>
      </TableRow>
      <TableRow>
        <TableCell colSpan={COLUMNS} sx={{ py: 0, ...(open ? {} : { borderBottom: 'none' }) }}>
          <Collapse in={open} timeout="auto" unmountOnExit>
            <Box sx={{ py: 2, px: { xs: 0, sm: 1 } }}>
              <DiffView diff={entry.diff} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.5, sm: 3 }} sx={{ mt: 1.5, color: c.textMuted }}>
                <Typography variant="caption">Браузер: {entry.user_agent ?? '—'}</Typography>
                <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                  request_id: {entry.request_id ?? '—'}
                </Typography>
              </Stack>
            </Box>
          </Collapse>
        </TableCell>
      </TableRow>
    </>
  );
};

export const AdminAuditLog: React.FC = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ADMIN_PAGE_SIZES[1]);
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  const [entity, setEntity] = useState('');
  const [method, setMethod] = useState('');
  const [period, setPeriod] = useState<Period>('30d');
  const [since, setSince] = useState(() => periodSince('30d'));
  // Любой фильтр сбрасывает страницу на первую.
  const filterKey = `${q}|${entity}|${method}|${since ?? ''}`;
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (lastFilterKey !== filterKey) {
    setLastFilterKey(filterKey);
    setPage(1);
  }

  const query = useAuditLog({ page, limit: pageSize, q, entity, method, since });
  const entities = useAuditEntities().data ?? [];
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  return (
    <Box>
      <SectionHeader
        title="Журнал действий"
        count={query.data ? `${total} ${plural(total, ['запись', 'записи', 'записей'])} · все изменения админов, с IP и браузером` : undefined}
      />

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <SearchInput value={search} onChange={setSearch} placeholder="Поиск по админу, пути или ID" maxLength={200} />
        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel id="audit-entity">Сущность</InputLabel>
          <Select labelId="audit-entity" label="Сущность" value={entity} onChange={(e) => setEntity(e.target.value)}>
            <MenuItem value="">Все</MenuItem>
            {entities.map((e) => (
              <MenuItem key={e} value={e}>
                {e}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel id="audit-method">Действие</InputLabel>
          <Select labelId="audit-method" label="Действие" value={method} onChange={(e) => setMethod(e.target.value)}>
            <MenuItem value="">Все</MenuItem>
            {METHODS.map((m) => (
              <MenuItem key={m} value={m}>
                {m} · {METHOD_LABEL[m]}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel id="audit-period">Период</InputLabel>
          <Select
            labelId="audit-period"
            label="Период"
            value={period}
            onChange={(e) => {
              const next = e.target.value as Period;
              setPeriod(next);
              setSince(periodSince(next));
            }}
          >
            {PERIODS.map((p) => (
              <MenuItem key={p.value} value={p.value}>
                {p.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      {query.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Не удалось загрузить журнал. Попробуйте ещё раз.
        </Alert>
      )}

      {!query.isPending && items.length === 0 ? (
        <EmptyState compact icon={<AuditIcon />} title="Записей нет" description="Админы ничего не меняли за этот период или фильтры слишком узкие." />
      ) : (
        <TableContainer sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
          <Table size="small" aria-label="Журнал действий администраторов" sx={{ minWidth: 860 }}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox" />
                <TableCell>Когда</TableCell>
                <TableCell>Админ</TableCell>
                <TableCell>Метод</TableCell>
                <TableCell>Путь</TableCell>
                <TableCell>Объект</TableCell>
                <TableCell>IP</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {query.isPending ? (
                <TableRow>
                  <TableCell colSpan={COLUMNS} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={24} />
                  </TableCell>
                </TableRow>
              ) : (
                items.map((entry) => <AuditRow key={entry.id} entry={entry} />)
              )}
            </TableBody>
          </Table>
          <TablePagination
            component="div"
            count={total}
            page={page - 1}
            onPageChange={(_, p) => setPage(p + 1)}
            rowsPerPage={pageSize}
            rowsPerPageOptions={ADMIN_PAGE_SIZES}
            onRowsPerPageChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            labelRowsPerPage="На странице:"
            labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
          />
        </TableContainer>
      )}
    </Box>
  );
};
