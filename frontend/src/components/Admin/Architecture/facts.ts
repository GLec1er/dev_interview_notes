/*
 * Факты о системе, собранные из кода (модели SQLAlchemy, роутеры FastAPI,
 * docker-compose.prod.yml, Caddyfile, deploy.sh, CI, frontend/src).
 * Это снимок: при изменении схемы БД, эндпоинтов или инфраструктуры обнови здесь.
 */
import type { ApiRouter, Column, EdgeFacts } from './types';

export const DB_TABLES: Record<string, { columns: Column[]; constraints: string[] }> = {
  users: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
        note: 'default uuid4',
      },
      {
        name: 'first_name',
        type: 'varchar(100)',
        indexed: true,
      },
      {
        name: 'last_name',
        type: 'varchar(100)',
        indexed: true,
      },
      {
        name: 'email',
        type: 'varchar(255)',
        unique: true,
        indexed: true,
      },
      {
        name: 'avatar_url',
        type: 'varchar(500)',
        nullable: true,
      },
      {
        name: 'password',
        type: 'text',
        note: 'хеш пароля, deferred — грузится только при входе',
      },
      {
        name: 'email_verified',
        type: 'bool',
        nullable: true,
        note: 'default False',
      },
      {
        name: 'last_login',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'failed_login_attempts',
        type: 'int',
        note: 'default 0',
      },
      {
        name: 'locked_until',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'token_version',
        type: 'int',
        note: 'server_default 0',
      },
      {
        name: 'role',
        type: 'enum userrole',
        note: 'в БД USER | ADMIN (в Python user | admin), default USER; источник истины для прав',
      },
      {
        name: 'is_active',
        type: 'bool',
        indexed: true,
        note: 'default True',
      },
      {
        name: 'is_admin',
        type: 'bool',
        note: 'устаревшая колонка, синхронизируется из role',
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        note: 'server_default now()',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'server_default now(), onupdate now()',
      },
    ],
    constraints: ['UNIQUE INDEX uq_users_email_lower ON lower(email)'],
  },
  password_reset_tokens: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'token_sha256',
        type: 'varchar(64)',
        unique: true,
        note: 'хранится только sha256 токена',
      },
      {
        name: 'user_id',
        type: 'uuid',
        indexed: true,
        fk: 'users.id · CASCADE',
      },
      {
        name: 'expires_at',
        type: 'timestamptz',
      },
      {
        name: 'used_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        note: 'server_default now()',
      },
    ],
    constraints: [],
  },
  admin_audit_log: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        indexed: true,
        note: 'server_default now()',
      },
      {
        name: 'actor_id',
        type: 'uuid',
        indexed: true,
        nullable: true,
        fk: 'users.id · SET NULL',
      },
      {
        name: 'actor_email',
        type: 'varchar(255)',
        nullable: true,
      },
      {
        name: 'action',
        type: 'varchar(120)',
      },
      {
        name: 'entity',
        type: 'varchar(50)',
        indexed: true,
      },
      {
        name: 'entity_id',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'diff',
        type: 'jsonb',
        nullable: true,
      },
    ],
    constraints: [],
  },
  feedback: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'user_id',
        type: 'uuid',
        indexed: true,
        nullable: true,
        fk: 'users.id · SET NULL',
      },
      {
        name: 'feedback_type',
        type: 'varchar(20)',
      },
      {
        name: 'subject',
        type: 'varchar(200)',
      },
      {
        name: 'message',
        type: 'text',
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        indexed: true,
        note: 'server_default now()',
      },
      {
        name: 'sent_at',
        type: 'timestamptz',
        nullable: true,
        note: 'когда письмо ушло; NULL — не отправлено',
      },
    ],
    constraints: [],
  },
  companies: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'name',
        type: 'varchar(200)',
        indexed: true,
      },
      {
        name: 'level',
        type: 'enum levelcompanyinterview',
        indexed: true,
        nullable: true,
        note: 'в БД JUNIOR | MIDDLE | SENIOR (в Python junior | …), default JUNIOR',
      },
      {
        name: 'slug',
        type: 'varchar(255)',
        unique: true,
        indexed: true,
      },
      {
        name: 'description',
        type: 'text',
        nullable: true,
      },
      {
        name: 'logo_url',
        type: 'varchar(500)',
        nullable: true,
      },
      {
        name: 'is_active',
        type: 'bool',
        indexed: true,
        note: 'default True',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin, server_default admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
        note: 'sha256 контентной части при импорте',
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        note: 'server_default now()',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'onupdate now()',
      },
    ],
    constraints: ['INDEX idx_companies_slug_active (slug, is_active)'],
  },
  categories: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'name',
        type: 'varchar(100)',
        unique: true,
        indexed: true,
      },
      {
        name: 'description',
        type: 'text',
        nullable: true,
      },
      {
        name: 'slug',
        type: 'varchar(100)',
        unique: true,
        indexed: true,
      },
      {
        name: 'is_active',
        type: 'bool',
        indexed: true,
        note: 'default True',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
    ],
    constraints: ['нет created_at/updated_at в модели'],
  },
  questions: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'title',
        type: 'varchar(500)',
        indexed: true,
      },
      {
        name: 'slug',
        type: 'varchar(255)',
        unique: true,
        indexed: true,
      },
      {
        name: 'content',
        type: 'jsonb',
        note: 'блоки контента, default []',
      },
      {
        name: 'difficulty',
        type: 'enum difficultyquestionlevel',
        indexed: true,
        note: 'в БД EASY | MEDIUM | HARD (в Python easy | medium | hard)',
      },
      {
        name: 'is_published',
        type: 'bool',
        indexed: true,
        note: 'default False',
      },
      {
        name: 'position',
        type: 'int',
        note: 'порядок внутри категории, server_default 0',
      },
      {
        name: 'company_id',
        type: 'uuid',
        indexed: true,
        nullable: true,
        fk: 'companies.id · SET NULL',
        note: 'устаревшая связь 1:N, из API не заполняется',
      },
      {
        name: 'category_id',
        type: 'uuid',
        indexed: true,
        fk: 'categories.id · SET NULL',
        note: 'NOT NULL при ondelete SET NULL — противоречие в схеме',
      },
      {
        name: 'created_by',
        type: 'uuid',
        indexed: true,
        nullable: true,
        fk: 'users.id · SET NULL',
        note: 'только аудит',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'onupdate now()',
      },
    ],
    constraints: [
      'GIN INDEX idx_questions_content_gin (content)',
      'INDEX idx_questions_difficulty_published (difficulty, is_published, created_at)',
      'INDEX idx_questions_category (category_id, is_published, created_at)',
      'INDEX idx_questions_category_position (category_id, position, id)',
      'INDEX idx_questions_company (company_id, is_published, created_at)',
      'INDEX idx_questions_company_category (company_id, category_id, is_published, difficulty)',
    ],
  },
  question_companies: {
    columns: [
      {
        name: 'question_id',
        type: 'uuid',
        pk: true,
        fk: 'questions.id · CASCADE',
      },
      {
        name: 'company_id',
        type: 'uuid',
        pk: true,
        indexed: true,
        fk: 'companies.id · CASCADE',
      },
      {
        name: 'source_url',
        type: 'varchar(1000)',
        nullable: true,
        note: 'публичный источник связи вопроса с компанией',
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        note: 'server_default now()',
      },
    ],
    constraints: ['PK (question_id, company_id) — связь M:N вопросов и компаний'],
  },
  answers: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'question_id',
        type: 'uuid',
        indexed: true,
        fk: 'questions.id · CASCADE',
      },
      {
        name: 'content',
        type: 'jsonb',
        note: 'блоки контента, default []',
      },
      {
        name: 'is_published',
        type: 'bool',
        indexed: true,
        note: 'default False',
      },
      {
        name: 'created_by',
        type: 'uuid',
        indexed: true,
        nullable: true,
        fk: 'users.id · SET NULL',
        note: 'только аудит',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'onupdate now()',
      },
    ],
    constraints: [],
  },
  question_completions: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'user_id',
        type: 'uuid',
        indexed: true,
        fk: 'users.id · CASCADE',
      },
      {
        name: 'question_id',
        type: 'uuid',
        indexed: true,
        fk: 'questions.id · CASCADE',
      },
      {
        name: 'level',
        type: 'varchar(16)',
        note: "passed | partial | failed, server_default 'passed'",
      },
      {
        name: 'completed_at',
        type: 'timestamptz',
        indexed: true,
        note: 'server_default now()',
      },
    ],
    constraints: [
      'UNIQUE uq_user_question_completion (user_id, question_id)',
      'INDEX idx_completions_user_completed_at (user_id, completed_at)',
      'INDEX idx_completions_question_count (question_id, completed_at)',
      'PARTIAL INDEX idx_completions_active_users (user_id, question_id) WHERE user_id IS NOT NULL',
    ],
  },
  question_favorites: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'user_id',
        type: 'uuid',
        indexed: true,
        fk: 'users.id · CASCADE',
      },
      {
        name: 'question_id',
        type: 'uuid',
        indexed: true,
        fk: 'questions.id · CASCADE',
      },
      {
        name: 'added_at',
        type: 'timestamptz',
        indexed: true,
        note: 'server_default now()',
      },
    ],
    constraints: [
      'UNIQUE uq_user_question_favorite (user_id, question_id)',
      'INDEX idx_favorites_user_added_at (user_id, added_at)',
      'INDEX idx_favorites_question_count (question_id, added_at)',
      'UNIQUE INDEX idx_favorites_user_question (user_id, question_id) — дублирует UNIQUE',
    ],
  },
  roadmaps: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'title',
        type: 'varchar(255)',
        indexed: true,
      },
      {
        name: 'slug',
        type: 'varchar(255)',
        unique: true,
        indexed: true,
      },
      {
        name: 'profession',
        type: 'varchar(100)',
        indexed: true,
      },
      {
        name: 'description',
        type: 'text',
        nullable: true,
      },
      {
        name: 'is_active',
        type: 'bool',
        indexed: true,
        note: 'default True',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'onupdate now()',
      },
    ],
    constraints: ['INDEX idx_roadmaps_profession_active (profession, is_active)'],
  },
  roadmap_items: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'roadmap_id',
        type: 'uuid',
        indexed: true,
        fk: 'roadmaps.id · CASCADE',
      },
      {
        name: 'category_id',
        type: 'uuid',
        indexed: true,
        fk: 'categories.id · CASCADE',
      },
      {
        name: 'question_ids',
        type: 'jsonb',
        nullable: true,
        note: 'список ID вопросов; пусто — все вопросы категории',
      },
      {
        name: 'order',
        type: 'int',
        note: 'порядок шага, default 0',
      },
      {
        name: 'title',
        type: 'varchar(200)',
        nullable: true,
        note: 'название шага; пусто — имя категории',
      },
      {
        name: 'source',
        type: 'varchar(20)',
        note: 'content | admin (ContentManagedMixin)',
      },
      {
        name: 'content_hash',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'imported_at',
        type: 'timestamptz',
        nullable: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
      },
      {
        name: 'updated_at',
        type: 'timestamptz',
        note: 'onupdate now()',
      },
    ],
    constraints: ['INDEX idx_roadmap_items_roadmap_order (roadmap_id, order)'],
  },
  content_imports: {
    columns: [
      {
        name: 'id',
        type: 'uuid',
        pk: true,
      },
      {
        name: 'created_at',
        type: 'timestamptz',
        indexed: true,
        note: 'server_default now()',
      },
      {
        name: 'git_sha',
        type: 'varchar(64)',
        nullable: true,
      },
      {
        name: 'stats',
        type: 'jsonb',
        note: 'журнал импорта контента: что изменилось',
      },
    ],
    constraints: [],
  },
};

