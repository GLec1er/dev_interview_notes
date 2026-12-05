import type { Palette } from '../../theme/tokens';
import type { Compensation, JobFilters, JobListItem, MatchProfile, MobilityStatus, Region, RoleGroup, ScorePart, Stage, Workplace } from '../../types/jobs';

export const REGIONS: { value: Region; label: string }[] = [
  { value: 'eu', label: 'Европа' },
  { value: 'us', label: 'США' },
  { value: 'ca', label: 'Канада' },
  { value: 'remote', label: 'Удалённо' },
  { value: 'cis', label: 'СНГ' },
  { value: 'ru', label: 'Россия' },
  { value: 'ge', label: 'Грузия' },
  { value: 'kz', label: 'Казахстан' },
  { value: 'am', label: 'Армения' },
  { value: 'cy', label: 'Кипр' },
  { value: 'ae', label: 'ОАЭ' },
  { value: 'vn', label: 'Вьетнам' },
];
export const REGION_LABEL = Object.fromEntries(REGIONS.map((r) => [r.value, r.label])) as Record<string, string>;

export const WORKPLACES: { value: Workplace; label: string }[] = [
  { value: 'remote', label: 'Удалённо' },
  { value: 'hybrid', label: 'Гибрид' },
  { value: 'onsite', label: 'В офисе' },
];
export const WORKPLACE_LABEL = Object.fromEntries(WORKPLACES.map((w) => [w.value, w.label])) as Record<string, string>;

export const ROLES: { value: RoleGroup; label: string }[] = [
  { value: 'backend', label: 'Python Backend и API' },
  { value: 'platform', label: 'Platform и DevTools' },
  { value: 'data', label: 'Data Engineering' },
  { value: 'applied-ai', label: 'Applied AI' },
];
export const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.value, r.label])) as Record<string, string>;
/** Короткие названия направлений — для вопросов подбора и строки «Подобрано под…». */
export const ROLE_SHORT: Record<RoleGroup, string> = { backend: 'Backend', platform: 'Platform', data: 'Data', 'applied-ai': 'Applied AI' };

/** Этапы трекера VacPar; queued — очередь на сегодня. */
export const STAGES: { value: Stage; label: string }[] = [
  { value: 'planned', label: 'Планирую' },
  { value: 'applied', label: 'Отклик отправлен' },
  { value: 'screening', label: 'Скрининг' },
  { value: 'interview', label: 'Интервью' },
  { value: 'test', label: 'Тестовое' },
  { value: 'offer', label: 'Оффер' },
  { value: 'rejected', label: 'Отказ' },
  { value: 'closed', label: 'Завершено' },
];
export const STAGE_LABEL: Record<Stage, string> = {
  queued: 'В очереди',
  ...(Object.fromEntries(STAGES.map((s) => [s.value, s.label])) as Record<Exclude<Stage, 'queued'>, string>),
};

export const MOBILITY_LABEL: Record<MobilityStatus, string> = {
  yes: 'есть',
  conditional: 'с условиями',
  mixed: 'противоречиво',
  no: 'нет',
  unknown: 'не указано',
};

export const hasSignal = (s: MobilityStatus) => s === 'yes' || s === 'conditional';

const CURRENCY: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', RUB: '₽', CAD: 'C$' };
const PERIOD: Record<string, string> = { year: 'в год', month: 'в месяц', hour: 'в час', week: 'в неделю', day: 'в день' };

const amount = (n: number | null | undefined) =>
  n == null ? '' : n >= 10_000 ? `${Math.round(n / 1000)}k` : n.toLocaleString('ru-RU', { maximumFractionDigits: 0 });

