import { isAnswered, summarize, type InterviewSession } from '../../components/interview/session';
import { plural } from '../../utils/difficulty';
import type { MasteryLevel, Question } from '../../types';

/** Статус в фильтре: new — без отметки, fav — в избранном, остальное — уровень знания. */
export const STATUSES = ['new', 'passed', 'partial', 'failed', 'fav'] as const;
export type CompanyStatus = '' | (typeof STATUSES)[number];
export const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  new: 'Не начат',
  passed: 'Прошёл',
  partial: 'Частично',
  failed: 'Не прошёл',
  fav: 'В избранном',
};

/** '' — порядок с сервера, weak — сначала слабые, difficulty — от лёгких к сложным, title — по алфавиту. */
export const SORTS = ['weak', 'difficulty', 'title'] as const;
export type CompanySort = '' | (typeof SORTS)[number];
export const SORT_LABEL: Record<(typeof SORTS)[number] | '', string> = {
  '': 'По умолчанию',
  weak: 'Сначала слабые',
  difficulty: 'По сложности',
  title: 'По алфавиту',
};

const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
type Difficulty = (typeof DIFFICULTIES)[number];

export interface CompanyListState {
  q: string;
  difficulty: '' | Difficulty;
  status: CompanyStatus;
  category: string;
  sort: CompanySort;
  page: number;
}

export const DEFAULT_STATE: CompanyListState = {
  q: '',
  difficulty: '',
  status: '',
  category: '',
  sort: '',
  page: 1,
};
const KEYS = Object.keys(DEFAULT_STATE) as (keyof CompanyListState)[];

const oneOf = <T extends string>(values: readonly T[], raw: string | null): T | '' =>
  raw !== null && (values as readonly string[]).includes(raw) ? (raw as T) : '';

/** Мусор в одном параметре не ломает остальные: каждое поле читается отдельно. */
export const parseState = (params: URLSearchParams): CompanyListState => {
  const page = Number(params.get('page'));
  return {
    q: (params.get('q') ?? '').slice(0, 200),
    difficulty: oneOf(DIFFICULTIES, params.get('difficulty')),
    status: oneOf(STATUSES, params.get('status')),
    category: (params.get('category') ?? '').slice(0, 100),
    sort: oneOf(SORTS, params.get('sort')),
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 10_000) : 1,
  };
};

/** В URL — только отличия от значений по умолчанию; чужие параметры сохраняются. */
export const serializeState = (state: CompanyListState, base = new URLSearchParams()) => {
  const next = new URLSearchParams(base);
  KEYS.forEach((k) => next.delete(k));
  if (state.q.trim()) next.set('q', state.q.trim());
  if (state.difficulty) next.set('difficulty', state.difficulty);
  if (state.status) next.set('status', state.status);
  if (state.category) next.set('category', state.category);
  if (state.sort) next.set('sort', state.sort);
  if (state.page > 1) next.set('page', String(state.page));
  return next;
};

/** Любое изменение, кроме страницы, возвращает на первую страницу. */
export const applyPatch = (
  state: CompanyListState,
  patch: Partial<CompanyListState>,
): CompanyListState => ({
  ...state,
  ...patch,
  page: 'page' in patch ? (patch.page ?? 1) : 1,
});

export const activeFilterCount = (s: CompanyListState) =>
  [s.difficulty, s.status, s.category, s.sort].filter(Boolean).length;

type LevelOf = (id: string) => MasteryLevel | null;

export interface LevelCounts {
  total: number;
  passed: number;
  partial: number;
  failed: number;
  new: number;
}

export const countLevels = (questions: Question[], levelOf: LevelOf): LevelCounts => {
  const counts: LevelCounts = { total: questions.length, passed: 0, partial: 0, failed: 0, new: 0 };
  for (const q of questions) counts[levelOf(q.id) ?? 'new'] += 1;
  return counts;
};

/** Пройдено из общего числа по каждой сложности (сложности без вопросов не показываются). */
export const countByDifficulty = (questions: Question[], levelOf: LevelOf) =>
  DIFFICULTIES.map((difficulty) => {
    const items = questions.filter((q) => q.difficulty?.toLowerCase() === difficulty);
    return {
      difficulty,
      total: items.length,
      passed: items.filter((q) => levelOf(q.id) === 'passed').length,
    };
  }).filter((d) => d.total > 0);

/** Разделы вопросов компании: фильтр по разделу показывается, только если их больше одного. */
export const categoriesOf = (questions: Question[]) => {
  const map = new Map<string, string>();
  for (const q of questions)
    if (q.category_id && q.category?.name) map.set(q.category_id, q.category.name);
  return [...map]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
};

const WEAK_ORDER: Record<MasteryLevel | 'new', number> = {
  failed: 0,
  partial: 1,
  new: 2,
  passed: 3,
};
const DIFFICULTY_ORDER: Record<string, number> = { easy: 0, medium: 1, hard: 2 };