export const API_MIDDLEWARES: { name: string; what: string }[] = [
  {
    name: 'ServerErrorMiddleware (Starlette, встроенный)',
    what: 'Самый внешний: ловит необработанные исключения и отдаёт 500',
  },
  {
    name: 'RequestIdMiddleware',
    what: 'X-Request-ID (из заголовка или новый uuid), контекст логов, access-лог с длительностью',
  },
  {
    name: 'ServerTimingMiddleware',
    what: 'Только если settings.app.server_timing: заголовок Server-Timing (app dur, db dur, число SQL)',
  },
  {
    name: 'CookieAuthMiddleware',
    what: 'Нет Authorization — берёт cookie access_token и подставляет Bearer-заголовок',
  },
  {
    name: 'CORSMiddleware',
    what: 'CORS по cors_origins/methods/headers из настроек, allow_credentials из конфига',
  },
  {
    name: 'ExceptionMiddleware (Starlette, встроенный)',
    what: 'Самый внутренний: хендлеры из register_exception_handlers (в т.ч. 429 RateLimitExceeded)',
  },
];

export const API_ROUTERS: ApiRouter[] = [
  {
    prefix: '/',
    file: 'app/core/main.py',
    endpoints: [
      {
        method: 'GET',
        path: '/',
        access: 'public',
        what: 'Приветствие и ссылки на /docs и /openapi.json',
      },
      {
        method: 'GET',
        path: '/health/live',
        access: 'public',
        what: 'Liveness: процесс жив, БД не трогает',
      },
      {
        method: 'GET',
        path: '/health/ready',
        access: 'public',
        what: 'Readiness: SELECT 1 в БД, при сбое 503 {status: unavailable}',
      },
      {
        method: 'GET',
        path: '/docs',
        access: 'public',
        what: 'Swagger UI, только вне production',
      },
      {
        method: 'GET',
        path: '/redoc',
        access: 'public',
        what: 'ReDoc, только вне production',
      },
      {
        method: 'GET',
        path: '/openapi.json',
        access: 'public',
        what: 'OpenAPI-схема, только вне production',
      },
    ],
  },
  {
    prefix: '/api/v1/home',
    file: 'app/routers/home.py',
    endpoints: [
      {
        method: 'GET',
        path: '/',
        access: 'public',
        what: 'Публичная витрина вопросов и компаний',
      },
    ],
  },
  {
    prefix: '/api/v1/questions',
    file: 'app/routers/questions.py',
    endpoints: [
      {
        method: 'POST',
        path: '/',
        access: 'admin',
        what: 'Создать вопрос',
      },
      {
        method: 'GET',
        path: '/',
        access: 'user',
        what: 'Список вопросов: фильтры, сортировка, пагинация',
      },
      {
        method: 'GET',
        path: '/by-slug/{slug}',
        access: 'user',
        what: 'Карточка вопроса по slug: ответы, категория, next/prev',
      },
      {
        method: 'GET',
        path: '/{question_id}',
        access: 'user',
        what: 'Вопрос по ID',
      },
      {
        method: 'PUT',
        path: '/{question_id}',
        access: 'admin',
        what: 'Обновить вопрос',
      },
      {
        method: 'DELETE',
        path: '/{question_id}',
        access: 'admin',
        what: 'Удалить вопрос',
      },
    ],
  },
  {
    prefix: '/api/v1/questions',
    file: 'app/routers/answers.py',
    endpoints: [
      {
        method: 'POST',
        path: '/{question_id}/answers/',
        access: 'admin',
        what: 'Создать ответ на вопрос',
      },
      {
        method: 'GET',
        path: '/{question_id}/answers/',
        access: 'user',
        what: 'Все ответы на вопрос (фильтры, сортировка, пагинация)',
      },
      {
        method: 'GET',
        path: '/{question_id}/answers/{answer_id}',
        access: 'user',
        what: 'Ответ по ID',
      },
      {
        method: 'PUT',
        path: '/{question_id}/answers/{answer_id}',
        access: 'admin',
        what: 'Обновить ответ',
      },
      {
        method: 'DELETE',
        path: '/{question_id}/answers/{answer_id}',
        access: 'admin',
        what: 'Удалить ответ',
      },
    ],
  },
  {
    prefix: '/api/v1/questions',
    file: 'app/routers/category.py',
    endpoints: [
      {
        method: 'POST',
        path: '/categories/',
        access: 'admin',
        what: 'Создать категорию',
      },
      {
        method: 'GET',
        path: '/categories/',
        access: 'user',
        what: 'Список категорий с пагинацией',
      },
      {
        method: 'GET',
        path: '/categories/{category_id}',
        access: 'user',
        what: 'Категория по ID',
      },
      {
        method: 'PUT',
        path: '/categories/{category_id}',
        access: 'admin',
        what: 'Обновить категорию',
      },
      {
        method: 'DELETE',
        path: '/categories/{category_id}',
        access: 'admin',
        what: 'Удалить категорию',
      },
    ],
  },
  {
    prefix: '/api/v1/companies',
    file: 'app/routers/companies.py',
    endpoints: [
      {
        method: 'POST',
        path: '/',
        access: 'admin',
        what: 'Создать компанию',
      },
      {
        method: 'GET',
        path: '/',
        access: 'user',
        what: 'Список компаний с пагинацией',
      },
      {
        method: 'GET',
        path: '/with-questions',
        access: 'user',
        what: 'Компании с количеством вопросов',
      },
      {
        method: 'GET',
        path: '/{company_id}',
        access: 'user',
        what: 'Компания по ID',
      },
      {
        method: 'PATCH',
        path: '/{company_id}',
        access: 'admin',
        what: 'Обновить компанию',
      },
      {
        method: 'DELETE',
        path: '/{company_id}',
        access: 'admin',
        what: 'Удалить компанию',
      },
      {
        method: 'GET',
        path: '/{company_id}/questions',
        access: 'user',
        what: 'Вопросы компании с пагинацией (только CurrentActiveUser, без require_access)',
      },
    ],
  },
  {
    prefix: '/api/v1/questions',
    file: 'app/routers/question_completion.py',
    endpoints: [
      {
        method: 'POST',
        path: '/{question_id}/complete',
        access: 'user',
        what: 'Отметить вопрос выполненным',
      },
      {
        method: 'DELETE',
        path: '/{question_id}/complete',
        access: 'user',
        what: 'Снять отметку выполнения',
      },
      {
        method: 'GET',
        path: '/{question_id}/is-completed',
        access: 'user',
        what: 'Выполнен ли вопрос текущим пользователем',
      },
      {
        method: 'GET',
        path: '/completion/stats',
        access: 'user',
        what: 'Статистика выполнения вопросов',
      },
      {
        method: 'GET',
        path: '/completion/stats-by-category',
        access: 'user',
        what: 'Статистика выполнения по категориям',
      },
    ],
  },
  {
    prefix: '/api/v1/questions',
    file: 'app/routers/question_favorite.py',
    endpoints: [
      {
        method: 'POST',
        path: '/{question_id}/favorite',
        access: 'user',
        what: 'Добавить вопрос в избранное',
      },
      {
        method: 'DELETE',
        path: '/{question_id}/favorite',
        access: 'user',
        what: 'Убрать вопрос из избранного',
      },
      {
        method: 'GET',
        path: '/{question_id}/is-favorited',
        access: 'user',
        what: 'В избранном ли вопрос',
      },
      {
        method: 'GET',
        path: '/favorites/list',
        access: 'user',
        what: 'Список избранных вопросов с пагинацией',
      },
    ],
  },
  {
    prefix: '/api/v1/me',
    file: 'app/routers/progress.py',
    endpoints: [
      {
        method: 'GET',
        path: '/progress',
        access: 'user',
        what: 'Выполненные и избранные вопросы текущего пользователя',
      },
    ],
  },
  {
    prefix: '/api/v1/roadmaps',
    file: 'app/routers/roadmap.py',
    endpoints: [
      {
        method: 'GET',
        path: '/',
        access: 'public',
        what: 'Все активные дорожные карты',
      },
      {
        method: 'GET',
        path: '/professions',
        access: 'public',
        what: 'Список профессий',
      },
      {
        method: 'GET',
        path: '/profession/{profession}',
        access: 'public',
        what: 'Дорожные карты по профессии',
      },
      {
        method: 'GET',
        path: '/{roadmap_slug}',
        access: 'public',
        what: 'Дорожная карта по slug',
      },
      {
        method: 'GET',
        path: '/{roadmap_slug}/detail',
        access: 'public',
        what: 'Детали дорожной карты с вопросами по slug',
      },
      {
        method: 'POST',
        path: '/',
        access: 'admin',
        what: 'Создать дорожную карту',
      },
      {
        method: 'PUT',
        path: '/{roadmap_id}',
        access: 'admin',
        what: 'Обновить дорожную карту',
      },
      {
        method: 'DELETE',
        path: '/{roadmap_id}',
        access: 'admin',
        what: 'Удалить дорожную карту',
      },
      {
        method: 'POST',
        path: '/{roadmap_id}/items',
        access: 'admin',
        what: 'Добавить элемент в дорожную карту',
      },
      {
        method: 'PUT',
        path: '/items/{item_id}',
        access: 'admin',
        what: 'Обновить элемент дорожной карты',
      },
      {
        method: 'DELETE',
        path: '/items/{item_id}',
        access: 'admin',
        what: 'Удалить элемент дорожной карты',
      },
    ],
  },
  {
    prefix: '/api/v1/auth',
    file: 'app/routers/auth.py',
    endpoints: [
      {
        method: 'POST',
        path: '/register',
        access: 'public',
        what: 'Регистрация нового пользователя (лимит 5/мин)',
      },
      {
        method: 'POST',
        path: '/login',
        access: 'public',
        what: 'Вход, выдаёт access/refresh токены (лимит 10/мин)',
      },
      {
        method: 'POST',
        path: '/refresh',
        access: 'public',
        what: 'Новый access-токен по refresh-токену (лимит 20/мин)',
      },
      {
        method: 'POST',
        path: '/logout',
        access: 'user',
        what: 'Выход: удаляет cookie access_token и refresh_token',
      },
      {
        method: 'GET',
        path: '/me',
        access: 'user',
        what: 'Данные текущего пользователя',
      },
      {
        method: 'PUT',
        path: '/me',
        access: 'user',
        what: 'Обновить свой профиль',
      },
      {
        method: 'POST',
        path: '/forgot-password',
        access: 'public',
        what: 'Запрос ссылки сброса пароля, ответ всегда одинаковый (3/мин)',
      },
      {
        method: 'POST',
        path: '/reset-password',
        access: 'public',
        what: 'Сброс пароля по токену из письма (лимит 10/мин)',
      },
    ],
  },
  {
    prefix: '/api/v1/users',
    file: 'app/routers/users.py',
    endpoints: [
      {
        method: 'GET',
        path: '/',
        access: 'admin',
        what: 'Список всех пользователей',
      },
      {
        method: 'GET',
        path: '/{user_id}',
        access: 'admin',
        what: 'Пользователь по ID',
      },
      {
        method: 'PUT',
        path: '/{user_id}',
        access: 'admin',
        what: 'Обновить пользователя',
      },
      {
        method: 'PATCH',
        path: '/{user_id}',
        access: 'admin',
        what: 'Частичное обновление пользователя',
      },
      {
        method: 'DELETE',
        path: '/{user_id}',
        access: 'admin',
        what: 'Удалить пользователя',
      },
      {
        method: 'POST',
        path: '/feedback',
        access: 'user',
        what: 'Отзыв: сохраняется в БД, письмо в фоне, ответ 202 (лимит 2/мин)',
      },
    ],
  },
];

