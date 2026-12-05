import { useState } from 'react';
import { Alert, Box, ButtonBase, Stack, Typography } from '@mui/material';
import {
  CancelRounded as FailIcon,
  CheckCircleRounded as PassIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  RemoveCircleOutlineRounded as SkipIcon,
  TimerOutlined as TimeoutIcon,
} from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { callText, pyFromJson, pyValue, type CaseResult, type PracticeTask, type RunOutcome, type SqlTask } from './task';
import { CASE_TIMEOUT_MS } from './runner';
import { SqlTableView } from './SqlTableView';

const Pre = ({ children, color }: { children: string; color?: string }) => {
  const { c } = useTokens();
  return (
    <Box
      component="pre"
      sx={{
        m: 0, mt: 0.5, p: 1.25, fontFamily: fonts.mono, fontSize: '0.8125rem', lineHeight: 1.55,
        whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 260, overflow: 'auto',
        bgcolor: c.codeBg, color: color ?? c.text, border: `1px solid ${c.border}`, borderRadius: `${radius.sm}px`,
      }}
    >
      {children}
    </Box>
  );
};

const Field = ({ label, children, color }: { label: string; children: string; color?: string }) => (
  <Box sx={{ mt: 1 }}>
    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
      {label}
    </Typography>
    <Pre color={color}>{children}</Pre>
  </Box>
);

const STATUS_TEXT: Record<CaseResult['status'], string> = {
  pass: 'пройден',
  fail: 'неверный ответ',
  error: 'исключение',
  timeout: `дольше ${CASE_TIMEOUT_MS / 1000} с`,
  skipped: 'не запускался',
};

const Label = ({ children }: { children: string }) => (
  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontWeight: 600 }}>
    {children}
  </Typography>
);

/** Подробности SQL-теста: данные, ожидаемые и полученные строки; несовпавшие подсвечены. */
const SqlCaseDetails = ({ task, result }: { task: SqlTask; result: CaseResult }) => {
  const { c } = useTokens();
  const test = task.cases[result.index];
  const failed = result.status !== 'pass';
  return (
    <>
      {result.input && result.input.length > 0 && (
        <>
          <Label>Данные теста</Label>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
            {result.input.map((t) => (
              <Box key={t.name} sx={{ minWidth: 0, maxWidth: '100%' }}>
                <SqlTableView caption={t.name} columns={t.columns} rows={t.rows} total={t.total} />
              </Box>
            ))}
          </Box>
        </>
      )}
      {test && (
        <>
          <Label>{result.missing?.length ? 'Ожидалось (красным — строки, которых нет в результате)' : 'Ожидалось'}</Label>
          <SqlTableView columns={task.columns} rows={test.expected} marked={result.missing} label="Ожидаемые строки" />
        </>
      )}
      {result.table && (
        <>
          <Label>{result.extra?.length ? 'Получено (красным — лишние или не на своём месте)' : 'Получено'}</Label>
          <SqlTableView columns={result.table.columns} rows={result.table.rows} total={result.table.total} marked={failed ? result.extra : undefined} label="Полученные строки" />
        </>
      )}
      {result.note && <Field label="Почему не сошлось" color={c.danger}>{result.note}</Field>}
      {result.error && (
        <Field label="Ошибка" color={c.danger}>
          {result.error}
        </Field>
      )}
    </>
  );
};