/** «$150k–200k в год»: только опубликованные суммы, без пересчёта валют. */
export const salary = (items: Compensation[]): string | null => {
  const c = items.find((x) => x.min != null || x.max != null) ?? items[0];
  if (!c) return null;
  if (c.min == null && c.max == null) return c.text;
  const sign = (c.currency && CURRENCY[c.currency]) ?? (c.currency ? `${c.currency} ` : '');
  const range = c.min != null && c.max != null && c.min !== c.max ? `${amount(c.min)}–${amount(c.max)}` : amount(c.min ?? c.max);
  const period = c.period ? PERIOD[c.period] : undefined;
  return `${sign}${range}${period ? ` ${period}` : ''}`;
};

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
export const fullDate = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Сегодня в формате YYYY-MM-DD по местному времени (для полей даты). */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DEFAULT_FILTERS: JobFilters = {
  q: '',
  regions: [],
  countries: [],
  workplace: [],
  roles: [],
  companies: [],
  min_score: 0,
  min_match: 0,
  with_salary: false,
  mobility: false,
  new_only: false,
  show_hidden: false,
  view: 'all',
  move_axis: '',
  currency: '',
  // Без резюме сервер сортирует по score
  sort: 'match',
  personal: true,
};

export const activeFilterCount = (f: JobFilters) =>
  f.regions.length +
  f.countries.length +
  f.workplace.length +
  f.roles.length +
  f.companies.length +
  Number(f.min_score > 0) +
  Number(f.min_match > 0) +
  Number(f.with_salary) +
  Number(f.mobility) +
  Number(f.new_only) +
  Number(f.show_hidden) +
  Number(!!f.move_axis) +
  Number(!!f.currency);

export const isProfileEmpty = (p: MatchProfile) =>
  !p.countries.length && !p.regions.length && !p.workplace.length && !p.roles.length;

/** «Германия, Нидерланды · удалённо · Backend» — ответы подбора одной строкой. */
export const profileSummary = (p: MatchProfile): string => {
  const regions = p.regions;
  const geo = [
    ...p.countries.map(countryName),
    ...regions.filter((r) => r !== 'remote').map((r) => REGION_LABEL[r] ?? r),
    ...(regions.includes('remote') ? ['удалёнка из любой страны'] : []),
  ];
  const places = p.workplace.map((w) => (WORKPLACE_LABEL[w] ?? w).toLowerCase());
  const roles = p.roles.map((r) => ROLE_SHORT[r] ?? r);
  return [geo.join(', '), places.join(' или '), roles.join(', ')].filter(Boolean).join(' · ');
};

let names: Intl.DisplayNames | null = null;
// Intl даёт «Соединенные Штаты» — привычнее коротко
const SHORT: Record<string, string> = { US: 'США', AE: 'ОАЭ', GB: 'Великобритания', KR: 'Южная Корея' };
/** «DE» → «Германия» (названия стран из Intl, без своего словаря). */
export const countryName = (code: string) => {
  if (SHORT[code]) return SHORT[code];
  try {
    names ??= new Intl.DisplayNames(['ru'], { type: 'region' });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
};

/** «1 вакансия», «3 вакансии», «5 вакансий». */
const plural = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word = mod10 === 1 && mod100 !== 11 ? one : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? few : many;
  return `${n.toLocaleString('ru-RU')} ${word}`;
};
export const vacancies = (n: number) => plural(n, 'вакансия', 'вакансии', 'вакансий');
export const countries = (n: number) => plural(n, 'страна', 'страны', 'стран');

/** Флаг страны из кода ISO: два «региональных» символа Unicode. */
export const flag = (code: string) => String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1a5 + ch.charCodeAt(0)));

/** Монограмма компании: «Kraken Technologies» → «KT», «Sber» → «S». */
export const monogram = (name: string) => {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words.length === 1 ? words[0][0] : words[0][0] + words[1][0]).toUpperCase();
};

/** Стабильный оттенок из названия компании: одна компания — один цвет в ленте и на странице. */
export const companyHue = (name: string) => {
  let h = 7;
  for (const ch of name.toLowerCase()) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 3600;
  return Math.round(h / 10);
};

/** Цвета компании для текущей темы: заливка монограммы, мягкий фон шапки, цвет текста-акцента. */
export const companyColors = (name: string, mode: 'light' | 'dark') => {
  const h = companyHue(name);
  return {
    fill: `linear-gradient(135deg, hsl(${h} 62% 50%), hsl(${(h + 28) % 360} 58% 38%))`,
    soft: mode === 'dark' ? `hsla(${h}, 70%, 55%, 0.16)` : `hsla(${h}, 70%, 50%, 0.10)`,
    ink: mode === 'dark' ? `hsl(${h} 75% 74%)` : `hsl(${h} 60% 32%)`,
  };
};