export const API_HEALTH: string[] = [
  'GET /health/live — процесс жив, БД не проверяет, всегда {status: ok}',
  'GET /health/ready — SELECT 1 через engine; при ошибке 503 {status: unavailable}, текст ошибки только в лог',
];

export const API_RATE_LIMITS: string[] = [
  'slowapi Limiter, ключ — IP клиента (get_remote_address), отдельный экземпляр в auth.py и users.py, в памяти',
  'POST /api/v1/auth/register — 5/minute',
  'POST /api/v1/auth/login — 10/minute',
  'POST /api/v1/auth/refresh — 20/minute',
  'POST /api/v1/auth/forgot-password — 3/minute',
  'POST /api/v1/auth/reset-password — 10/minute',
  'POST /api/v1/users/feedback — 2/minute',
  'Превышение: RateLimitExceeded → 429 с кодом rate_limited (app/core/errors.py)',
  'Кастом: блокировка аккаунта после settings.auth.max_failed_attempts неверных паролей (locked_until)',
  'Аудит: мутации под require_access(ADMIN) пишутся в admin_audit_log',
];

export const CADDY: {
  routes: { match: string; action: string }[];
  headers: string[];
  other: string[];
} = {
  routes: [
    {
      match: 'www.interviewbox.ru',
      action: 'permanent-редирект на https://interviewbox.ru{uri}',
    },
    {
      match: '@backend: /api/* /health/live /health/ready',
      action: 'тело запроса до 1MB, reverse_proxy на api:8888',
    },
    {
      match: '/assets/*',
      action: 'file_server из /srv, br/gzip-предсжатые, Cache-Control immutable на год',
    },
    {
      match: '/assets/* (файла нет)',
      action: 'настоящий 404 без try_files и без кэш-заголовка',
    },
    {
      match: 'всё остальное (SPA)',
      action: 'try_files {path} /index.html, Cache-Control: no-cache, br/gzip',
    },
    {
      match: '/docs, /redoc, /openapi.json',
      action: 'не проксируются (в проде отключены)',
    },
  ],
  headers: [
    'Strict-Transport-Security: max-age=31536000',
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: strict-origin-when-cross-origin',
    'Permissions-Policy: camera, geolocation, payment запрещены; microphone только для своего сайта (голосовой ввод ответа)',
    "Content-Security-Policy-Report-Only: default-src 'self', script-src с sha256",
    "CSP: frame-ancestors 'self' (iframe симулятора /sd-lab), object-src 'none', form-action 'self'",
    '-Server: заголовок Server удаляется',
  ],
  other: [
    'encode zstd gzip для всего сайта',
    'request_body max_size 1MB только для бэкенда',
    'HTTPS-сертификаты автоматически, хранятся в томе caddy_data',
    'CSP пока Report-Only; sha256 — инлайн-скрипт темы из index.html',
  ],
};

