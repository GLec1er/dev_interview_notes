import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Box, Button, CircularProgress, LinearProgress, Stack, Typography } from '@mui/material';
import {
  FactCheckOutlined as CheckIcon,
  PlayArrowRounded as RunIcon,
  RestartAltRounded as ResetIcon,
  StopRounded as StopIcon,
} from '@mui/icons-material';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { bitSay, holdBitMood } from '../ui/bitVoice';
import { fonts, radius, useTokens } from '../../theme/tokens';
import { runLine } from './lines';
import { getRunner, RunnerUnavailableError } from './runner';
import { callText, casesFor, pyValue, taskLang, type PracticeLang, type PracticeTask, type PythonTask, type RunKind, type RunOutcome } from './task';
import { TestResults } from './TestResults';
import { SqlTaskBrief } from './SqlTaskBrief';

// Редактор (CodeMirror) — отдельный чанк: грузится, только когда задачу открыли
const CodeEditor = lazy(() => import('./CodeEditor'));

export interface CodeRunnerProps {
  task: PracticeTask;
  code: string;
  onCodeChange: (code: string) => void;
  /** page — «Запустить» и «Проверить» сколько угодно; interview — «Сдать код» один раз. */
  variant?: 'page' | 'interview';
  /** Прогон всех тестов закончен («Проверить» или «Сдать код»). */
  onChecked?: (outcome: RunOutcome) => void;
  /** interview: код уже сдан — кнопки сдачи нет. */
  submitted?: boolean;
  /** Редактирование и запуск закрыты (эталон подсмотрен). */
  disabled?: boolean;
  /** Результат, который показать сразу (сохранённая сдача в собеседовании). */
  initialOutcome?: RunOutcome | null;
}

const FallbackEditor = ({ code }: { code: string }) => {
  const { c } = useTokens();
  return (
    <Box
      component="pre"
      aria-busy
      sx={{ m: 0, minHeight: 222, p: '12px 16px', fontFamily: fonts.mono, fontSize: '14px', lineHeight: 1.6, bgcolor: c.codeBg, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, color: c.textMuted, overflow: 'auto' }}
    >
      {code}
    </Box>
  );
};

const LOADING_TEXT: Record<PracticeLang, string> = {
  python: 'Загружаем Python в браузер — около 6 МБ, только в первый раз. Код можно писать уже сейчас.',
  sql: 'Загружаем PostgreSQL в браузер — около 4 МБ, только в первый раз. Запрос можно писать уже сейчас.',
};

