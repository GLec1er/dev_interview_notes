/** Типы раздела «Вакансии» — берутся из сгенерированной схемы API (yarn gen:api). */
import type { components } from './api.generated';

type S = components['schemas'];

export type JobListItem = S['JobListItem'];
export type JobPage = S['JobPage'];
export type JobDetail = S['JobDetail'];
export type JobMatch = S['JobMatch'];
export type JobsMeta = S['JobsMeta'];
export type Compensation = S['Compensation'];
export type Resume = S['ResumeOut'];
export type ResumeInput = S['ResumeCreate'];
export type ResumePatch = S['ResumeUpdate'];
export type Application = S['ApplicationOut'];
/** В схеме поля со значением по умолчанию помечены обязательными — на входе они необязательны. */
type Defaults<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export type ApplicationInput = Defaults<S['ApplicationCreate'], 'location' | 'notes' | 'letter' | 'letter_subject'>;
export type ApplicationPatch = S['ApplicationUpdate'];
export type Queue = S['QueueOut'];
export type Stage = Application['stage'];
export type MobilityStatus = JobListItem['visa'];
export type JobSource = S['JobSourceOut'];
export type JobSourceInput = S['JobSourceCreate'];
export type JobSourcePatch = S['JobSourceUpdate'];
export type JobRun = S['JobRunOut'];
export type JobsAdminOverview = S['JobsAdminOverview'];
export type JobPrepare = S['JobPrepare'];
export type RequirementCheck = S['RequirementCheck'];
export type TailorEdit = S['TailorEdit'];
export type Verdict = S['Verdict'];
export type InterviewPlan = S['InterviewPlan'];
export type Letter = S['LetterOut'];
export type LetterAI = S['LetterAIOut'];
export type ResumeImport = S['ResumeImportOut'];
export type SavedSearch = S['SavedSearchOut'];
export type FeedQuery = S['FeedQuery'];
export type Preferences = S['PreferencesOut'];
export type MatchProfile = S['MatchProfile'];
export type MatchProfileOut = S['MatchProfileOut'];
export type Funnel = S['FunnelOut'];
export type CountryCount = S['CountryCount'];
export type ScorePart = S['ScorePart'];

export type Region = NonNullable<S['QueueFill']['regions']>[number];
export type Workplace = NonNullable<S['QueueFill']['workplace']>[number];
export type RoleGroup = NonNullable<S['QueueFill']['roles']>[number];
export type FeedSort = NonNullable<S['QueueFill']['sort']>;
export type FeedView = NonNullable<S['QueueFill']['view']>;
export type MoveAxis = NonNullable<S['QueueFill']['move_axis']>;

/** Фильтры ленты; те же поля уходят в «Добрать очередь». */
export interface JobFilters {
  q: string;
  regions: Region[];
  /** Страны ISO 3166-1 alpha-2 — выбираются на карте. */
  countries: string[];
  workplace: Workplace[];
  roles: RoleGroup[];
  companies: string[];
  min_score: number;
  min_match: number;
  with_salary: boolean;
  mobility: boolean;
  new_only: boolean;
  show_hidden: boolean;
  /** Подборка: все, «Для переезда», «Валютная удалёнка». */
  view: FeedView;
  /** Только для view=move; '' — любая ось. */
  move_axis: MoveAxis | '';
  /** Только для view=fx; '' — любая валюта. */
  currency: string;
  sort: FeedSort;
  /** Применить ответы подбора (страны, формат, направления) поверх фильтров. */
  personal: boolean;
}
