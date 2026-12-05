export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  avatar_url?: string;
  role: 'user' | 'admin';
  email_verified: boolean;
  is_active: boolean;
  is_admin: boolean;
  last_login?: string;
}

/** Пользователь в админке: служебные даты и состояние безопасности. */
export interface AdminUser extends User {
  created_at?: string;
  updated_at?: string;
  last_seen_at?: string | null;
  last_seen_ip?: string | null;
  locked_until?: string | null;
  failed_login_attempts?: number;
  mfa_enabled?: boolean;
}

export interface UserCreate {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
}

export interface UserLogin {
  email: string;
  password: string;
  /** Код из приложения-аутентификатора (если у аккаунта включена 2FA) */
  otp_code?: string;
}

export interface UserUpdate {
  first_name?: string;
  last_name?: string;
  avatar_url?: string | null;
}

// Question types
/** content — запись импортирована из каталога content/ и в админке только для чтения. */
export type ContentSource = 'content' | 'admin';

export interface Question {
  id: string;
  title: string;
  slug: string;
  content: ContentBlock[];
  /** Подсказки перед эталоном: [с чего зайти, план ответа]; пусто — без лестницы. */
  hints?: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  is_published: boolean;
  created_at: string;
  updated_at: string;
  category_id?: string; // ID категории
  category?: Category;
  company_id?: string | null; // ID первой компании (для старых клиентов)
  companies?: QuestionCompany[];
  user_id?: string | null; // кто создал (только аудит)
  source?: ContentSource;
  answers?: Answer[]; // Ответы на вопрос
  exclude_inactive_categories?: boolean,
  is_completed?: boolean;
}

export interface QuestionCompany {
  id: string;
  name: string;
  slug: string;
  source_url?: string | null;
}

export interface QuestionCreate {
  title: string;
  slug: string;
  content: ContentBlock[];
  difficulty: 'easy' | 'medium' | 'hard';
  is_published: boolean;
  category_id: string;
  user_id?: string | null;
  company_ids?: string[];
}

export interface QuestionUpdate {
  title?: string;
  slug?: string;
  content?: ContentBlock[];
  difficulty?: 'easy' | 'medium' | 'hard';
  is_published?: boolean;
  category_id?: string;
  user_id?: string | null;
  company_ids?: string[];
}

export interface QuestionListResponse {
  items: Question[];
  total: number;
  facets?: { difficulty: Record<'easy' | 'medium' | 'hard', number> };
}

/** Ответ GET /questions/by-slug/{slug}: вопрос с ответами и соседями внутри категории. */
export interface QuestionDetail extends Question {
  next_id?: string | null;
  next_slug?: string | null;
  prev_id?: string | null;
  prev_slug?: string | null;
}

/** Степень знания вопроса: прошёл (полный ответ), частично, не прошёл. Нет отметки — «не выполнял». */
export type MasteryLevel = 'passed' | 'partial' | 'failed';

export interface MyProgress {
  /** «Прошёл» — только они считаются выполненными в прогрессе. */
  completed_ids: string[];
  partial_ids?: string[];
  failed_ids?: string[];
  /** Пора повторить: срок интервального повторения наступил (вопрос есть и в своём уровне). */
  due_ids?: string[];
  favorite_ids: string[];
  /** Ссылки шагов роадмапов, отмеченных пройденными вручную (главы симулятора: /system-design/ch7). */
  done_links?: string[];
}

// Answer types
export interface Answer {
  id: string;
  question_id: string;
  content: ContentBlock[];
  created_at?: string;
  updated_at?: string;
  is_published?: boolean;
  source?: ContentSource;
}

export interface AnswerCreate {
  content: ContentBlock[];
  is_published: boolean;
}

export interface AnswerUpdate {
  content?: ContentBlock[];
}

// Category types
export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  is_active: boolean;
  question_count: number;
  source?: ContentSource;
}

export interface CategoryCreate {
  name: string;
  slug: string;
  description?: string;
}

export interface CategoryUpdate {
  name?: string;
  slug?: string;
  description?: string;
  is_active?: boolean;
}

export interface CategoryListResponse {
  items: Category[];
  total: number;
}

// Company types
export interface Company {
  id: string;
  name: string;
  level: string;
  slug: string;
  description?: string;
  logo_url?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  questions_count?: number;
  completed_questions_count?: number;
  source?: ContentSource;
}

export interface CompanyCreate {
  name: string;
  slug: string;
  description?: string;
  logo_url?: string;
}

export interface CompanyUpdate {
  name?: string;
  slug?: string;
  description?: string;
  logo_url?: string;
  is_active?: boolean;
}

