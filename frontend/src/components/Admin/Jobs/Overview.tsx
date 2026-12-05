import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import { PlayArrow } from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import { useJobsAdmin, useStartRun } from '../../../queries/jobs';
import { keys } from '../../../queries/keys';
import type { JobRun, JobsAdminOverview } from '../../../types/jobs';
import { errorText } from '../../../pages/BillingPage/format';
import { dateTime } from '../../../pages/JobsPage/format';
import {
  capitalize,
  duration,
  elapsed,
  fmt,
  isActive,
  plural,
  progressText,
  stat,
  triggerLabel,
} from './format';
import { Card } from './parts';
import { SIDE_COLOR, SIDE_LABEL, SIDE_TITLE, SIDES, useNow, type ErrorKind } from './kinds';

const RUN_STATUS: Record<
  JobRun['status'],
  { label: string; color: 'default' | 'info' | 'success' | 'error' }
> = {
  queued: { label: 'В очереди', color: 'default' },
  running: { label: 'Идёт', color: 'info' },
  succeeded: { label: 'Готово', color: 'success' },
  failed: { label: 'Ошибка', color: 'error' },
};

// Запуск в очереди дольше этого — воркер, похоже, не работает
const QUEUE_WARN_MS = 3 * 60_000;

const Line = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Box sx={{ py: 1.25, '&:not(:first-of-type)': { borderTop: 1, borderColor: 'divider' } }}>
    <Typography
      variant="overline"
      color="text.secondary"
      sx={{ display: 'block', lineHeight: 1.6 }}
    >
      {title}
    </Typography>
    {children}
  </Box>
);

/** «Сейчас»: что происходит со сбором прямо сейчас. */
const NowLine = ({ o, now }: { o: JobsAdminOverview; now: number }) => {
  const run = o.active_run;
  if (!run) {
    return (
      <Typography variant="body2">
        Сбор сейчас не идёт.
        {!o.schedule_enabled
          ? ' Плановый сбор выключен (JOBS_SCHEDULE_ENABLED=false), только ручной запуск.'
          : o.next_scheduled_at
            ? ` Следующий плановый — около ${dateTime(o.next_scheduled_at)} (раз в ${o.interval_hours} ч).`
            : ' Полных сборов ещё не было: jobs-worker поставит плановый в течение минуты после старта.'}
      </Typography>
    );
  }
  if (run.status === 'queued') {
    const waiting = now - new Date(run.created_at).getTime();
    return (
      <>
        <Typography variant="body2">
          Запуск {triggerLabel(run)} в очереди с {dateTime(run.created_at)}
          {run.retry_of ? ' — повтор сбора, прерванного перезапуском воркера' : ''}. jobs-worker
          берёт его в течение минуты.
        </Typography>
        {waiting > QUEUE_WARN_MS && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            Запуск ждёт уже {duration(waiting / 1000)}: похоже, jobs-worker не работает. Проверьте
            контейнер: <code>docker compose -f docker-compose.prod.yml ps jobs-worker</code> и его
            логи.
          </Alert>
        )}
      </>
    );
  }
  const p = run.progress;
  const seconds = elapsed(run, now) ?? 0;
  if (run.stalled) {
    return (
      <Alert severity="error">
        {run.stalled}. Последний ход: {p ? progressText(p) : 'нет данных'}. Нажмите «Собрать всё» —
        зависший запуск будет помечен ошибкой, а новый встанет в очередь. Если воркер не поднимется,
        проверьте <code>docker compose -f docker-compose.prod.yml logs jobs-worker</code>.
      </Alert>
    );
  }
  return (
    <>
      <Typography variant="body2">
        Идёт сбор {triggerLabel(run)}
        {run.source_ids
          ? ` по ${run.source_ids.length} ${plural(run.source_ids.length, ['источнику', 'источникам', 'источникам'])}`
          : ''}
        {run.retry_of ? ' (повтор после перезапуска воркера)' : ''} — {duration(seconds)}.{' '}
        {p ? `${capitalize(progressText(p))}.` : 'Воркер готовит список источников…'}
      </Typography>
      <LinearProgress
        sx={{ mt: 1, height: 6, borderRadius: 3 }}
        variant={p && p.total && p.phase === 'fetching' ? 'determinate' : 'indeterminate'}
        value={p && p.total ? (100 * p.done) / p.total : 0}
        aria-label="Ход сбора"
      />
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {p?.last ? `Последний ответивший: ${p.last}. ` : ''}
        {run.heartbeat_at
          ? `Воркер отмечался ${duration((now - new Date(run.heartbeat_at).getTime()) / 1000)} назад. `
          : ''}
        Страница обновляется сама каждые 5 секунд.
      </Typography>
    </>
  );
};