export type DescBlock = { kind: 'heading' | 'para'; text: string } | { kind: 'list'; items: string[] };

// Заголовки, которые Workday склеивает с текстом в одну строку
const INLINE_HEADINGS = [
  'About the Team',
  'About the Role',
  'About You',
  'About Us',
  "What You'll Do",
  'What You Will Do',
  "What You'll Bring",
  'Responsibilities',
  'Key Responsibilities',
  'Basic Qualifications',
  'Minimum Qualifications',
  'Preferred Qualifications',
  'Other Qualifications',
  'Qualifications',
  'Requirements',
  'Benefits',
  'Обязанности',
  'Требования',
  'Условия',
  'Мы предлагаем',
];
const INLINE_RE = new RegExp(`\\s(${INLINE_HEADINGS.map((h) => h.replace(/'/g, "['’]")).join('|')}):?\\s+(?=[A-ZА-ЯЁ])`, 'g');
const BULLET_RE = /^\s*(?:[-–•*·▪●]|\d{1,2}[.)])\s+/;

const isHeading = (line: string) => {
  const t = line.trim();
  if (t.length < 3 || t.length > 70 || /[.!?;,]$/.test(t.replace(/:$/, ''))) return false;
  const letters = t.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 3 && letters === letters.toUpperCase()) return true;
  return t.endsWith(':') && t.split(/\s+/).length <= 7;
};

/** Длинный абзац без переносов режем по 3 предложения — так его можно читать. */
const chunkSentences = (text: string): string[] => {
  if (text.length < 600) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) ?? [text];
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += 3) out.push(sentences.slice(i, i + 3).join('').trim());
  return out.filter(Boolean);
};

/**
 * Описание вакансии → заголовки, абзацы и списки. Источники отдают текст по-разному:
 * Ashby — с переносами и «- », Sber — пункты через « * » в одной строке, Workday — всё одной строкой.
 */
export const descriptionBlocks = (raw: string): DescBlock[] => {
  let text = raw.replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  if (!text.includes('\n')) text = text.replace(INLINE_RE, (_, h: string) => `\n\n${h}:\n`);
  const blocks: DescBlock[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (list?.length) blocks.push({ kind: 'list', items: list });
    list = null;
  };
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    // «* пункт * пункт * пункт» — список в одной строке
    if (/^[*•·]\s/.test(line) && / [*•·] /.test(line)) {
      flush();
      blocks.push({ kind: 'list', items: line.slice(1).split(/\s[*•·]\s/).map((s) => s.trim()).filter(Boolean) });
      continue;
    }
    if (BULLET_RE.test(line)) {
      (list ??= []).push(line.replace(BULLET_RE, ''));
      continue;
    }
    flush();
    if (isHeading(line)) blocks.push({ kind: 'heading', text: line.replace(/:$/, '') });
    else for (const p of chunkSentences(line)) blocks.push({ kind: 'para', text: p });
  }
  flush();
  return blocks;
};

/** «🇺🇸 США, 🇩🇪 Германия, ещё 3». */
export const countriesLine = (codes: string[], max = 4) => {
  const shown = codes.slice(0, max).map((code) => `${flag(code)} ${countryName(code)}`);
  if (codes.length > max) shown.push(`ещё ${codes.length - max}`);
  return shown.join(', ');
};

/** Слагаемые score; если их нет (старые вакансии) — совпавшие слова без баллов. */
export const scoreParts = (job: Pick<JobListItem, 'score_parts' | 'matched'>): ScorePart[] =>
  job.score_parts.length ? job.score_parts : job.matched.map((label) => ({ label, points: 0 }));

/** Цвет оценки: от 50 — зелёный, от 30 — акцент, ниже — приглушённый. */
export const scoreColor = (score: number, c: Palette) => (score >= 50 ? c.success : score >= 30 ? c.accent : c.textMuted);

/** Цвет совпадения с резюме: от 60% — зелёный, от 35% — акцент, ниже — предупреждение. */
export const matchColor = (percent: number | null, c: Palette) =>
  percent == null ? c.textSubtle : percent >= 60 ? c.success : percent >= 35 ? c.accent : c.warning;