export interface CompanyListResponse {
  items: Company[];
  total: number;
  page: number;
  page_size: number;
}

// Content block types
export type ContentType = 'heading' | 'paragraph' | 'code' | 'info' | 'warning' | 'image' | 'diagram' | 'constructor' | 'practice';
export type ProgrammingLanguage = 'python' | 'sql' | 'bash' | 'html' | 'css' | 'json' | 'yaml' | 'markdown' | 'text' | 'other';

interface BlockBase {
  order?: number;
}

export interface TextBlock extends BlockBase {
  type: 'heading' | 'paragraph' | 'info' | 'warning';
  data?: { text?: string };
}

export interface CodeContentBlock extends BlockBase {
  type: 'code';
  data?: { code?: string; text?: string; language?: ProgrammingLanguage };
}

export interface ImageBlock extends BlockBase {
  type: 'image';
  /** url: абсолютный адрес или путь `media/...` относительно API (картинки из content/images/). */
  data?: { url?: string; alt?: string; caption?: string };
}

/** Схема в синтаксисе Mermaid: рисуется в браузере. */
export interface DiagramBlock extends BlockBase {
  type: 'diagram';
  data?: { code?: string; caption?: string };
}

/** Кусок задания-конструктора: в вопросе — без порядка и вложенности. */
export interface ConstructorPiece {
  id: string;
  text: string;
}

/** Шаг эталона конструктора: позиция задаётся порядком в списке, indent — вложенность (0..3). */
export interface ConstructorStep extends ConstructorPiece {
  indent: number;
}

/** replace — конструктор вместо текстового ответа, with_text — сборка плюс объяснение словами. */
export type ConstructorMode = 'replace' | 'with_text';

/** sequence — алгоритм из шагов, schema — схема БД из полей и внешних ключей. */
export type ConstructorKind = 'sequence' | 'schema';

/** Поле эталонной схемы: ref — таблица, на которую ссылается внешний ключ. */
export interface SchemaFieldRef {
  name: string;
  ref?: string;
}

export interface SchemaTableRef {
  name: string;
  fields: SchemaFieldRef[];
}

/**
 * Задание-конструктор: кандидат собирает решение из блоков.
 * В вопросе лежат перемешанные куски (pieces; для схемы ещё имена таблиц — tables),
 * в эталонном ответе — решение (solution) или схема (schema).
 */
export interface ConstructorBlock extends BlockBase {
  type: 'constructor';
  data?: {
    kind: ConstructorKind;
    mode?: ConstructorMode;
    prompt?: string;
    /** with_text: что объяснить словами — эту часть оценивает ИИ. */
    text_prompt?: string;
    pieces?: ConstructorPiece[];
    tables?: string[];
    solution?: ConstructorStep[];
    schema?: SchemaTableRef[];
  };
}

/** Способ сравнения результата с ожидаемым в тестах задачи с запуском кода. */
export type PracticeCompare = 'exact' | 'unordered' | 'unordered_deep' | 'float';

/** Тест: аргументы вызова и ожидаемый результат; example — пример из условия, идёт в «Запустить». */
export interface PracticeCase {
  args: unknown[];
  expected: unknown;
  example?: boolean;
}

/** SQL-задача: порядок строк результата важен (ordered) или нет. */
export type SqlPracticeCompare = 'unordered' | 'ordered';

/** Ячейка ожидаемой строки результата SQL-задачи. */
export type SqlCell = string | number | boolean | null;

/** Тест SQL-задачи: данные поверх общей схемы и ожидаемые строки; example — идёт в «Запустить». */
export interface SqlPracticeCase {
  setup?: string;
  expected: SqlCell[][];
  example?: boolean;
}

/**
 * Задача с запуском кода. Python: кандидат пишет функцию entry, браузер проверяет её на тестах.
 * SQL: кандидат пишет запрос к таблицам schema, PGlite в браузере сверяет строки результата.
 */
export interface PracticeBlock extends BlockBase {
  type: 'practice';
  data?:
    | { lang: 'python'; entry: string; starter: string; compare?: PracticeCompare; cases: PracticeCase[] }
    | { lang: 'sql'; schema_sql: string; columns: string[]; starter: string; compare?: SqlPracticeCompare; cases: SqlPracticeCase[] };
}

