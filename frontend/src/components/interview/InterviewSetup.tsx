import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { AutoAwesomeOutlined as AIIcon, PlayArrow as PlayArrowIcon, Replay as ReplayIcon } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../../context/auth-context';
import { plural } from '../../utils/difficulty';
import { radius, useTokens } from '../../theme/tokens';
import type { AIReviewStatus, Question } from '../../types';
import { DEFAULT_OPTIONS, eligibleQuestions, type InterviewOptions, type InterviewSession, isAnswered } from './session';

const COUNTS = [5, 10, 20, 0];

interface InterviewSetupProps {
  questions: Question[];
  completed: Set<string>;
  ai: AIReviewStatus | undefined;
  current: InterviewSession | null;
  onStart: (options: InterviewOptions) => void;
  onResume: () => void;
  /** Заголовок и параметры по умолчанию: у шага роадмапа — все вопросы по порядку. */
  title?: string;
  defaults?: InterviewOptions;
}

/** Параметры собеседования: сколько вопросов, в каком порядке, какие. */
export const InterviewSetup = ({ questions, completed, ai, current, onStart, onResume, title = 'Пробное собеседование', defaults = DEFAULT_OPTIONS }: InterviewSetupProps) => {
  const { c } = useTokens();
  const isAdmin = Boolean(useAuth().user?.is_admin);
  const hasNew = questions.some((q) => !completed.has(q.id));
  const [options, setOptions] = useState<InterviewOptions>(() => ({
    ...(current?.options ?? defaults),
    onlyNew: hasNew && (current?.options.onlyNew ?? true),
    followUps: current?.options.followUps ?? defaults.followUps ?? true,
  }));
  const available = useMemo(() => eligibleQuestions(questions, options, completed).length, [questions, options, completed]);
  const planned = options.count > 0 ? Math.min(options.count, available) : available;
  const set = (patch: Partial<InterviewOptions>) => setOptions((o) => ({ ...o, ...patch }));
  const resumable = current && !current.finishedAt && current.ids.length > 0;
  const touched = resumable ? current.ids.filter((id) => isAnswered(current.results[id])).length : 0;
  const remaining = ai ? Math.max(0, ai.daily_limit - ai.used_today) : 0;

  return (
    <Box sx={{ p: { xs: 2.5, sm: 4 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="h4" component="h1" sx={{ mb: 1, overflowWrap: 'anywhere' }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3, maxWidth: '60ch' }}>
        Отвечайте своими словами, как интервьюеру. ИИ оценит ответ по шкале 0–10, покажет пробелы и ошибки и, как живой интервьюер,
        задаст 1–2 уточняющих вопроса по вашему ответу.
        Эталон можно открыть в любой момент.
      </Typography>

      {resumable && (
        <Box sx={{ mb: 3, p: 2, border: `1px solid ${c.accentBorder}`, borderRadius: `${radius.md}px`, backgroundColor: c.accentSoft }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between">
            <Typography variant="body2">
              Незавершённое собеседование: отвечено {touched} из {current.ids.length}
            </Typography>
            <Button variant="outlined" startIcon={<ReplayIcon />} onClick={onResume}>
              Продолжить
            </Button>
          </Stack>
        </Box>
      )}

      <Stack spacing={3}>
        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }} id="setup-count">
            Количество вопросов
          </Typography>
          <ToggleButtonGroup exclusive size="small" value={options.count} onChange={(_, v: number | null) => v !== null && set({ count: v })} aria-labelledby="setup-count">
            {COUNTS.map((n) => (
              <ToggleButton key={n} value={n} sx={{ px: 2 }}>
                {n === 0 ? 'Все' : n}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>

        <Box>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }} id="setup-order">
            Порядок
          </Typography>
          <ToggleButtonGroup exclusive size="small" value={options.order} onChange={(_, v: InterviewOptions['order'] | null) => v && set({ order: v })} aria-labelledby="setup-order">
            <ToggleButton value="random" sx={{ px: 2 }}>
              Случайный
            </ToggleButton>
            <ToggleButton value="sequential" sx={{ px: 2 }}>
              По списку
            </ToggleButton>
          </ToggleButtonGroup>
        </Box>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <FormControl size="small" sx={{ minWidth: 180 }}>
            <InputLabel id="setup-difficulty" shrink>
              Сложность
            </InputLabel>
            <Select labelId="setup-difficulty" label="Сложность" notched displayEmpty value={options.difficulty} onChange={(e) => set({ difficulty: e.target.value as InterviewOptions['difficulty'] })}>
              <MenuItem value="">Любая</MenuItem>
              <MenuItem value="easy">Лёгкий</MenuItem>
              <MenuItem value="medium">Средний</MenuItem>
              <MenuItem value="hard">Сложный</MenuItem>
            </Select>
          </FormControl>
          <FormControlLabel
            control={<Switch checked={options.onlyNew} onChange={(e) => set({ onlyNew: e.target.checked })} disabled={!hasNew} />}
            label="Только непройденные"
          />
        </Stack>

        <Box>
          <FormControlLabel
            control={<Switch checked={Boolean(options.followUps) && Boolean(ai?.enabled)} onChange={(e) => set({ followUps: e.target.checked })} disabled={!ai?.enabled} />}
            label="Уточняющие вопросы ИИ"
          />
          <Typography variant="caption" component="p" color="text.secondary" sx={{ maxWidth: '60ch' }}>
            После оценки интервьюер спросит 1–2 вопроса по вашему ответу. Итог вопроса учитывает и их: основной ответ весит вдвое больше
            уточнения, «Не знаю» — 0. Уточнения не расходуют дневной лимит проверок.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center" sx={{ color: ai?.enabled ? c.text : c.textMuted }}>
          <AIIcon sx={{ fontSize: 18, color: ai?.enabled ? c.accent : c.textSubtle }} />
          <Typography variant="body2">
            {!ai
              ? 'Проверяем доступность ИИ…'
              : ai.enabled
                ? `ИИ-проверка включена: осталось ${remaining} из ${ai.daily_limit} на сегодня`
                : 'ИИ-проверка не настроена: оценивайте ответы сами по эталону'}
            {ai && !ai.enabled && isAdmin && (
              <>
                {' · '}
                <Typography component={RouterLink} to="/admin/ai" variant="body2" sx={{ color: c.accent }}>
                  Настроить
                </Typography>
              </>
            )}
          </Typography>
        </Stack>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
          <Button
            variant="contained"
            size="large"
            startIcon={<PlayArrowIcon />}
            disabled={planned === 0}
            onClick={() => onStart(options)}
            sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
          >
            Начать
          </Button>
          <Typography variant="body2" color="text.secondary" aria-live="polite">
            {planned === 0
              ? 'Нет вопросов под эти фильтры'
              : `${planned} ${plural(planned, ['вопрос', 'вопроса', 'вопросов'])} из ${available} подходящих`}
          </Typography>
        </Stack>
      </Stack>
    </Box>
  );
};