export const filterAndSort = (
  questions: Question[],
  state: CompanyListState,
  { levelOf, favorites }: { levelOf: LevelOf; favorites: Set<string> },
) => {
  const query = state.q.trim().toLowerCase();
  const items = questions.filter((q) => {
    if (query && !q.title.toLowerCase().includes(query)) return false;
    if (state.difficulty && q.difficulty?.toLowerCase() !== state.difficulty) return false;
    if (state.category && q.category_id !== state.category) return false;
    if (state.status === 'fav') return favorites.has(q.id);
    if (state.status) return (levelOf(q.id) ?? 'new') === state.status;
    return true;
  });
  const by: Record<Exclude<CompanySort, ''>, (a: Question, b: Question) => number> = {
    weak: (a, b) => WEAK_ORDER[levelOf(a.id) ?? 'new'] - WEAK_ORDER[levelOf(b.id) ?? 'new'],
    difficulty: (a, b) =>
      (DIFFICULTY_ORDER[a.difficulty] ?? 1) - (DIFFICULTY_ORDER[b.difficulty] ?? 1),
    title: (a, b) => a.title.localeCompare(b.title, 'ru'),
  };
  // sort стабилен: внутри группы сохраняется порядок с сервера
  return state.sort ? [...items].sort(by[state.sort]) : items;
};

export interface LastInterview {
  finished: boolean;
  startedAt: number;
  finishedAt?: number;
  total: number;
  answered: number;
  /** Средний балл ИИ 0..10, если были оценки. */
  average: number | null;
  strong: number;
  weak: number;
  /** Индекс первого неотвеченного вопроса — туда ведёт «Продолжить». */
  resumeIndex: number;
}

/**
 * Сводка сохранённого собеседования по компании. Вопросы, которых больше нет у компании,
 * не учитываются — как и в самом собеседовании.
 */
export const lastInterviewOf = (
  session: InterviewSession | null,
  questionIds: Set<string>,
): LastInterview | null => {
  if (!session) return null;
  const ids = session.ids.filter((id) => questionIds.has(id));
  if (!ids.length) return null;
  const summary = summarize({ ...session, ids });
  const firstOpen = ids.findIndex((id) => !isAnswered(session.results[id]));
  return {
    finished: Boolean(session.finishedAt),
    startedAt: session.startedAt,
    finishedAt: session.finishedAt,
    total: ids.length,
    answered: summary.answered,
    average: summary.average,
    strong: summary.strongIds.length,
    weak: summary.weakIds.length,
    resumeIndex: Math.max(0, firstOpen),
  };
};

const Q: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

/** Реплика Бита при открытии страницы: подсказывает следующий шаг по прогрессу компании. */
export const companyBitLine = (
  company: string,
  counts: LevelCounts,
  last: LastInterview | null,
): { key: string; lines: string[]; tone: 'calm' | 'cheer' | 'focus' | 'fire' } | null => {
  const { total, passed, partial, failed } = counts;
  if (!total) return null;
  const weak = partial + failed;
  if (last && !last.finished && last.answered > 0)
    return {
      key: 'company:resume',
      tone: 'focus',
      lines: [
        `Собеседование в ${company} на паузе: ${last.answered} из ${last.total}. Продолжим с того же места?`,
        `Собеседование на паузе: отвечено ${last.answered} из ${last.total}. Доведём до конца?`,
      ],
    };
  if (passed === total)
    return {
      key: 'company:done',
      tone: 'cheer',
      lines: [
        `Все ${total} ${plural(total, Q)} ${company} пройдены! Прогони их вразброс — проверим, что не забылось.`,
        `Вопросы ${company} закрыты целиком. Можно браться за следующую компанию.`,
      ],
    };
  if (weak > 0)
    return {
      key: 'company:weak',
      tone: 'fire',
      lines: [
        `${weak} ${plural(weak, Q)} ${company} ${weak === 1 ? 'просел' : 'просели'}. Давай добьём — жми «Слабые».`,
        `Пройдено ${passed} из ${total}, но ${weak} ${plural(weak, Q)} ещё шатаются. Начнём с них.`,
      ],
    };
  if (passed === 0)
    return {
      key: 'company:start',
      tone: 'calm',
      lines: [
        `У ${company} ${total} ${plural(total, Q)}. Начни с лёгких — разогреемся.`,
        `${total} ${plural(total, Q)} от ${company}. Пробное собеседование — лучший способ понять, где пробелы.`,
      ],
    };
  return {
    key: 'company:progress',
    tone: 'focus',
    lines: [
      `${passed} из ${total} уже в кармане. Осталось ${total - passed} — продолжим?`,
      `Хороший темп: ${Math.round((passed / total) * 100)}% ${company} пройдено.`,
    ],
  };
};