export const COMPOSE_SERVICES: Record<
  string,
  {
    image?: string;
    command?: string;
    ports?: string[];
    volumes?: string[];
    healthcheck?: string;
    dependsOn?: string[];
    envVars?: string[];
    limits?: string;
    facts?: string[];
  }
> = {
  db: {
    image: 'postgres:15-alpine3.21',
    command:
      'postgres -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track=all -c log_min_duration_statement=200',
    volumes: ['postgres_data:/var/lib/postgresql/data'],
    healthcheck: 'pg_isready -U $DB_USER -d $DB_NAME каждые 10s, timeout 5s, 5 попыток',
    envVars: [
      'POSTGRES_USER',
      'POSTGRES_PASSWORD',
      'POSTGRES_DB',
      'DB_USER',
      'DB_PASSWORD',
      'DB_NAME',
    ],
    limits: 'не заданы',
    facts: [
      'restart: unless-stopped, только сеть internal, наружу порт не открыт',
      'pg_stat_statements включён, медленные запросы >200 мс пишутся в лог',
      'POSTGRES_* берутся из DB_USER / DB_PASSWORD / DB_NAME в .env',
    ],
  },
  migrations: {
    image: 'build: . (Dockerfile, стадия runtime), тег interviewbox-api',
    command: 'sh -c "python -m app.db.init_db && python -m app.scripts.import_content --apply"',
    healthcheck: 'HEALTHCHECK из Dockerfile (/health/live), для разового job не важен',
    dependsOn: ['db (service_healthy)'],
    envVars: ['env_file .env', 'DB_HOST', 'DB_PORT'],
    limits: 'не заданы',
    facts: [
      'restart: "no" — разовый job, api ждёт его успешного завершения',
      'init_db: пустая база → create_all + alembic stamp head, иначе alembic upgrade head',
      'затем идемпотентный импорт контента из content/; --delete-legacy не используется',
      'собирает образ interviewbox-api, который потом использует api',
    ],
  },
  api: {
    image:
      'interviewbox-api (собран сервисом migrations, python:3.12-slim-bookworm, user app uid 10001)',
    command:
      "uvicorn app.core.main:app --host 0.0.0.0 --port 8888 --ws none --no-access-log --workers 2 --proxy-headers --forwarded-allow-ips='*'",
    ports: ['8888 (только внутри сети internal)'],
    healthcheck:
      'Dockerfile HEALTHCHECK: GET 127.0.0.1:8888/health/live, 30s/5s, start 20s, 3 попытки',
    dependsOn: ['migrations (service_completed_successfully)'],
    envVars: [
      'env_file .env',
      'DB_HOST',
      'DB_PORT',
      'PYTHONUNBUFFERED',
      'DB_USER',
      'DB_PASSWORD',
      'DB_NAME',
      'DB_POOL_SIZE',
      'DB_MAX_OVERFLOW',
      'APP_NAME',
      'APP_VERSION',
      'DEBUG',
      'ENVIRONMENT',
      'LOG_LEVEL',
      'API_PREFIX',
      'CORS_ORIGINS',
      'CORS_ALLOW_CREDENTIALS',
      'CORS_ALLOW_METHODS',
      'CORS_ALLOW_HEADERS',
      'SECRET_KEY',
      'REFRESH_SECRET_KEY',
      'ALGORITHM',
      'ACCESS_TOKEN_EXPIRE_MINUTES',
      'REFRESH_TOKEN_EXPIRE_DAYS',
      'MAX_FAILED_ATTEMPTS',
      'LOCK_DURATION_MINUTES',
      'SMTP_SERVER',
      'SMTP_PORT',
      'SMTP_SECURITY',
      'SMTP_USER',
      'SMTP_PASSWORD',
      'SENDER_EMAIL',
      'SENDER_NAME',
      'FEEDBACK_RECIPIENT',
      'FRONTEND_BASE_URL',
      'PASSWORD_RESET_EXPIRE_MINUTES',
      'SERVER_TIMING',
    ],
    limits: 'не заданы',
    facts: [
      'restart: unless-stopped, 2 воркера uvicorn, WebSocket выключен',
      '/health/live не ходит в БД; /health/ready делает SELECT 1, при сбое 503',
      'имена переменных — из .env.production.example (env_file .env)',
    ],
  },
  web: {
    image: 'build: Dockerfile.frontend.prod (node:22.22-alpine → caddy:2.11-alpine)',
    command: 'по умолчанию образа caddy (Caddyfile в /etc/caddy/Caddyfile)',
    ports: ['80:80', '443:443'],
    volumes: ['caddy_data:/data', 'caddy_config:/config'],
    healthcheck: 'не задан',
    dependsOn: ['api'],
    envVars: ['VITE_API_URL (build arg, по умолчанию /api/v1)'],
    limits: 'не заданы',
    facts: [
      'единственный сервис с портами наружу; TLS-сертификаты Caddy в томе caddy_data',
      'сборка фронта yarn build, dist копируется в /srv',
      'restart: unless-stopped, сеть internal',
    ],
  },
};