const LastSuccess = ({ run }: { run: JobRun | null }) => {
  if (!run) return <Typography variant="body2">Успешных полных сборов ещё не было.</Typography>;
  const fetched = stat(run, 'fetched');
  const selected = stat(run, 'selected');
  const added = stat(run, 'new');
  const closed = stat(run, 'closed');
  const seconds = stat(run, 'seconds');
  return (
    <Typography variant="body2">
      {run.finished_at ? dateTime(run.finished_at) : dateTime(run.created_at)}, {triggerLabel(run)}
      {seconds != null ? `, шёл ${duration(seconds)}` : ''}.
      {fetched != null && selected != null && (
        <>
          {' '}
          Собрано {fmt(fetched)} {plural(fetched, ['вакансия', 'вакансии', 'вакансий'])}, в ленту
          прошло {fmt(selected)} — остальные отсеяли фильтры VacPar (название роли, регион, оценка
          от 20 из 100).
        </>
      )}
      {added != null && closed != null && (
        <>
          {' '}
          Новых {fmt(added)}, закрыто {fmt(closed)} (пропали у ответивших источников).
        </>
      )}
    </Typography>
  );
};

const SourcesLine = ({
  o,
  kind,
  onKind,
}: {
  o: JobsAdminOverview;
  kind: ErrorKind | '';
  onKind: (k: ErrorKind | '') => void;
}) => {
  const kinds = o.error_kinds.filter((k) => k.count > 0).sort((a, b) => b.count - a.count);
  return (
    <>
      <Typography variant="body2">
        Включено {fmt(o.sources_enabled)} из {fmt(o.sources_total)}
        {o.sources_manual
          ? ` (${fmt(o.sources_manual)} — только ссылка на карьерный сайт, без автосбора)`
          : ''}
        . Открытых вакансий в ленте — {fmt(o.postings_open)}.{' '}
        {o.sources_failing > 0
          ? `При последней проверке не ответили ${fmt(o.sources_failing)} ${plural(o.sources_failing, ['источник', 'источника', 'источников'])}:`
          : 'При последней проверке ответили все включённые источники.'}
        {o.sources_auto_disabled > 0 &&
          ` Выключены сборщиком после серии ошибок — ${fmt(o.sources_auto_disabled)}.`}
      </Typography>
      {kinds.length > 0 && (
        <Stack spacing={0.75} sx={{ mt: 1 }} role="group" aria-label="Ошибки источников по типам">
          {SIDES.map((side) => {
            const group = kinds.filter((k) => k.side === side);
            if (!group.length) return null;
            return (
              <Stack
                key={side}
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1}
                alignItems={{ sm: 'center' }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ minWidth: 190 }}>
                  {SIDE_TITLE[side]} · {group.reduce((n, k) => n + k.count, 0)}
                </Typography>
                <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
                  {group.map((k) => (
                    <Tooltip key={k.kind} describeChild title={k.hint}>
                      <Chip
                        size="small"
                        color={SIDE_COLOR[k.side]}
                        variant={kind === k.kind ? 'filled' : 'outlined'}
                        label={`${k.label} · ${k.count}`}
                        onClick={() => onKind(kind === k.kind ? '' : k.kind)}
                        aria-pressed={kind === k.kind}
                      />
                    </Tooltip>
                  ))}
                </Stack>
              </Stack>
            );
          })}
        </Stack>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        Нажмите на тип — ниже останутся только эти источники, с объяснением и исходным текстом
        ошибки. Источник с ошибкой сохраняет прежние вакансии; ответивший закрывает те, которых
        больше нет.
        {o.auto_disable_after > 0 &&
          ` После ${o.auto_disable_after} ошибок подряд постоянного типа (403, 404, сертификат, формат страницы) источник выключается сам, его вакансии остаются.`}
      </Typography>
    </>
  );
};