/** Блок контента в формате API (data зависит от type; поля опциональны для совместимости). */
export interface ContentBlock {
  type: ContentType;
  data?: {
    text?: string;
    code?: string;
    language?: ProgrammingLanguage;
    url?: string;
    alt?: string;
    caption?: string;
    kind?: ConstructorKind;
    mode?: ConstructorMode;
    prompt?: string;
    text_prompt?: string;
    pieces?: ConstructorPiece[];
    tables?: string[];
    solution?: ConstructorStep[];
    schema?: SchemaTableRef[];
    lang?: 'python' | 'sql';
    entry?: string;
    starter?: string;
    compare?: PracticeCompare | SqlPracticeCompare;
    cases?: PracticeCase[] | SqlPracticeCase[];
    /** SQL-задача: общая схема (CREATE TABLE …) и колонки результата. */
    schema_sql?: string;
    columns?: string[];
  };
  order?: number;
}

/** Строгая форма блока для новых компонентов и сгенерированных типов (union по type). */
export type StrictContentBlock = TextBlock | CodeContentBlock | ImageBlock | DiagramBlock | ConstructorBlock | PracticeBlock;

export const isCodeBlock = (b: ContentBlock): b is ContentBlock & { type: 'code' } =>
  b.type === 'code';

// Raw content block from API (flat structure)
export interface RawContentBlock {
  type: ContentType;
  content?: string;
  text?: string;
  language?: ProgrammingLanguage;
  url?: string;
  alt?: string;
}

// API Response types
export interface ApiError {
  detail: string;
  status_code?: number;
}

export interface PaginationParams {
  page_number?: number;
  limit?: number;
}

// Filter and Sort types
export interface QuestionFilters {
  is_published?: boolean;
  difficulty?: 'easy' | 'medium' | 'hard';
  search?: string;
}

export interface QuestionSort {
  sort_by?: string;
  order?: 'asc' | 'desc';
}


export interface FavoriteItem {
  favorite_id: string;
  question_id: string;
  question_title: string;
  question_difficulty: string | null;
  question_category_id: string | null;
  question_category_name: string | null;
  user_id: string;
  added_at: string;
}

export interface FavoritesResponse {
  items: FavoriteItem[];
  total: number;
}
/** ИИ-оценка ответа на собеседовании (POST /questions/{id}/ai-review). */
export interface AIReview {
  /** Id проверки на сервере: по нему отвечают на уточняющий вопрос. */
  review_id: string;
  /** Оценка с учётом потолка за подсказки. */
  score: number;
  /** Оценка модели до потолка (нет в старых сессиях). */
  raw_score?: number;
  /** Сколько подсказок учтено. */
  hints?: number;
  summary: string;
  strengths: string[];
  gaps: string[];
  mistakes: string[];
  improved_answer: string;
  follow_up: string;
  model: string;
  used_today: number;
  daily_limit: number;
}

/** POST /ai-reviews/:id/follow-up: оценка ответа на уточнение и итог вопроса. */
export interface FollowUpReply {
  follow_up_id: string;
  score: number;
  comment: string;
  next_follow_up: string | null;
  follow_ups: { question: string; score: number; skipped: boolean }[];
  final_score: number;
}

/** GET /admin/ai-settings: ключ наружу не отдаётся, только последние символы. */
export interface AIAdminSettings {
  enabled: boolean;
  effective_enabled: boolean;
  model: string;
  daily_limit_per_user: number;
  key_set: boolean;
  key_source: 'admin' | 'env' | null;
  key_hint: string | null;
  key_unreadable: boolean;
  env_key_set: boolean;
  env_model: string;
  env_daily_limit: number;
  models: { id: string; price_in_rub: number; price_out_rub: number }[];
  usage: { today_reviews: number; today_failed: number; today_cost_rub: string; month_reviews: number; month_cost_rub: string };
  updated_at: string | null;
}

/** PUT /admin/ai-settings: неотправленное поле не меняется, null — «как в .env». */
export interface AIAdminSettingsUpdate {
  enabled?: boolean;
  model?: string | null;
  daily_limit_per_user?: number | null;
  api_key?: string;
  clear_api_key?: boolean;
}

export interface AITestResult {
  ok: boolean;
  model: string;
  message: string;
}

export interface AIReviewStatus {
  enabled: boolean;
  model: string | null;
  daily_limit: number;
  used_today: number;
}

// ==================== Подписка и оплата ====================

export type BillingFeature = 'jobs.feed' | 'jobs.queue';
export type JobsMode = 'off' | 'admin' | 'paid' | 'all';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';
export type PaymentStatus = 'pending' | 'succeeded' | 'canceled' | 'refunded';

export interface Plan {
  code: string;
  title: string;
  description: string | null;
  /** Цена в копейках. */
  price_minor: number;
  currency: string;
  period_days: number;
  features: string[];
  limits: Record<string, number>;
  is_active: boolean;
}

export interface Subscription {
  id: string;
  plan_code: string;
  plan_title: string;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  provider: string;
  is_effective: boolean;
}