export const DEPLOY_STEPS: string[] = [
  'Перезапуск себя из копии в /tmp (git reset перепишет файл)',
  'Загрузка /etc/interviewbox/deploy.env, если есть',
  'Проверка sha: 40 hex-символов из аргумента или SSH_ORIGINAL_COMMAND',
  'flock: один деплой одновременно',
  'Preflight .env: SECRET_KEY/REFRESH_SECRET_KEY ≥32 символов и различны',
  'git fetch; sha должен быть в origin/main; тот же коммит → выход',
  'pg_dump -Fc в контейнере db, проверка pg_restore --list',
  'Копирование дампа в ~/backups/predeploy, >1 КБ, хранится 5 штук',
  'git reset --hard на новый sha',
  'Сборка образов migrations, web по очереди, 2 попытки, лог build-*.log',
  'Ошибка сборки → код на прошлый коммит, ничего не переключается',
  'compose run --rm migrations (старая версия ещё работает)',
  'Ошибка миграций → откат кода, база не меняется (транзакция)',
  'compose up -d --remove-orphans — переключение',
  'Проверка api /health/ready внутри сети: до 30 раз по 2 с',
  'Проверка публичного FRONTEND_BASE_URL/health/ready через Caddy curl',
  'docker image prune -f и лог OK с sha и путём бэкапа',
];

