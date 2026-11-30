import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { DIFFICULTIES, normalizeDifficulty } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

export type StepStatus = 'completed' | 'current' | 'future';

export interface RoadmapStep {
  id: string;
  title: string;
  items: RoadmapQuestionItem[];
  completed: number;
  total: number;
  status: StepStatus;
}

export interface RoadmapProgress {
  completed: number;
  total: number;
  percent: number;
}

export interface DifficultyBreakdown {
  difficulty: Difficulty;
  completed: number;
  total: number;
}

const UNCATEGORIZED = 'uncategorized';

// Бэкенд отдаёт category_name в /roadmaps/{slug}/detail, но в типе RoadmapQuestionItem этого поля нет.
const getCategoryName = (item: RoadmapQuestionItem): string =>
  'category_name' in item && typeof item.category_name === 'string' && item.category_name
    ? item.category_name
    : 'Без категории';

export const sortByOrder = (items: RoadmapQuestionItem[]): RoadmapQuestionItem[] =>
  [...items].sort((a, b) => a.order - b.order);

/** Шаги таймлайна — категории роадмапа в порядке первого вопроса каждой категории. */
export const buildSteps = (items: RoadmapQuestionItem[]): RoadmapStep[] => {
  const groups = new Map<string, { id: string; title: string; items: RoadmapQuestionItem[] }>();
  for (const item of sortByOrder(items)) {
    const id = item.category_id || UNCATEGORIZED;
    const group = groups.get(id);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(id, { id, title: getCategoryName(item), items: [item] });
    }
  }

  let currentAssigned = false;
  return Array.from(groups.values()).map((group) => {
    const total = group.items.length;
    const completed = group.items.filter((item) => item.is_completed).length;
    let status: StepStatus = 'future';
    if (total > 0 && completed === total) {
      status = 'completed';
    } else if (!currentAssigned) {
      status = 'current';
      currentAssigned = true;
    }
    return { ...group, total, completed, status };
  });
};

export const getProgress = (items: RoadmapQuestionItem[]): RoadmapProgress => {
  const total = items.length;
  const completed = items.filter((item) => item.is_completed).length;
  return { total, completed, percent: total > 0 ? Math.round((completed / total) * 100) : 0 };
};

export const getDifficultyBreakdown = (items: RoadmapQuestionItem[]): DifficultyBreakdown[] =>
  DIFFICULTIES.map((difficulty) => {
    const matching = items.filter((item) => normalizeDifficulty(item.difficulty) === difficulty);
    return {
      difficulty,
      total: matching.length,
      completed: matching.filter((item) => item.is_completed).length,
    };
  }).filter((entry) => entry.total > 0);

export const findNextItem = (items: RoadmapQuestionItem[]): RoadmapQuestionItem | undefined =>
  sortByOrder(items).find((item) => !item.is_completed);
