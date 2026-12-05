import type { Compensation, JobFilters, MatchProfile, MobilityStatus, Region, RoleGroup, Stage, Workplace } from '../../types/jobs';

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
