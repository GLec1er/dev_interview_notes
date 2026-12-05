import { useEffect, useState } from 'react';
import type { JobsAdminOverview } from '../../../types/jobs';

export type ErrorKindInfo = JobsAdminOverview['error_kinds'][number];
export type ErrorKind = ErrorKindInfo['kind'];

/** Цвет типа ошибки: временные — нейтральные, мешает сайт — предупреждение, правим мы — ошибка. */
export const SIDE_COLOR: Record<ErrorKindInfo['side'], 'default' | 'warning' | 'error'> = {
  temporary: 'default',
  site: 'warning',
  ours: 'error',
};

export const SIDE_LABEL: Record<ErrorKindInfo['side'], string> = {
  temporary: 'обычно проходит само',
  site: 'мешает сайт',
  ours: 'нужна правка с нашей стороны',
};

/** Порядок групп в сводке: сначала то, что правим мы, потом сайт, потом временное. */
export const SIDES: ErrorKindInfo['side'][] = ['ours', 'site', 'temporary'];

export const SIDE_TITLE: Record<ErrorKindInfo['side'], string> = {
  ours: 'Правим мы (адрес, парсер)',
  site: 'Мешает сайт',
  temporary: 'Обычно проходит само',
};

/** Текущее время, обновляется раз в секунду, пока ``enabled`` (живой счётчик длительности). */
export const useNow = (enabled: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [enabled]);
  return now;
};
