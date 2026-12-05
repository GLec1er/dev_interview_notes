import type { RoadmapQuestionItem } from '../../services/roadmapService';
import type { RoadmapStepMeta } from '../../services/roadmapService';
import { DIFFICULTIES, normalizeDifficulty } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

export type StepStatus = 'completed' | 'current' | 'future';

export interface RoadmapStep {
  id: string;
  title: string;
  items: RoadmapQuestionItem[];
  /** Раздел приложения, куда ведёт шаг; отметка такого шага — одна единица прогресса. */
  link: string | null;
  about: string | null;
  /** Шаг-ссылка отмечен пройденным вручную. */
  linkDone: boolean;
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

const getStepTitle = (item: RoadmapQuestionItem): string =>
  item.item_title || item.category_name || 'Без категории';

export const sortByOrder = (items: RoadmapQuestionItem[]): RoadmapQuestionItem[] =>
  [...items].sort((a, b) => a.order - b.order);

interface StepGroup {
  id: string;
  title: string;
  items: RoadmapQuestionItem[];
  link: string | null;
  about: string | null;
}

/**
 * Шаги таймлайна: один шаг на элемент роадмапа, название берётся из шага, иначе из категории.
 * Шаг со ссылкой (глава симулятора) добавляет к прогрессу одну единицу — ручную отметку из ``doneLinks``.
 */
export const buildSteps = (
  items: RoadmapQuestionItem[],
  configuredSteps?: RoadmapStepMeta[],
  doneLinks: ReadonlySet<string> = new Set(),
): RoadmapStep[] => {
  const groups = new Map<string, StepGroup>();
  if (configuredSteps?.length) {
    for (const step of [...configuredSteps].sort((a, b) => a.order - b.order)) {
      groups.set(step.id, {
        id: step.id,
        title: step.title || 'Без категории',
        items: [],
        link: step.link ?? null,
        about: step.about ?? null,
      });
    }
  }
  for (const item of sortByOrder(items)) {
    const id = item.item_id || item.category_id || UNCATEGORIZED;
    const group = groups.get(id);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(id, { id, title: getStepTitle(item), items: [item], link: null, about: null });
    }
  }

  let currentAssigned = false;
  return Array.from(groups.values()).map((group) => {
    const linkDone = group.link ? doneLinks.has(group.link) : false;
    const total = group.items.length + (group.link ? 1 : 0);
    const completed = group.items.filter((item) => item.is_completed).length + (linkDone ? 1 : 0);
    let status: StepStatus = 'future';
    if (total > 0 && completed === total) {
      status = 'completed';
    } else if (total > 0 && !currentAssigned) {
      status = 'current';
      currentAssigned = true;
    }
    return { ...group, linkDone, total, completed, status };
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
