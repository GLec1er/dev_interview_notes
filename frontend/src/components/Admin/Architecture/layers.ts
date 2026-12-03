/* Слои бэкенда и путь запроса. */
import type { FlowStep, Layer, Section } from './types';
import { API_MIDDLEWARES, API_RATE_LIMITS, API_ROUTERS, DB_TABLES } from './facts';

const BASE_LAYERS: Layer[] = [
  {
    id: 'mw',
    title: 'Middleware',
    kind: 'edge',
    modules: [
      'RequestIdMiddleware',
      'ServerTimingMiddleware*',
      'CookieAuthMiddleware',
      'CORSMiddleware',
    ],
    summary:
      'Обёртка над каждым запросом. RequestId метит запрос для логов, CookieAuth берёт access_token из куки и подставляет Authorization: Bearer, если заголовка нет.',
    points: [
      '* ServerTiming включается настройкой server_timing',
      'Ошибки приводятся к единому формату в core/errors.py',
    ],
    files: ['app/core/middleware.py', 'app/core/errors.py', 'app/core/main.py'],
  },
  {
    id: 'routers',
    title: 'Routers',
    kind: 'backend',
    modules: [
      'auth',
      'users',
      'questions',
      'answers',
      'category',
      'companies',
      'roadmap',
      'progress',
      'question_completion',
      'question_favorite',
      'home',
    ],
    summary:
      'HTTP-слой: маршруты, валидация входа через Pydantic-схемы, зависимости (текущий пользователь, проверка роли). Логики минимум — вызывают сервисы.',
    points: [
      'Depends(CurrentActiveUser) — декодирует JWT и грузит пользователя',
      'Authorizer — проверка ролей и прав',
      'Ответы описаны response_model, из них генерируются TS-типы фронтенда',
    ],
    files: ['app/routers/', 'app/schemas/', 'app/core/authorizer.py'],
  },
  {
    id: 'services',
    title: 'Services',
    kind: 'backend',
    modules: [
      'auth',
      'user',
      'user_admin',
      'question',
      'answer',
      'category',
      'company',
      'roadmap',
      'home',
      'question_completion',
      'question_favorite',
      'content_guard',
      'email',
      'feedback',
      'smtp',
      'deps',
    ],
    summary:
      'Бизнес-логика: регистрация и логин, выдача токенов, админские операции с журналом, правила прогресса и избранного, защита контента из content/ от ручной правки, отправка писем.',
    files: ['app/services/'],
  },
  {
    id: 'repos',
    title: 'Repositories',
    kind: 'data',
    modules: [
      'base',
      'user',
      'password_reset',
      'question',
      'question_progress',
      'answer',
      'category',
      'company',
      'roadmap',
      'question_completion',
      'question_favorite',
    ],
    summary:
      'Доступ к данным: запросы SQLAlchemy поверх AsyncSession. BaseRepository даёт общий CRUD.',
    files: ['app/repositories/'],
  },
  {
    id: 'models',
    title: 'Models · SQLAlchemy',
    kind: 'data',
    modules: ['auth.py', 'question.py', 'question_utils.py', 'base.py'],
    summary: 'ORM-модели таблиц. Миграции — Alembic, применяются job migrations при деплое.',
    files: ['app/db/models/', 'app/db/database.py', 'alembic/'],
  },
];

export const CROSS_CUTTING: Layer[] = [
  {
    id: 'auth',
    title: 'core/auth',
    kind: 'ops',
    modules: ['JWT (PyJWT)', 'bcrypt (pwdlib)', 'httpOnly cookies'],
    summary:
      'Хеширование паролей (bcrypt в threadpool, чтобы не блокировать event loop), выпуск access/refresh JWT, установка кук httponly + samesite=lax.',
    files: ['app/core/auth.py', 'app/services/auth.py', 'app/core/configs/auth.py'],
  },
  {
    id: 'configs',
    title: 'core/configs',
    kind: 'ops',
    modules: ['app', 'auth', 'database', 'email'],
    summary:
      'Настройки из окружения (.env) через pydantic-settings. В production приложение не стартует со слабыми или дефолтными секретами.',
    files: ['app/core/configs/'],
  },
  {
    id: 'schemas',
    title: 'schemas',
    kind: 'ops',
    modules: ['Pydantic v2', 'OpenAPI → TS'],
    summary:
      'Контракты запросов и ответов API. CI проверяет, что сгенерированные TS-типы фронтенда совпадают со схемой.',
    files: ['app/schemas/', 'frontend/src/types/'],
  },
];

/* ------------------------------------------------------------------ */

const LAYER_SECTIONS: Record<string, Section[]> = {
  mw: [
    {
      kind: 'table',
      title: 'Порядок прохождения (снаружи → внутрь)',
      head: ['Middleware', 'Что делает'],
      rows: API_MIDDLEWARES.map((m) => [m.name, m.what]),
      mono: [0],
      open: true,
    },
  ],
  routers: [
    ...API_ROUTERS.map((r): Section => ({
      kind: 'endpoints',
      title: r.file.replace('app/routers/', '').replace('app/core/', 'core/'),
      caption: r.prefix,
      endpoints: r.endpoints,
    })),
    { kind: 'list', title: 'Rate limits и защита', items: API_RATE_LIMITS },
  ],
  models: [
    {
      kind: 'table',
      title: `Таблицы (${Object.keys(DB_TABLES).length})`,
      head: ['Таблица', 'Полей'],
      rows: Object.entries(DB_TABLES).map(([name, t]) => [name, String(t.columns.length)]),
      mono: [0],
      open: true,
    },
  ],
};

export const LAYERS: Layer[] = BASE_LAYERS.map((l) => ({
  ...l,
  sections: LAYER_SECTIONS[l.id] ?? l.sections,
}));

export const REQUEST_FLOW: FlowStep[] = [
  {
    title: 'Компонент',
    node: 'browser',
    text: 'Страница вызывает questionService → ApiClient (axios, withCredentials: true). Кука access_token уходит сама.',
  },
  {
    title: 'Caddy',
    node: 'caddy',
    via: 'browser>caddy',
    text: 'TLS, заголовки безопасности, лимит тела 1 МБ, проксирование /api/* на api:8888.',
  },
  {
    title: 'Middleware',
    node: 'api',
    via: 'caddy>api',
    text: 'Запросу присваивается request id, кука access_token превращается в Authorization: Bearer.',
  },
  {
    title: 'Router',
    node: 'api',
    text: 'Валидация входа (Pydantic), CurrentActiveUser декодирует JWT, Authorizer проверяет роль.',
  },
  { title: 'Service', node: 'api', text: 'Бизнес-логика, сборка ответа.' },
  {
    title: 'Repository',
    node: 'db',
    via: 'api>db',
    text: 'Запрос через AsyncSession → PostgreSQL (statement_timeout 5 с).',
  },
  {
    title: 'Ответ',
    node: 'browser',
    via: 'browser>caddy',
    text: 'response_model сериализует в JSON → Caddy сжимает → React Query кэширует.',
  },
  {
    title: '401?',
    node: 'browser',
    text: 'Интерсептор axios вызывает /auth/refresh, остальные запросы ждут в очереди и повторяются.',
  },
];