type ErrorGroup = NonNullable<JobRun['error_groups']>[number];

// Сколько источников группы показывать сразу; остальные — по кнопке
const GROUP_PREVIEW = 8;

const RunErrorGroup = ({ group }: { group: ErrorGroup }) => {
  const [all, setAll] = useState(false);
  const items = all ? group.items : group.items.slice(0, GROUP_PREVIEW);
  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center">
        <Chip
          size="small"
          color={SIDE_COLOR[group.side]}
          label={`${group.label} · ${group.count}`}
        />
        <Typography variant="caption" color="text.secondary">
          {SIDE_LABEL[group.side]}
        </Typography>
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {group.hint}
      </Typography>
      <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
        {items.map((item, i) => (
          <Typography
            key={`${item.platform}:${item.slug}:${i}`}
            component="li"
            variant="caption"
            sx={{ overflowWrap: 'anywhere' }}
          >
            <b>{item.company ?? item.slug}</b> ({item.platform}:{item.slug}) —{' '}
            <span style={{ fontFamily: 'monospace' }}>{item.error}</span>
          </Typography>
        ))}
      </Box>
      {group.items.length > GROUP_PREVIEW && (
        <Button size="small" onClick={() => setAll((v) => !v)} sx={{ mt: 0.25 }}>
          {all ? 'Свернуть' : `Показать все ${group.items.length}`}
        </Button>
      )}
    </Box>
  );
};

const RunErrors = ({ run }: { run: JobRun }) => (
  <Stack spacing={1.5}>
    {run.error && (
      <Typography variant="body2" color="error" sx={{ overflowWrap: 'anywhere' }}>
        {run.error}
      </Typography>
    )}
    {(run.error_groups ?? []).map((g) => (
      <RunErrorGroup key={g.kind} group={g} />
    ))}
  </Stack>
);