const PythonExamples = ({ task }: { task: PythonTask }) => {
  const { c } = useTokens();
  const examples = casesFor(task, 'examples');
  if (examples.length === 0) return null;
  return (
    <Box sx={{ mb: 1.5 }}>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
        {examples.length > 1 ? 'Примеры' : 'Пример'}
      </Typography>
      <Box component="ul" sx={{ m: 0, mt: 0.5, p: 0, listStyle: 'none', display: 'grid', gap: 0.5 }}>
        {examples.map((ex) => (
          <Box component="li" key={ex.index} sx={{ fontFamily: fonts.mono, fontSize: '0.8125rem', color: c.textMuted, overflowWrap: 'anywhere' }}>
            {callText(task.entry, ex.args)} <Box component="span" sx={{ color: c.textSubtle }}>→</Box> <Box component="span" sx={{ color: c.text }}>{pyValue(ex.expected)}</Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
};

/** Редактор с запуском кода (Python или SQL) в браузере и проверкой на тестах задачи. */
export const CodeRunner = ({ task, code, onCodeChange, variant = 'page', onChecked, submitted = false, disabled = false, initialOutcome = null }: CodeRunnerProps) => {
  const { c } = useTokens();
  const lang = taskLang(task);
  const runner = getRunner(lang);
  const { status, error } = useSyncExternalStore(runner.subscribe, runner.getSnapshot);
  const [outcome, setOutcome] = useState<RunOutcome | null>(initialOutcome);
  const [runs, setRuns] = useState(0);
  const [running, setRunning] = useState<RunKind | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const mine = useRef(false);

  // Открыли задачу — Python начинает грузиться сразу, к первому запуску он уже готов
  useEffect(() => {
    runner.warmUp().catch(() => {});
    return () => {
      // ушли со страницы посреди прогона: останавливаем свой запуск
      if (mine.current) runner.stop();
    };
  }, [runner]);

  useEffect(() => (running ? holdBitMood('thinking') : undefined), [running]);

  const checkLabel = variant === 'interview' ? 'Сдать код' : 'Проверить';
  const busy = running !== null;
  const unavailable = status === 'failed';

  const run = async (kind: RunKind) => {
    if (busy || disabled) return;
    setRunning(kind);
    mine.current = true;
    try {
      const result = await runner.run(task, code, kind, (partial) => setOutcome(partial));
      setOutcome(result);
      setRuns((n) => n + 1);
      const line = runLine(result, checkLabel, lang);
      if (line) bitSay(line.text, line.tone, line.move ? { move: line.move } : undefined);
      if (kind === 'all' && !result.stopped) onChecked?.(result);
    } catch (err) {
      if (!(err instanceof RunnerUnavailableError)) console.error('Code run failed:', err);
    } finally {
      mine.current = false;
      setRunning(null);
    }
  };

  const reset = () => {
    setConfirmReset(false);
    onCodeChange(task.starter);
    setOutcome(null);
  };

  return (
    <Box>
      {task.lang === 'sql' ? <SqlTaskBrief task={task} runner={runner} /> : <PythonExamples task={task} />}

      <Suspense fallback={<FallbackEditor code={code} />}>
        <CodeEditor
          value={code}
          onChange={onCodeChange}
          onRun={() => void run('examples')}
          readOnly={disabled}
          lang={lang}
          ariaLabel={task.lang === 'sql' ? 'Решение: SQL-запрос' : `Решение: функция ${task.entry}`}
        />
      </Suspense>

      {status === 'loading' && (
        <Box role="status" sx={{ mt: 1.5 }}>
          <LinearProgress sx={{ borderRadius: 1, height: 3 }} />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
            {LOADING_TEXT[lang]}
          </Typography>
        </Box>
      )}

      {unavailable && (
        <Alert
          severity="warning"
          sx={{ mt: 1.5 }}
          action={
            typeof WebAssembly !== 'undefined' ? (
              <Button color="inherit" size="small" onClick={() => runner.warmUp().catch(() => {})}>
                Повторить
              </Button>
            ) : undefined
          }
        >
          {error} Код сохраняется — можно решить задачу и запустить позже.
        </Alert>
      )}

      <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: 'wrap', rowGap: 1 }} alignItems="center">
        {busy ? (
          <Button variant="outlined" color="inherit" onClick={() => runner.stop()} startIcon={<StopIcon />}>
            Стоп
          </Button>
        ) : (
          <Button variant="outlined" onClick={() => void run('examples')} disabled={disabled || unavailable} startIcon={<RunIcon />}>
            Запустить
          </Button>
        )}
        {!(variant === 'interview' && submitted) && (
          <Button
            variant="contained"
            onClick={() => void run('all')}
            disabled={busy || disabled || unavailable}
            startIcon={running === 'all' ? <CircularProgress size={16} color="inherit" /> : <CheckIcon />}
            sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
          >
            {checkLabel}
          </Button>
        )}
        <Button color="inherit" onClick={() => setConfirmReset(true)} disabled={busy || disabled || code === task.starter} startIcon={<ResetIcon />} sx={{ color: c.textMuted }}>
          Сброс
        </Button>
        <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' }, display: { xs: 'none', sm: 'block' } }}>
          {variant === 'interview' && !submitted
            ? `«Запустить» — примеры, «Сдать код» — все ${task.cases.length} тестов, балл по первой сдаче`
            : `«Запустить» — примеры (Ctrl+Enter), «${checkLabel}» — все ${task.cases.length} тестов`}
        </Typography>
      </Stack>

      {outcome && <TestResults key={runs} task={task} outcome={outcome} />}

      <ConfirmDialog
        open={confirmReset}
        title="Вернуть заготовку?"
        description="Ваш код в редакторе заменится стартовым."
        confirmText="Вернуть"
        cancelText="Оставить мой код"
        onConfirm={reset}
        onClose={() => setConfirmReset(false)}
      />
    </Box>
  );
};
