import type { Badge, BadgeTier, OfferGrade, OfferInfo } from './achievements';
import { plural } from '../../utils/difficulty';

/**
 * Ачивки за компании — воронка найма. Чем больше вопросов компании пройдено («Прошёл»),
 * тем дальше кандидат: отклик → скрининг → техсекция → финал → оффер. Оффер — именной пропуск
 * сотрудника; его грейд зависит от размера пула вопросов компании.
 */

export interface FunnelStage {
  key: 'apply' | 'screen' | 'tech' | 'final' | 'offer';
  label: string;
  /** Доля пройденных вопросов для этапа (отклик — первый вопрос). */
  share: number;
}

export const FUNNEL: FunnelStage[] = [
  { key: 'apply', label: 'Отклик', share: 0 },
  { key: 'screen', label: 'Скрининг', share: 0.25 },
  { key: 'tech', label: 'Техсекция', share: 0.5 },
  { key: 'final', label: 'Финал', share: 0.75 },
  { key: 'offer', label: 'Оффер', share: 1 },
];

/** Сколько пройденных вопросов нужно для этапа. */
export const stageThreshold = (total: number, index: number) =>
  index === 0 ? 1 : Math.max(1, Math.ceil(total * FUNNEL[index].share));

/** Положение в воронке: индекс последнего пройденного этапа (-1 — ещё не откликнулся) и что дальше. */
export const funnelPosition = (done: number, total: number) => {
  let reached = -1;
  if (total > 0) FUNNEL.forEach((_, i) => { if (done >= stageThreshold(total, i)) reached = i; });
  const nextIndex = reached + 1 < FUNNEL.length && total > 0 ? reached + 1 : null;
  return {
    reached,
    stage: reached >= 0 ? FUNNEL[reached] : null,
    next: nextIndex !== null ? FUNNEL[nextIndex] : null,
    leftToNext: nextIndex !== null ? stageThreshold(total, nextIndex) - done : 0,
    leftToOffer: Math.max(0, total - done),
  };
};

const q = (n: number) => `${n} ${plural(n, ['вопрос', 'вопроса', 'вопросов'])}`;

/** Подпись под воронкой: где кандидат и сколько до следующего этапа. */
export const funnelCaption = (done: number, total: number) => {
  const { stage, next, leftToNext } = funnelPosition(done, total);
  if (total === 0) return 'Вопросов пока нет';
  if (!next) return 'Оффер получен — пропуск в коллекции';
  if (!stage) return `Откликнитесь: пройдите первый вопрос`;
  return next.key === 'offer' ? `До оффера ${q(leftToNext)}` : `До этапа «${next.label}» — ${q(leftToNext)}`;
};

export const offerGrade = (questions: number): OfferGrade => (questions >= 10 ? 'senior' : questions >= 4 ? 'middle' : 'junior');

export const GRADE_LABEL: Record<OfferGrade, string> = { junior: 'Junior', middle: 'Middle', senior: 'Senior' };
/** Редкость пропуска — для подписи в коллекции. */
export const GRADE_RARITY: Record<OfferGrade, string> = { junior: 'Обычный', middle: 'Редкий', senior: 'Легендарный' };
const GRADE_TIER: Record<OfferGrade, BadgeTier> = { junior: 'bronze', middle: 'silver', senior: 'gold' };

export interface CompanyProgressLike {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  questions_count?: number;
  completed_questions_count?: number;
}

export const toOfferInfo = (company: CompanyProgressLike, questions = company.questions_count ?? 0): OfferInfo => ({
  companyId: company.id,
  name: company.name,
  slug: company.slug,
  logoUrl: company.logo_url,
  grade: offerGrade(questions),
  questions,
});

export const offerBadge = (company: CompanyProgressLike): Badge => {
  const total = company.questions_count ?? 0;
  const done = Math.min(company.completed_questions_count ?? 0, total);
  const offer = toOfferInfo(company);
  return {
    id: `co:offer:${company.id}`,
    title: `Оффер от ${company.name}`,
    description: `Пройдите все вопросы компании (${total})`,
    tier: GRADE_TIER[offer.grade],
    glyph: company.name.trim().charAt(0).toUpperCase() || '?',
    group: 'Офферы',
    progress: done,
    target: total,
    unlocked: total > 0 && done >= total,
    offer,
  };
};

const COMPANIES = 'Компании';

/** Значки за коллекцию офферов. */
export const companyBadges = (offers: Badge[]): Badge[] => {
  if (offers.length === 0) return [];
  const earned = offers.filter((o) => o.unlocked);
  const reachedFinal = offers.some((o) => o.target > 0 && funnelPosition(o.progress, o.target).reached >= 3);
  const offerSteps: [number, string, string, BadgeTier][] = [
    [1, 'Первый оффер', 'Получите оффер в любой компании', 'bronze'],
    [3, 'Выбираю из трёх', 'Соберите три оффера', 'silver'],
    [10, 'Охотник за офферами', 'Соберите десять офферов', 'gold'],
  ];
  const badges: Badge[] = [
    {
      id: 'co:final',
      title: 'Дошёл до финала',
      description: 'Пройдите три четверти вопросов любой компании',
      tier: 'milestone',
      glyph: 'Ф',
      group: COMPANIES,
      progress: reachedFinal ? 1 : 0,
      target: 1,
      unlocked: reachedFinal,
    },
  ];
  for (const [n, title, description, tier] of offerSteps) {
    const target = Math.min(n, offers.length);
    // Не дублируем ступени, если компаний меньше порога
    if (n > 1 && target < n) continue;
    badges.push({
      id: `co:offers-${n}`,
      title,
      description,
      tier,
      glyph: String(n),
      group: COMPANIES,
      progress: Math.min(earned.length, target),
      target,
      unlocked: earned.length >= target,
    });
  }
  if (offers.some((o) => o.offer?.grade === 'senior')) {
    const senior = earned.some((o) => o.offer?.grade === 'senior');
    badges.push({
      id: 'co:senior',
      title: 'Senior-оффер',
      description: 'Получите легендарный пропуск: оффер компании с 10+ вопросами',
      tier: 'gold',
      glyph: 'S',
      group: COMPANIES,
      progress: senior ? 1 : 0,
      target: 1,
      unlocked: senior,
    });
  }
  return badges;
};

/** Детерминированный оттенок компании для пропуска (по названию). */
export const companyHue = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
};

/** Полоски штрихкода пропуска: ширины 1..3, стабильные для id. */
export const barcode = (id: string, count = 28) => {
  let seed = 0;
  for (const ch of id) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return 1 + (seed % 3);
  });
};