const RunRow = ({ run, now }: { run: JobRun; now: number }) => {
  const [open, setOpen] = useState(false);
  const status = run.stalled ? { label: 'Завис', color: 'error' as const } : RUN_STATUS[run.status];
  const p = run.progress;
  const failed = stat(run, 'failed');
  const selected = stat(run, 'selected');
  const fetched = stat(run, 'fetched');
  const seconds = isActive(run) ? elapsed(run, now) : (stat(run, 'seconds') ?? elapsed(run, now));
  const hasErrors = (run.error_groups ?? []).length > 0 || !!run.error;
  return (
    <>
      <TableRow>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>{dateTime(run.created_at)}</TableCell>
        <TableCell>
          {triggerLabel(run)}
          {run.source_ids &&
            ` · ${run.source_ids.length} ${plural(run.source_ids.length, ['источник', 'источника', 'источников'])}`}
          {run.retry_of && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              повтор после перезапуска воркера
            </Typography>
          )}
        </TableCell>
        <TableCell>
          <Tooltip title={run.stalled ?? run.error ?? ''}>
            <Chip size="small" color={status.color} label={status.label} />
          </Tooltip>
        </TableCell>
        <TableCell sx={{ minWidth: 180 }}>
          {stat(run, 'sources') != null ? (
            `${fmt(stat(run, 'ok') ?? 0)} ok · ${fmt(stat(run, 'empty') ?? 0)} пусто · ${fmt(failed ?? 0)} ${plural(failed ?? 0, ['ошибка', 'ошибки', 'ошибок'])}`
          ) : p ? (
            <>
              {fmt(p.done)} из {fmt(p.total)}
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                ok {p.ok} · пусто {p.empty} · ошибок {p.failed}
              </Typography>
            </>
          ) : (
            '—'
          )}
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {selected != null && fetched != null ? (
            <Tooltip
              title={`Собрано ${fmt(fetched)}, прошли фильтры VacPar ${fmt(selected)}; новых ${stat(run, 'new') ?? 0}, закрыто ${stat(run, 'closed') ?? 0}`}
            >
              <span>
                {fmt(selected)} из {fmt(fetched)} · +{fmt(stat(run, 'new') ?? 0)} / −
                {fmt(stat(run, 'closed') ?? 0)}
              </span>
            </Tooltip>
          ) : (
            '—'
          )}
        </TableCell>
        <TableCell sx={{ whiteSpace: 'nowrap' }}>
          {seconds != null ? duration(seconds) : '—'}
        </TableCell>
        <TableCell>
          {hasErrors && (
            <Button size="small" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? 'Скрыть' : failed ? `Ошибки (${failed})` : 'Ошибка'}
            </Button>
          )}
        </TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={7}>
            <RunErrors run={run} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
};

export const Overview = ({
  kind,
  onKind,
}: {
  kind: ErrorKind | '';
  onKind: (k: ErrorKind | '') => void;
}) => {
  const overview = useJobsAdmin();
  const start = useStartRun();
  const qc = useQueryClient();
  const active = overview.data?.active_run ?? null;
  const now = useNow(!!active);
  // Сбор закончился — источники и лента поменялись
  const wasActive = useRef(false);
  useEffect(() => {
    if (wasActive.current && !active) void qc.invalidateQueries({ queryKey: keys.admin('jobs') });
    wasActive.current = !!active;
  }, [active, qc]);

  if (overview.isPending) return <Skeleton variant="rounded" height={260} />;
  if (overview.isError) return <Alert severity="error">Не удалось загрузить сводку сбора.</Alert>;
  const o = overview.data;
  const blocked = !!active && !active.stalled;

  return (
    <Card
      title="Сбор"
      action={
        <Button
          variant="contained"
          startIcon={<PlayArrow />}
          disabled={blocked || start.isPending}
          onClick={() => start.mutate(undefined)}
        >
          {blocked ? (active.status === 'queued' ? 'В очереди…' : 'Сбор идёт…') : 'Собрать всё'}
        </Button>
      }
    >
      <Line title="Сейчас">
        <NowLine o={o} now={now} />
      </Line>
      <Line title="Последний успешный полный сбор">
        <LastSuccess run={o.last_success} />
      </Line>
      <Line title="Источники">
        <SourcesLine o={o} kind={kind} onKind={onKind} />
      </Line>
      {start.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(start.error, 'Не удалось запустить сбор')}
        </Alert>
      )}
      {o.runs.length > 0 && (
        <TableContainer sx={{ mt: 1.5 }}>
          <Table size="small" aria-label="Запуски сбора">
            <TableHead>
              <TableRow>
                <TableCell>Создан</TableCell>
                <TableCell>Запуск</TableCell>
                <TableCell>Статус</TableCell>
                <TableCell>Источники</TableCell>
                <TableCell>
                  <Tooltip title="Прошли фильтры VacPar из всех собранных · новых / закрытых">
                    <span>Вакансии</span>
                  </Tooltip>
                </TableCell>
                <TableCell>Длительность</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {o.runs.map((r) => (
                <RunRow key={r.id} run={r} now={now} />
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};