/** GET /me/access: что доступно пользователю; разделы показываются по `features`. */
export interface Access {
  features: string[];
  limits: Record<string, number>;
  subscription: Subscription | null;
  can_purchase: boolean;
  /** Только для админа. */
  jobs_mode: JobsMode | null;
}

export interface Payment {
  id: string;
  plan_code: string;
  plan_title: string;
  amount_minor: number;
  currency: string;
  status: PaymentStatus;
  provider: string;
  confirmation_url: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface AdminSubscription extends Subscription {
  user_id: string;
  user_email: string;
  granted_by_email: string | null;
}

export interface AdminPayment extends Payment {
  user_id: string;
  user_email: string;
}

export interface PlanUpdate {
  title?: string;
  description?: string | null;
  price_minor?: number;
  is_active?: boolean;
}

// ==================== Собеседование «как в компании на грейд» ====================

export type MockGrade = 'junior' | 'middle' | 'senior';
export type TimerMode = 'off' | 'soft' | 'strict';
export type MockVerdict = 'pass' | 'borderline' | 'fail';

export interface MockPreview {
  preset: { grade: MockGrade; questions: number; minutes: number; question_minutes: number; pass_score: number };
  total: number;
  company_count: number;
  bank_count: number;
  behavioral: boolean;
  company_questions_total: number;
}

export interface MockQuestion {
  question_id: string;
  position: number;
  source: 'company' | 'bank';
  title: string;
  slug: string;
  difficulty: string;
  category: string | null;
  topic: string;
  review_id: string | null;
  score: number | null;
  main_score: number | null;
  follow_ups: { question: string; score: number; skipped: boolean }[];
  self_mark: 'knew' | 'partial' | 'missed' | null;
  self_assessed: boolean;
  answered: boolean;
  revealed: boolean;
  seconds_spent: number;
  overtime: boolean;
  gaps: string[];
}

export interface MockInterview {
  id: string;
  company_id: string;
  company_name: string;
  grade: MockGrade;
  timer_mode: TimerMode;
  follow_ups: boolean;
  question_seconds: number;
  total_seconds: number;
  extra_seconds: number;
  started_at: string;
  finished_at: string | null;
  questions: MockQuestion[];
}

export interface MockAnswerUpdate {
  review_id: string | null;
  score: number | null;
  self_mark: 'knew' | 'partial' | 'missed' | null;
  answered: boolean;
  revealed: boolean;
  seconds_spent: number;
  overtime: boolean;
  gaps: string[];
}

export interface MockTopic {
  topic: string;
  average: number;
  count: number;
}

export interface MockReport {
  interview: MockInterview;
  verdict: MockVerdict;
  pass_score: number;
  average: number;
  answered: number;
  scored: number;
  self_assessed: number;
  duration_seconds: number;
  time_limit_seconds: number;
  overtime_questions: number;
  company_count: number;
  bank_count: number;
  weak_topics: MockTopic[];
  strong_topics: MockTopic[];
  to_repeat: MockQuestion[];
}

export interface MockSummary {
  id: string;
  grade: MockGrade;
  started_at: string;
  finished_at: string | null;
  total: number;
  answered: number;
  average: number;
  verdict: MockVerdict;
}

/** Личная заметка к вопросу (GET /me/notes, PUT /questions/{id}/note). */
export interface QuestionNote {
  question_id: string;
  /** Пустая строка — заметки нет. */
  text: string;
  updated_at: string | null;
}

/** Цель на день и серия (GET /me/streak). День — по Москве. */
export interface StudyStreak {
  daily_goal: number | null;
  /** Разных вопросов, оценённых сегодня. */
  today_count: number;
  /** Дней подряд с хотя бы одной оценкой; сегодняшний день не обязателен до его конца. */
  streak: number;
  best_streak: number;
  active_today: boolean;
  /** Последние 14 дней, от старых к сегодняшнему. */
  days: { date: string; count: number }[];
}

/** День аналитики профиля (GET /me/activity). */
export interface ActivityDay {
  date: string;
  /** Разных вопросов, оценённых в этот день. */
  count: number;
  passed: number;
  partial: number;
  failed: number;
}

/** Аналитика занятий для профиля: 182 дня по Москве и итоги за всё время. */
export interface StudyActivity {
  days: ActivityDay[];
  total_attempts: number;
  rated_questions: number;
  active_days: number;
  ai_reviews: number;
  ai_avg_score: number | null;
  member_since: string;
}

/** Одна засчитанная оценка вопроса (GET /questions/{id}/history). */
export interface QuestionAttempt {
  level: MasteryLevel;
  created_at: string;
  /** Балл ИИ-проверки, по итогам которой поставлена оценка. */
  ai_score: number | null;
}
