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
export type ApplicationInput = Defaults<S['ApplicationCreate'], 'location' | 'notes'>;
export type ApplicationPatch = S['ApplicationUpdate'];
export type Queue = S['QueueOut'];
export type Stage = Application['stage'];
export type MobilityStatus = JobListItem['visa'];
export type JobSource = S['JobSourceOut'];
export type JobSourceInput = S['JobSourceCreate'];
export type JobSourcePatch = S['JobSourceUpdate'];
export type JobRun = S['JobRunOut'];
export type JobsAdminOverview = S['JobsAdminOverview'];

export type Region = NonNullable<S['QueueFill']['regions']>[number];
export type Workplace = NonNullable<S['QueueFill']['workplace']>[number];
export type RoleGroup = NonNullable<S['QueueFill']['roles']>[number];
export type FeedSort = NonNullable<S['QueueFill']['sort']>;

/** Фильтры ленты; те же поля уходят в «Добрать очередь». */
export interface JobFilters {
  q: string;
  regions: Region[];
  workplace: Workplace[];
  roles: RoleGroup[];
  companies: string[];
  min_score: number;
  min_match: number;
  with_salary: boolean;
  mobility: boolean;
  new_only: boolean;
  show_hidden: boolean;
  sort: FeedSort;
}