const CaseRow = ({ task, result, defaultOpen }: { task: PracticeTask; result: CaseResult; defaultOpen: boolean }) => {
  const { c } = useTokens();
  const [open, setOpen] = useState(defaultOpen);
  const test = task.cases[result.index];
  const color = result.status === 'pass' ? c.success : result.status === 'skipped' ? c.textSubtle : result.status === 'timeout' ? c.warning : c.danger;
  const Icon = result.status === 'pass' ? PassIcon : result.status === 'skipped' ? SkipIcon : result.status === 'timeout' ? TimeoutIcon : FailIcon;
  const expandable = result.status !== 'skipped';
  return (
    <Box component="li" sx={{ listStyle: 'none', borderTop: `1px solid ${c.border}`, '&:first-of-type': { borderTop: 'none' } }}>
      <ButtonBase
        onClick={() => setOpen((v) => !v)}
        disabled={!expandable}
        aria-expanded={expandable ? open : undefined}
        sx={{ width: '100%', justifyContent: 'flex-start', gap: 1, px: 1.5, py: 1, textAlign: 'left', borderRadius: `${radius.sm}px`, '&:hover': { bgcolor: c.surfaceHover } }}
      >
        <Icon sx={{ fontSize: 18, color }} aria-hidden />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          Тест {result.index + 1}
          {test?.example ? ' · пример' : ''}
        </Typography>
        <Typography variant="body2" sx={{ color, minWidth: 0 }}>
          {STATUS_TEXT[result.status]}
        </Typography>
        {result.ms !== undefined && result.status !== 'skipped' && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 'auto', fontVariantNumeric: 'tabular-nums' }}>
            {result.ms} мс
          </Typography>
        )}
        {expandable && (open ? <ExpandLessIcon fontSize="small" sx={{ ml: result.ms === undefined ? 'auto' : 0, color: c.textMuted }} /> : <ExpandMoreIcon fontSize="small" sx={{ ml: result.ms === undefined ? 'auto' : 0, color: c.textMuted }} />)}
      </ButtonBase>
      {open && expandable && test && task.lang === 'sql' && (
        <Box sx={{ px: 1.5, pb: 1.5 }}>
          <SqlCaseDetails task={task} result={result} />
        </Box>
      )}
      {open && expandable && test && task.lang !== 'sql' && 'args' in test && (
        <Box sx={{ px: 1.5, pb: 1.5 }}>
          <Field label="Вызов">{callText(task.entry, test.args)}</Field>
          <Field label="Ожидалось">{pyValue(test.expected)}</Field>
          {result.status !== 'timeout' && result.status !== 'error' && (
            <Field label="Получено" color={result.status === 'pass' ? undefined : c.danger}>
              {pyFromJson(result.got)}
            </Field>
          )}
          {result.error && (
            <Field label="Ошибка" color={c.danger}>
              {result.error}
            </Field>
          )}
          {result.stdout && <Field label="Вывод print">{result.stdout}</Field>}
        </Box>
      )}
    </Box>
  );
};

/** Результат запуска: сводка и список тестов; первый упавший тест раскрыт. */
export const TestResults = ({ task, outcome }: { task: PracticeTask; outcome: RunOutcome }) => {
  const { c } = useTokens();
  const firstFailed = outcome.results.find((r) => r.status !== 'pass' && r.status !== 'skipped')?.index;
  const all = outcome.passed === outcome.total && !outcome.loadError;
  const what = outcome.kind === 'examples' ? 'Примеры' : 'Тесты';
  return (
    <Box role="region" aria-label="Результаты тестов" sx={{ mt: 2 }}>
      {outcome.loadError ? (
        <Alert severity="error" sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}>
          {task.lang === 'sql' ? 'Запрос не выполнился — тесты не запускались.' : 'Код не выполнился — тесты не запускались.'}
          <Pre color={c.danger}>{outcome.loadError}</Pre>
        </Alert>
      ) : (
        <Stack direction="row" spacing={1} alignItems="center" role="status" sx={{ mb: 1 }}>
          {all ? <PassIcon sx={{ color: c.success }} /> : <FailIcon sx={{ color: outcome.stopped ? c.textSubtle : c.danger }} />}
          <Typography sx={{ fontWeight: 650 }}>
            {what}: пройдено {outcome.passed} из {outcome.total}
            {outcome.stopped ? ' · остановлено' : ''}
          </Typography>
        </Stack>
      )}
      {outcome.stdout && <Field label="Вывод print при загрузке кода">{outcome.stdout}</Field>}
      {outcome.results.length > 0 && (
        <Box component="ul" sx={{ m: 0, mt: 1, p: 0.5, border: `1px solid ${c.border}`, borderRadius: `${radius.md}px`, bgcolor: c.surface }}>
          {outcome.results.map((r) => (
            <CaseRow key={r.index} task={task} result={r} defaultOpen={r.index === firstFailed} />
          ))}
        </Box>
      )}
    </Box>
  );
};
