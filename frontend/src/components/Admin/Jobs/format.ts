import type { JobRun } from '../../../types/jobs';

export const fmt = (n: number) => n.toLocaleString('ru-RU');

export const plural = (n: number, [one, few, many]: [string, string, string]) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
};

/** «10 мин 43 с», «1 ч 05 мин», «12 с». */
export const duration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} с`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} мин ${String(s % 60).padStart(2, '0')} с`;
  return `${Math.floor(m / 60)} ч ${String(m % 60).padStart(2, '0')} мин`;
};

export const stat = (run: JobRun, key: string) => {
  const value = run.stats[key];
  return typeof value === 'number' ? value : null;
};

/** Сколько идёт (или шёл) запуск, по времени начала и конца. */
export const elapsed = (run: JobRun, now: number) => {
  if (!run.started_at) return null;
  const end = run.finished_at ? new Date(run.finished_at).getTime() : now;
  return (end - new Date(run.started_at).getTime()) / 1000;
};

export const isActive = (run: JobRun) => run.status === 'queued' || run.status === 'running';

/** Ход идущего сбора одной строкой: «опрошено 120 из 267 · ok 100 · пусто 5 · ошибок 15». */
export const progressText = (p: NonNullable<JobRun['progress']>) => {
  const counts = `ok ${fmt(p.ok)} · пусто ${fmt(p.empty)} · ${plural(p.failed, ['ошибка', 'ошибки', 'ошибок'])} ${fmt(p.failed)}`;
  if (p.phase === 'saving')
    return `все ${fmt(p.total)} опрошены (${counts}), отбор и запись в базу`;
  return `опрошено ${fmt(p.done)} из ${fmt(p.total)} · ${counts}`;
};

export const triggerLabel = (run: JobRun) =>
  run.trigger === 'schedule' ? 'по расписанию' : 'вручную';

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
