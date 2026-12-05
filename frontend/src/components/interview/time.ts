export const formatElapsed = (totalSeconds: number) => {
  const safe = Math.max(0, totalSeconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** Доля времени на вопрос, после которой Бит мягко торопит. */
export const QUESTION_WARN_SHARE = 0.8;
/** За сколько секунд до конца собеседования предупредить. */
export const TOTAL_WARN_SECONDS = 5 * 60;
export type TimerEvent = 'question-warn' | 'question-over' | 'total-warn' | 'total-over';

/** Что показать: остаток или перерасход со знаком «+». */
export const formatLeft = (left: number) => (left >= 0 ? formatElapsed(left) : `+${formatElapsed(-left)}`);

/**
 * Какие пороги пересекло время: вызывается на каждом тике, события приходят по одному разу.
 * Вынесено отдельно, чтобы правила проверялись без таймеров.
 */
export const crossedEvents = (
  prev: { question: number; total: number },
  next: { question: number; total: number },
  limits: { question: number; total: number },
): TimerEvent[] => {
  const out: TimerEvent[] = [];
  const crossed = (a: number, b: number, at: number) => a < at && b >= at;
  if (crossed(prev.question, next.question, Math.round(limits.question * QUESTION_WARN_SHARE))) out.push('question-warn');
  if (crossed(prev.question, next.question, limits.question)) out.push('question-over');
  if (crossed(prev.total, next.total, limits.total - TOTAL_WARN_SECONDS)) out.push('total-warn');
  if (crossed(prev.total, next.total, limits.total)) out.push('total-over');
  return out;
};