export const BACKUP_FACTS: string[] = [
  'Перед каждым деплоем: pg_dump -Fc в ~/backups/predeploy, хранятся последние 5',
  'Деплой-дамп проверяется pg_restore --list и размером >1 КБ',
  'База никогда не восстанавливается автоматически',
  'Ночной бэкап на проде: /home/deploy/bin/interviewbox-backup.sh вне репо',
  'Cron пользователя deploy в 03:30, дампы в ~/backups/nightly, 14 дней',
  'Ночной бэкап локальный: пропадёт сервер — пропадут и бэкапы',
  'deploy/backup.sh: dump → проверка → шифрование age → rclone offsite → ротация',
  'backup.sh требует AGE_RECIPIENT; хранит KEEP_DAYS=7, пинг healthchecks',
  'backup.timer (03:15, ±300 с) + backup.service есть в репо',
  'Откат: dropdb/createdb + pg_restore дампа и git reset на прошлый sha',
];

export const CI_JOBS: { job: string; steps: string[] }[] = [
  {
    job: 'backend',
    steps: [
      'Postgres 15 как service',
      'poetry check --lock, poetry install',
      'ruff check и ruff format --check',
      'mypy (не блокирует)',
      'pytest с покрытием ≥40%',
      'pip-audit',
    ],
  },
  {
    job: 'content',
    steps: [
      'import_content --check --run-python --dump-sql',
      'scripts/check_sql_snippets.sh против .expect',
      'alembic upgrade head + alembic check',
      'import --apply --dry-run, затем реальный, затем повтор с 0 изменений',
    ],
  },
  {
    job: 'frontend',
    steps: [
      'yarn install --frozen-lockfile',
      'eslint --max-warnings 0, tsc -b',
      'yarn test:cov, knip, yarn build',
      'yarn audit: падает только на high/critical',
      'size-limit и Lighthouse (не блокируют)',
    ],
  },
  {
    job: 'api-types',
    steps: [
      'poetry install --only main',
      'yarn gen:api',
      'git diff --exit-code openapi.json и api.generated.ts',
    ],
  },
  {
    job: 'docker',
    steps: [
      'hadolint Dockerfile',
      'сборка образа interviewbox-api, trivy CRITICAL',
      'сборка образа web (Dockerfile.frontend.prod), trivy CRITICAL',
    ],
  },
  {
    job: 'secrets',
    steps: ['checkout с полной историей', 'gitleaks'],
  },
  {
    job: 'deploy (deploy.yml)',
    steps: [
      'Запуск после зелёного CI на push в main или вручную',
      'Окружение production, один деплой за раз',
      'Resolve commit: полный 40-символьный sha',
      'SSH с ключом из секретов, передаётся только sha',
      'Удаление ключа (always)',
    ],
  },
];

