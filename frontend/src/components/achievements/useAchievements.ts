import { useMemo, useState } from 'react';
import { useAuth } from '../../context/auth-context';
import { useRoadmapDetails, useRoadmaps } from '../../queries/roadmaps';
import { useCompletionStats, useProgress } from '../../queries/progress';
import { useCompaniesProgress } from '../../queries/companies';
import type { RoadmapDetail } from '../../services/roadmapService';
import { buildSteps } from '../../pages/RoadmapsPage/roadmapUtils';
import type { RoadmapStep } from '../../pages/RoadmapsPage/roadmapUtils';
import { freshUnlocks, generalBadges, loadSeen, roadmapBadges, saveSeen } from './achievements';
import type { Badge } from './achievements';
import { companyBadges, offerBadge } from './companies';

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
  // Ответ не массив (старый бэкенд, мок) — считаем, что роадмапов нет
  const slugs = useMemo(() => (Array.isArray(list.data) ? list.data : []).map((r) => r.slug), [list.data]);
  const detailQueries = useRoadmapDetails(slugs);
  const progress = useProgress();
  const stats = useCompletionStats();
  const companies = useCompaniesProgress();

  // useQueries отдаёт новый массив на каждый рендер: пересчитываем, только когда данные обновились
  const detailsKey = detailQueries.map((q) => q.dataUpdatedAt).join(',');
  const completed = progress.completed;
  const completedKey = [...completed].sort().join(',');

  const roadmaps = useMemo<RoadmapWithProgress[]>(
    () =>
      detailQueries.flatMap((q) => {
        if (!q.data) return [];
        const detail = { ...q.data, items: q.data.items.map((item) => ({ ...item, is_completed: completed.has(item.id) })) };
        const steps = buildSteps(detail.items, detail.steps);
        const done = detail.items.filter((i) => i.is_completed).length;
        return [{ detail, steps, badges: roadmapBadges(detail, steps), done, total: detail.items.length }];
      }),
    [detailsKey, completedKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const general = useMemo(() => {
    if (!stats.data) return [];
    const finished = roadmaps.filter((r) => r.total > 0 && r.done >= r.total).length;
    return generalBadges(stats.data, finished, roadmaps.length);
  }, [stats.data, roadmaps]);

  /** Офферы по всем компаниям с вопросами (полученные и нет). */
  const offers = useMemo(() => (Array.isArray(companies.data) ? companies.data : []).filter((co) => (co.questions_count ?? 0) > 0).map(offerBadge), [companies.data]);
  const company = useMemo(() => companyBadges(offers), [offers]);

  /** Значки на витрине (офферы считаются отдельно — это коллекция пропусков). */
  const all = useMemo(() => [...roadmaps.flatMap((r) => r.badges), ...general, ...company], [roadmaps, general, company]);
  /** С чем поздравлять: значки и полученные офферы. */
  const celebratable = useMemo(() => [...all, ...offers], [all, offers]);
  const detailsReady = !list.isPending && detailQueries.every((q) => !q.isPending);
  const ready = isAuthenticated && detailsReady && progress.isSuccess && stats.isSuccess && companies.isSuccess;

  return {
    roadmaps,
    general,
    company,
    offers,
    all,
    celebratable,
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
