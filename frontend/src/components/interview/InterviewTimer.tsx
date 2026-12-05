import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import { Box, IconButton, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import {
  PauseCircleOutline as PauseIcon,
  ScheduleOutlined as ScheduleIcon,
  VisibilityOffOutlined as HideIcon,
} from '@mui/icons-material';
import { useIsMutating } from '@tanstack/react-query';
import { AI_MUTATION_KEY } from '../../queries/interview';
import { radius, useTokens } from '../../theme/tokens';
import type { TimerMode } from '../../types';
import { crossedEvents, formatElapsed, formatLeft, QUESTION_WARN_SHARE, type TimerEvent, TOTAL_WARN_SECONDS } from './time';

/** Как часто сбрасывать накопленные секунды в сессию. */
const COMMIT_EVERY = 15;

const HIDDEN_KEY = 'interview:timer-hidden';
const readHidden = () => {
  try {
    return window.localStorage.getItem(HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
};
const writeHidden = (hidden: boolean) => {
  try {
    if (hidden) window.localStorage.setItem(HIDDEN_KEY, '1');
    else window.localStorage.removeItem(HIDDEN_KEY);
  } catch {
    /* хранилище недоступно: настройка живёт до перезагрузки */
  }
};

interface InterviewTimerProps {
  currentId: string;
  mode: TimerMode;
  questionSeconds: number;
  totalSeconds: number;
  /** Секунды по вопросам: копятся здесь, в сессию уходят пачками через onCommit. */
  clock: MutableRefObject<Record<string, number>>;
  onCommit: (id: string, seconds: number) => void;
  onEvent: (event: TimerEvent, id: string) => void;
}

/**
 * Таймер собеседования: время на текущий вопрос и на всё собеседование.
 * Пока ИИ проверяет ответ, время стоит. Без лимитов (mode=off) показывает только прошедшее время.
 * Скрыть можно кнопкой — время всё равно считается.
 */
export const InterviewTimer = ({ currentId, mode, questionSeconds, totalSeconds, clock, onCommit, onEvent }: InterviewTimerProps) => {
  const { c } = useTokens();
  const aiBusy = useIsMutating({ mutationKey: AI_MUTATION_KEY }) > 0;
  const [hidden, setHidden] = useState(readHidden);
  const [, setTick] = useState(0);
  const latest = useRef({ onCommit, onEvent, aiBusy, mode, questionSeconds, totalSeconds });
  useEffect(() => {
    latest.current = { onCommit, onEvent, aiBusy, mode, questionSeconds, totalSeconds };
  });

  useEffect(() => {
    let sinceCommit = 0;
    const seconds = clock.current;
    const id = window.setInterval(() => {
      const { aiBusy: busy, mode: m, onEvent: emit, questionSeconds: qLimit, totalSeconds: tLimit, onCommit: commit } = latest.current;
      if (busy) return;
      const map = seconds;
      const prevQ = map[currentId] ?? 0;
      const prevTotal = Object.values(map).reduce((a, b) => a + b, 0);
      map[currentId] = prevQ + 1;
      if (m !== 'off') {
        for (const e of crossedEvents({ question: prevQ, total: prevTotal }, { question: prevQ + 1, total: prevTotal + 1 }, { question: qLimit, total: tLimit })) {
          emit(e, currentId);
        }
      }
      sinceCommit += 1;
      if (sinceCommit >= COMMIT_EVERY) {
        sinceCommit = 0;
        commit(currentId, map[currentId]);
      }
      setTick((t) => t + 1);
    }, 1000);
    return () => {
      window.clearInterval(id);
      latest.current.onCommit(currentId, seconds[currentId] ?? 0);
    };
  }, [currentId, clock]);

  const spent = clock.current[currentId] ?? 0;
  const total = Object.values(clock.current).reduce((a, b) => a + b, 0);
  const limited = mode !== 'off';
  const qLeft = questionSeconds - spent;
  const tLeft = totalSeconds - total;
  const toggle = () => {
    writeHidden(!hidden);
    setHidden(!hidden);
  };

  if (hidden) {
    return (
      <Tooltip title="Показать таймер (время всё равно считается)">
        <IconButton size="small" onClick={toggle} aria-label="Показать таймер" sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.md}px` }}>
          <ScheduleIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    );
  }

  const chip = (label: string, value: string, over: boolean, warn: boolean, progress?: number) => (
    <Box
      role="timer"
      aria-label={`${label}: ${value}`}
      sx={{
        position: 'relative',
        overflow: 'hidden',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.25,
        height: 32,
        border: `1px solid ${over ? c.warning : c.border}`,
        borderRadius: `${radius.md}px`,
        backgroundColor: c.surface,
        color: over ? c.warning : warn ? c.text : c.textMuted,
        fontSize: '0.8125rem',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
      }}
    >
      <Typography component="span" sx={{ fontSize: 'inherit', color: c.textSubtle }}>
        {label}
      </Typography>
      {value}
      {progress !== undefined && (
        <LinearProgress
          variant="determinate"
          value={Math.min(100, progress * 100)}
          color={over ? 'warning' : 'inherit'}
          sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, opacity: 0.6 }}
        />
      )}
    </Box>
  );

  return (
    <Stack direction="row" spacing={0.75} alignItems="center">
      {aiBusy && (
        <Tooltip title="Пока ИИ проверяет ответ, время стоит">
          <PauseIcon sx={{ fontSize: 18, color: c.textSubtle }} aria-label="Таймер на паузе" />
        </Tooltip>
      )}
      {limited
        ? chip('Вопрос', formatLeft(qLeft), qLeft < 0, qLeft <= questionSeconds * (1 - QUESTION_WARN_SHARE), spent / questionSeconds)
        : chip('Вопрос', formatElapsed(spent), false, false)}
      {limited ? chip('Всего', formatLeft(tLeft), tLeft < 0, tLeft <= TOTAL_WARN_SECONDS) : chip('Всего', formatElapsed(total), false, false)}
      <Tooltip title="Скрыть таймер (время всё равно считается)">
        <IconButton size="small" onClick={toggle} aria-label="Скрыть таймер">
          <HideIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
};