export const EDGE_FACTS: Record<string, EdgeFacts> = {
  'github>deploysh': {
    protocol: 'SSH (workflow_run после CI)',
    details: [
      'Deploy стартует после успешного CI на push в main или вручную',
      'ssh -i deploy_key, BatchMode, StrictHostKeyChecking=yes',
      'Ключ на сервере — forced command deploy.sh, передаётся только sha',
      'Секреты DEPLOY_HOST/USER/PORT/SSH_KEY/KNOWN_HOSTS',
    ],
  },
  'deploysh>migrations': {
    protocol: 'docker compose run --rm',
    details: [
      'Запускается после сборки образов, старая версия ещё обслуживает',
      'Ошибка → git reset на прошлый коммит, переключения нет',
      'Успех → compose up -d переключает api и web',
    ],
  },
  'browser>caddy': {
    protocol: 'HTTPS (443), HTTP 80',
    details: [
      'Автоматические TLS-сертификаты Caddy, HSTS на год',
      'www.interviewbox.ru редиректит на interviewbox.ru',
      'Сжатие zstd/gzip, CSP в режиме Report-Only',
    ],
  },
  'caddy>static': {
    protocol: 'file_server /srv',
    details: [
      '/assets/* — immutable на год, br/gzip-предсжатые файлы',
      'Остальные пути → try_files на /index.html, no-cache',
      'Отсутствующий ассет — настоящий 404',
    ],
  },
  'caddy>api': {
    protocol: 'HTTP reverse_proxy api:8888',
    details: [
      'Только /api/*, /health/live, /health/ready',
      'Тело запроса не больше 1MB',
      "uvicorn --proxy-headers, forwarded-allow-ips='*'",
      '/docs, /redoc, /openapi.json не проксируются',
    ],
  },
  'api>db': {
    protocol: 'PostgreSQL (asyncpg) db:5432',
    details: [
      'SQLAlchemy async, пул DB_POOL_SIZE + max_overflow, pre_ping',
      'statement_timeout 5 с, idle_in_transaction 15 с по умолчанию',
      'command_timeout asyncpg 10 с',
      '/health/ready делает SELECT 1',
    ],
  },
  'api>smtp': {
    protocol: 'SMTP (aiosmtplib)',
    details: [
      'Письма сброса пароля и обратной связи',
      'SMTP_SECURITY: starttls (587) или tls (465); none запрещён в проде',
      'Таймаут 30 с, ssl.create_default_context()',
    ],
  },
  'content>migrations': {
    protocol: 'файлы content/ в образе',
    details: [
      'content/ копируется в образ interviewbox-api',
      'import_content --apply: идемпотентно, по content_hash',
      'Повторный импорт даёт 0 изменений',
      "Ручные записи source='admin' с тем же slug «усыновляются»",
    ],
  },
  'migrations>db': {
    protocol: 'PostgreSQL (asyncpg) + Alembic',
    details: [
      'Ждёт healthcheck db (service_healthy)',
      'Пустая база: create_all + stamp head; иначе alembic upgrade head',
      'Импорт контента одной транзакцией с pg_advisory_xact_lock',
      'Каждый запуск пишется в content_imports (git sha, статистика)',
    ],
  },
  'backup>db': {
    protocol: 'docker compose exec pg_dump -Fc',
    details: [
      'Дамп внутри контейнера, проверка pg_restore --list',
      'Копия наружу через compose cp',
      'Предеплойный в ~/backups/predeploy (5), ночной в ~/backups/nightly (14 дн)',
      'backup.sh дополнительно шифрует age и копирует rclone',
    ],
  },
};

export const FE_ROUTES: { path: string; page: string; access: string; lazy?: boolean }[] = [
  {
    path: '/login',
    page: 'LoginPage',
    access: 'guest-only',
    lazy: true,
  },
  {
    path: '/register',
    page: 'RegisterPage',
    access: 'guest-only',
    lazy: true,
  },
  {
    path: '/forgot-password',
    page: 'ForgotPasswordPage',
    access: 'guest-only',
    lazy: true,
  },
  {
    path: '/reset-password',
    page: 'ResetPasswordPage',
    access: 'public',
    lazy: true,
  },
  {
    path: '/ (index)',
    page: 'HomePage',
    access: 'public',
    lazy: true,
  },
  {
    path: '/companies',
    page: 'CompaniesPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/companies/:companyId/questions',
    page: 'CompanyQuestionsPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/companies/:companyId/interview/:questionIndex',
    page: 'InterviewModePage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/questions',
    page: 'QuestionsPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/questions/:questionId',
    page: 'QuestionDetailPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/profile',
    page: 'UserProfilePage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/favorites',
    page: 'FavoritesPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/roadmap',
    page: 'RoadmapsPage',
    access: 'user',
    lazy: true,
  },
  {
    path: '/admin',
    page: 'Navigate -> /admin/questions (редирект)',
    access: 'admin',
    lazy: false,
  },
  {
    path: '/admin/:section',
    page: 'AdminPage',
    access: 'admin',
    lazy: true,
  },
  {
    path: '*',
    page: 'NotFoundPage',
    access: 'public',
    lazy: false,
  },
];

