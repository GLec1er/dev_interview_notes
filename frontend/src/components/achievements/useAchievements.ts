import { useMemo, useState } from 'react';
import { useAuth } from '../../context/auth-context';
import { useRoadmapDetails, useRoadmaps } from '../../queries/roadmaps';
import { useCompletionStats, useProgress } from '../../queries/progress';
import type { RoadmapDetail } from '../../services/roadmapService';
import { buildSteps } from '../../pages/RoadmapsPage/roadmapUtils';
import type { RoadmapStep } from '../../pages/RoadmapsPage/roadmapUtils';
import { freshUnlocks, generalBadges, loadSeen, roadmapBadges, saveSeen } from './achievements';
import type { Badge } from './achievements';

export interface RoadmapWithProgress {
  detail: RoadmapDetail;
  steps: RoadmapStep[];
  badges: Badge[];
  done: number;
  total: number;
}

/**
 * Все роадмапы с прогрессом и значками + общие значки. Роадмапов немного, поэтому детали
 * грузятся для всех сразу (и кэшируются): по ним считаются прогресс карточек и ранги.
 */
export const useAchievements = () => {
  const { isAuthenticated } = useAuth();
  const list = useRoadmaps();
  const slugs = useMemo(() => (list.data ?? []).map((r) => r.slug), [list.data]);
  const detailQueries = useRoadmapDetails(slugs);
  const progress = useProgress();
  const stats = useCompletionStats();

  // useQueries отдаёт новый массив на каждый рендер: пересчитываем, только когда данные обновились
  const detailsKey = detailQueries.map((q) => q.dataUpdatedAt).join(',');
  const completed = progress.completed;
  const completedKey = [...completed].sort().join(',');
  const doneLinks = progress.doneLinks;
  const linksKey = [...doneLinks].sort().join(',');

  const roadmaps = useMemo<RoadmapWithProgress[]>(
    () =>
      detailQueries.flatMap((q) => {
        if (!q.data) return [];
        const detail = { ...q.data, items: q.data.items.map((item) => ({ ...item, is_completed: completed.has(item.id) })) };
        const steps = buildSteps(detail.items, detail.steps, doneLinks);
        // Прогресс маршрута: вопросы плюс отмеченные шаги-ссылки (главы симулятора)
        const done = steps.reduce((sum, s) => sum + s.completed, 0);
        const total = steps.reduce((sum, s) => sum + s.total, 0);
        return [{ detail, steps, badges: roadmapBadges(detail, steps), done, total }];
      }),
    [detailsKey, completedKey, linksKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const general = useMemo(() => {
    if (!stats.data) return [];
    return generalBadges(stats.data, roadmaps);
  }, [stats.data, roadmaps]);

  const all = useMemo(() => [...roadmaps.flatMap((r) => r.badges), ...general], [roadmaps, general]);
  const detailsReady = !list.isPending && detailQueries.every((q) => !q.isPending);
  const ready = isAuthenticated && detailsReady && progress.isSuccess && stats.isSuccess;

  return {
    roadmaps,
    general,
    all,
    ready,
    listQuery: list,
    detailQueries,
    progressReady: !isAuthenticated || !progress.isPending,
  };
};

/**
 * Поздравление с новыми значками. Видимые значки запоминаются по пользователю в localStorage:
 * каждый поздравляем один раз, даже если отметку снимут и поставят снова.
 */
export const useBadgeCelebration = (badges: Badge[], ready: boolean) => {
  const { user } = useAuth();
  const userId = user?.id ? String(user.id) : null;
  const [state, setState] = useState(() => ({ userId, seen: userId ? loadSeen(userId) : new Set<string>() }));
  if (state.userId !== userId) setState({ userId, seen: userId ? loadSeen(userId) : new Set<string>() });

  const fresh = useMemo(() => (ready && userId ? freshUnlocks(badges, state.seen) : []), [ready, userId, badges, state.seen]);

  const dismiss = () => {
    if (!userId) return;
    const next = new Set([...state.seen, ...fresh.map((b) => b.id)]);
    saveSeen(userId, next);
    setState({ userId, seen: next });
  };

  return { fresh, dismiss };
};