export const FE_SERVICES: { file: string; what: string }[] = [
  {
    file: 'frontend/src/services/api.ts',
    what: 'axios-клиент: VITE_API_URL, withCredentials, timeout 15с, refresh по 401 с очередью',
  },
  {
    file: 'frontend/src/services/authService.ts',
    what: 'auth: register/login/logout, me (GET/PUT), refresh, forgot/reset password',
  },
  {
    file: 'frontend/src/services/answerService.ts',
    what: 'CRUD ответов на вопрос + нормализация старого формата content-блоков',
  },
  {
    file: 'frontend/src/services/categoryService.ts',
    what: 'CRUD категорий /questions/categories/ с пагинацией и include_inactive',
  },
  {
    file: 'frontend/src/services/companyService.ts',
    what: 'CRUD компаний, поиск для автокомплита, компании с вопросами, вопросы компании',
  },
  {
    file: 'frontend/src/services/favoriteService.ts',
    what: 'избранное: добавить/убрать, проверка, список с поиском и фильтром категории',
  },
  {
    file: 'frontend/src/services/feedbackService.ts',
    what: 'отправка обратной связи multipart на /users/feedback',
  },
  {
    file: 'frontend/src/services/homeService.ts',
    what: 'GET /home/: статистика, категории и компании для главной',
  },
  {
    file: 'frontend/src/services/questionCompletionService.ts',
    what: 'отметка вопроса пройденным, проверка, статистика общая и по категориям',
  },
  {
    file: 'frontend/src/services/questionService.ts',
    what: 'CRUD вопросов, список с фильтрами (сложность, категория, completed и др.)',
  },
  {
    file: 'frontend/src/services/roadmapService.ts',
    what: 'роадмапы: списки, профессии, по slug, CRUD роадмапов и их пунктов',
  },
  {
    file: 'frontend/src/services/userService.ts',
    what: 'админ: список пользователей с поиском, get/update/delete, toggle active',
  },
  {
    file: 'frontend/src/services/api.test.ts',
    what: 'тесты (msw) refresh-логики: один refresh на 401 и очередь параллельных',
  },
  {
    file: 'frontend/src/services/services.test.ts',
    what: 'тесты (msw): методы/пути/параметры/тела запросов всех сервисов',
  },
];

export const FE_STATE: string[] = [
  'Auth: AuthProvider в RootLayout; user = useQuery(keys.me, staleTime Infinity), 401 -> аноним',
  'Auth: токены только в httpOnly-куках; onSessionExpired -> resetUserData(me=null)',
  'Auth: login/register/logout через resetUserData: кэш чистится, кроме auth/me',
  'Guards: ProtectedRoute (requiredRole admin -> is_admin, иначе /), GuestRoute -> returnTo',
  'React Query: staleTime 30с, gcTime 10 мин, refetchOnWindowFocus false',
  'React Query retry: 4xx без повтора, сеть/5xx — 1 повтор; локально staleTime 1–10 мин',
  "Тема: ThemeContext, mode в localStorage 'theme-mode' (по умолч. dark), data-theme на html",
  'Тема: MUI lightTheme/darkTheme из theme/muiTheme.ts (buildTheme + tokens.ts), CssBaseline',
  'Ошибки: корневой ErrorBoundary (react-error-boundary) с ErrorFallback в main.tsx',
  'Ошибки: RouteError как errorElement (fullPage у корня), распознаёт ошибки чанков',
  'Чанки: vite:preloadError -> разовая перезагрузка (не чаще раз в 10с, sessionStorage)',
  'Code splitting: все страницы через route lazy, кроме NotFoundPage и редиректа /admin',
  'Code splitting: lazy HighlightedCode в CodeBlock, Admin/Architecture в AdminPage',
  'Загрузка: HydrateFallback=PageSpinner, LinearProgress при навигации в RootLayout',
  'AppLayout: Header + main (flex, minWidth 0) + Footer, без maxWidth на уровне layout',
];

export const FE_BUILD: string[] = [
  'vite: plugin-react + compression2 (brotli и gzip, >1KB, оригиналы не удаляются) для Caddy',
  "vite: manualChunks — 'react' (react/dom/router/scheduler) и 'mui' (@mui/@emotion/@popperjs)",
  'vite: manifest только при MANIFEST=1; dev-сервер 0.0.0.0:5173, allowedHosts interviewbox.ru',
  'build: tsc -b && vite build; size: size-limit (@size-limit/file)',
  'size-limit: initial JS (index+react+mui) gzip <= 275 kB',
  'size-limit: AdminPage-*.js gzip <= 25 kB',
  'size-limit: HighlightedCode-*.js gzip <= 30 kB; CSS gzip <= 30 kB',
  'lighthouserc.json (корень репо): staticDistDir ./dist, 1 прогон, preset desktop',
  'lighthouse assert (warn): perf>=0.8, a11y>=0.9, seo>=0.9, total-byte-weight<=1.5MB',
  'lighthouse upload: temporary-public-storage',
];
