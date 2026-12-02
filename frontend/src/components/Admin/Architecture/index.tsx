import React, { useMemo, useState } from 'react';
import { Box, Chip, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { fonts, radius, useTokens, type Palette } from '../../../theme/tokens';

/**
 * Схема системы для разбора архитектуры. Данные описаны статически здесь же:
 * при изменении инфраструктуры/слоёв/таблиц обновляй соответствующий массив.
 */

type Kind = 'client' | 'edge' | 'backend' | 'data' | 'ops' | 'external';

interface Details {
  title: string;
  kind: Kind;
  summary: string;
  points?: string[];
  files?: string[];
  notes?: string[];
}

interface DiagramNode extends Details {
  id: string;
  subtitle: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
}

interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  /** Сторона выхода/входа стрелки. По умолчанию выбирается автоматически. */
  fromSide?: Side;
  toSide?: Side;
  /** Промежуточные точки ломаной, если автоматический маршрут пересекает другие блоки. */
  via?: { x: number; y: number }[];
}

type Side = 'top' | 'bottom' | 'left' | 'right';

const KIND_LABEL: Record<Kind, string> = {
  client: 'Клиент',
  edge: 'Edge / прокси',
  backend: 'Бэкенд',
  data: 'Данные',
  ops: 'Эксплуатация',
  external: 'Внешний сервис',
};

const kindColors = (c: Palette, kind: Kind): { fg: string; bg: string } => {
  switch (kind) {
    case 'client':
      return { fg: c.info, bg: c.infoSoft };
    case 'edge':
      return { fg: c.accent, bg: c.accentSoft };
    case 'backend':
      return { fg: c.success, bg: c.successSoft };
    case 'data':
      return { fg: c.warning, bg: c.warningSoft };
    case 'external':
      return { fg: c.danger, bg: c.dangerSoft };
    default:
      return { fg: c.textMuted, bg: c.surface2 };
  }
};

/* ------------------------------------------------------------------ */
/* Инфраструктура                                                       */
/* ------------------------------------------------------------------ */

const INFRA_NODES: DiagramNode[] = [
  {
    id: 'github',
    title: 'GitHub Actions',
    subtitle: 'CI → Deploy',
    kind: 'external',
    x: 30,
    y: 20,
    summary:
      'PR вливается в main → CI (тесты, линт, сборка, аудит) → при зелёном CI workflow Deploy заходит на сервер по SSH и передаёт sha коммита.',
    points: [
      'backend: ruff, mypy, pytest (покрытие ≥ 40%), pip-audit',
      'content: проверка YAML, запуск Python-сниппетов, SQL-сниппеты, прогон миграций и импорта',
      'frontend: eslint, tsc, тесты, knip, build, size-limit, Lighthouse',
      'api-types: сгенерированные TS-типы совпадают с OpenAPI',
      'Сборка образов, trivy, gitleaks',
      'Deploy можно запустить вручную: Actions → Deploy → Run workflow',
    ],
    files: ['.github/workflows/ci.yml', '.github/workflows/deploy.yml', 'docs/deploy.md'],
  },
  {
    id: 'deploysh',
    title: 'deploy.sh',
    subtitle: 'на сервере, user deploy',
    kind: 'ops',
    x: 30,
    y: 150,
    summary:
      'SSH-ключ CI умеет запускать только этот скрипт (forced command). Скрипт выкатывает коммит из main с бэкапом и откатом кода.',
    points: [
      'Проверяет .env: JWT-ключи от 32 символов и разные',
      'Проверяет, что коммит есть в origin/main',
      'Делает бэкап БД в ~/backups/predeploy/ (последние 5)',
      'Переключает код, собирает образы — старая версия работает',
      'Запускает migrations; при ошибке возвращает код назад',
      'up -d и проверка /health/ready изнутри и снаружи через Caddy',
    ],
    files: ['deploy/deploy.sh', 'docs/deploy.md'],
    notes: ['Базу автоматически не откатывает никогда: при сбое после переключения скрипт пишет, какой бэкап восстановить.'],
  },
  {
    id: 'browser',
    title: 'Браузер · React SPA',
    subtitle: 'Vite · MUI · React Query',
    kind: 'client',
    x: 470,
    y: 20,
    summary:
      'Одностраничное приложение. Роутинг на клиенте (react-router), данные через axios-клиент и React Query. Сборка — статические файлы в dist/.',
    points: [
      'Страницы в pages/, переиспользуемые блоки в components/ui',
      'services/*.ts — тонкие обёртки над эндпоинтами API, типы генерируются из OpenAPI',
      'ApiClient (axios, withCredentials): куки уходят сами; на 401 вызывает /auth/refresh, бэкенд ставит новую куку, запросы из очереди повторяются',
      'ProtectedRoute закрывает страницы для гостей, /admin — только для роли admin',
      'В проде VITE_API_URL=/api/v1 — запросы идут на тот же домен',
    ],
    files: [
      'frontend/src/AppContent.tsx',
      'frontend/src/services/api.ts',
      'frontend/src/context/AuthContext.tsx',
      'frontend/src/components/ProtectedRoute.tsx',
    ],
    notes: [
      'Токены хранятся только в httpOnly-куках: фронтенд их не читает и не пишет. Не добавляй сохранение токена в JS (localStorage, js-cookie): это открывает кражу токена через XSS.',
    ],
  },
  {
    id: 'caddy',
    title: 'Caddy (web)',
    subtitle: ':443 · TLS · proxy',
    kind: 'edge',
    x: 470,
    y: 150,
    summary:
      'Единственная точка входа снаружи. Автоматический HTTPS, отдача SPA и проксирование API во внутреннюю docker-сеть.',
    points: [
      'www.interviewbox.ru → 301 на interviewbox.ru',
      '/api/*, /health/live, /health/ready → api:8888 (лимит тела 1 МБ)',
      '/assets/* — кэш на год (immutable), готовые br/gzip',
      'Остальное → /srv, try_files → index.html (SPA fallback), no-cache',
      'HSTS, nosniff, Referrer-Policy, Permissions-Policy; CSP пока Report-Only',
      '/docs, /redoc, /openapi.json наружу не проксируются',
    ],
    files: ['deploy/Caddyfile', 'Dockerfile.frontend.prod'],
  },
  {
    id: 'static',
    title: 'Статика SPA',
    subtitle: '/srv ← frontend/dist',
    kind: 'edge',
    x: 740,
    y: 150,
    summary:
      'Собранный фронтенд. Многостадийная сборка: node делает yarn build, результат копируется в образ caddy.',
    files: ['Dockerfile.frontend.prod', 'frontend/vite.config.ts'],
  },
  {
    id: 'api',
    title: 'FastAPI (api)',
    subtitle: 'uvicorn ×2 · :8888',
    kind: 'backend',
    x: 470,
    y: 320,
    summary:
      'Асинхронный бэкенд, собирается фабрикой create_app(). Слои: middleware → routers → services → repositories → модели. Подробнее — во вкладке «Слои бэкенда».',
    points: [
      'Префикс API: /api/v1',
      'При старте проверяет bcrypt и секреты production (fail fast)',
      '/health/live — процесс жив; /health/ready — SELECT 1 в БД, иначе 503',
      'В production документация OpenAPI выключена',
      'Каждому запросу присваивается request id (в логах и заголовке ответа)',
    ],
    files: ['app/core/main.py', 'app/core/middleware.py', 'Dockerfile', 'docker-compose.prod.yml'],
  },
  {
    id: 'smtp',
    title: 'SMTP',
    subtitle: 'aiosmtplib · TLS',
    kind: 'external',
    x: 960,
    y: 320,
    summary: 'Исходящая почта: письма сброса пароля и обратная связь от пользователей администратору.',
    points: [
      'EmailService — письмо со ссылкой на /reset-password',
      'Feedback сначала пишется в таблицу feedback, потом уходит письмом: сбой SMTP его не теряет',
      'TLS обязателен (SMTP_SECURITY), сертификат проверяется',
    ],
    files: ['app/services/email.py', 'app/services/feedback.py', 'app/services/smtp.py', 'app/core/configs/email.py'],
  },
  {
    id: 'migrations',
    title: 'migrations',
    subtitle: 'job при каждом деплое',
    kind: 'ops',
    x: 250,
    y: 320,
    summary:
      'Одноразовый контейнер: python -m app.db.init_db (Alembic до head), затем import_content --apply. api стартует только после его успешного завершения.',
    files: ['app/db/init_db.py', 'alembic/', 'app/scripts/import_content.py'],
  },
  {
    id: 'content',
    title: 'content/ (YAML)',
    subtitle: 'вопросы, роадмапы',
    kind: 'ops',
    x: 30,
    y: 490,
    summary:
      'Контент (вопросы, ответы, категории, компании, роадмапы) живёт в репозитории как YAML. Его заливает в базу job migrations при каждом деплое.',
    points: [
      'Идемпотентная запись одной транзакцией, журнал в content_imports (git sha + статистика)',
      'CI проверяет YAML и прогоняет Python- и SQL-сниппеты из ответов',
      '--delete-legacy удаляет только вопросы без автора и после подтверждения',
    ],
    files: ['content/', 'app/content/loader.py', 'app/content/importer.py', 'docs/content.md'],
  },
  {
    id: 'db',
    title: 'PostgreSQL 15',
    subtitle: 'volume postgres_data',
    kind: 'data',
    x: 470,
    y: 490,
    summary: 'Основное хранилище. Доступ только из внутренней docker-сети.',
    points: [
      'healthcheck pg_isready — от него зависит запуск migrations',
      'pg_stat_statements включён, запросы дольше 200 мс пишутся в лог',
      'Доступ из Python: SQLAlchemy async + asyncpg',
      'Схема таблиц — во вкладке «Данные»',
    ],
    files: ['app/db/database.py', 'app/db/models/', 'alembic/'],
  },
  {
    id: 'backup',
    title: 'Ночной бэкап (cron)',
    subtitle: '03:30 · pg_dump -Fc',
    kind: 'ops',
    x: 960,
    y: 490,
    summary:
      'Скрипт вне репозитория (/home/deploy/bin/interviewbox-backup.sh), запускается cron пользователя deploy. Деплой его не трогает.',
    points: [
      'pg_dump -Fc, проверка через pg_restore --list',
      'Кладёт в ~/backups/nightly/, хранит 14 дней',
      'Перед каждым деплоем deploy.sh делает ещё один бэкап в ~/backups/predeploy/',
    ],
    files: ['docs/deploy.md'],
    notes: [
      'Бэкапы лежат на том же сервере: если сервер пропадёт, пропадут и они. Для внешней зашифрованной копии есть deploy/backup.sh (age + rclone).',
    ],
  },
];

const INFRA_EDGES: DiagramEdge[] = [
  { from: 'github', to: 'deploysh', label: 'SSH + sha' },
  { from: 'deploysh', to: 'migrations', label: 'build, up', dashed: true, fromSide: 'bottom', toSide: 'left' },
  { from: 'browser', to: 'caddy', label: 'HTTPS' },
  { from: 'caddy', to: 'static', label: 'GET /*' },
  { from: 'caddy', to: 'api', label: '/api/* → :8888' },
  { from: 'api', to: 'db', label: 'asyncpg' },
  { from: 'api', to: 'smtp', label: 'письма' },
  { from: 'content', to: 'migrations', label: 'import', dashed: true, fromSide: 'top', toSide: 'bottom' },
  { from: 'migrations', to: 'db', dashed: true, fromSide: 'right', toSide: 'left' },
  { from: 'backup', to: 'db', label: 'pg_dump', dashed: true },
];

/* ------------------------------------------------------------------ */
/* Данные                                                               */
/* ------------------------------------------------------------------ */

const DATA_NODES: DiagramNode[] = [
  {
    id: 'audit',
    title: 'admin_audit_log',
    subtitle: 'кто, что, когда',
    kind: 'ops',
    x: 30,
    y: 40,
    summary: 'Журнал действий в админке: автор, действие, сущность и diff (JSONB). При удалении автора остаётся запись (SET NULL).',
    files: ['app/db/models/auth.py', 'app/services/user_admin.py'],
  },
  {
    id: 'users',
    title: 'users',
    subtitle: 'email, пароль, роль',
    kind: 'data',
    x: 30,
    y: 230,
    summary:
      'Пользователи. Роль определяет доступ: admin видит админку и может править контент. token_version отзывает все сессии после смены пароля.',
    files: ['app/db/models/auth.py', 'app/repositories/user.py'],
  },
  {
    id: 'reset',
    title: 'password_reset_tokens',
    subtitle: 'одноразовые токены',
    kind: 'data',
    x: 30,
    y: 430,
    w: 200,
    summary: 'Токены сброса пароля. Удаляются вместе с пользователем (ON DELETE CASCADE).',
    files: ['app/db/models/auth.py', 'app/repositories/password_reset.py'],
  },
  {
    id: 'feedback',
    title: 'feedback',
    subtitle: 'отзывы пользователей',
    kind: 'data',
    x: 30,
    y: 600,
    summary: 'Обратная связь. Сохраняется до отправки письма (sent_at), чтобы сбой SMTP её не терял.',
    files: ['app/db/models/auth.py', 'app/services/feedback.py'],
  },
  {
    id: 'completions',
    title: 'question_completions',
    subtitle: 'прогресс пользователя',
    kind: 'data',
    x: 270,
    y: 40,
    w: 200,
    summary: 'Отметки «вопрос пройден». Связь user ↔ question, каскадное удаление с обеих сторон.',
    files: ['app/db/models/question_utils.py', 'app/routers/question_completion.py', 'app/routers/progress.py'],
  },
  {
    id: 'favorites',
    title: 'question_favorites',
    subtitle: 'избранное',
    kind: 'data',
    x: 270,
    y: 430,
    w: 200,
    summary: 'Избранные вопросы пользователя. Связь user ↔ question, каскадное удаление.',
    files: ['app/db/models/question_utils.py', 'app/routers/question_favorite.py'],
  },
  {
    id: 'questions',
    title: 'questions',
    subtitle: 'центр модели',
    kind: 'backend',
    x: 520,
    y: 230,
    summary:
      'Вопрос: текст, сложность, категория, компания, автор. Категория, компания и автор — SET NULL при удалении.',
    files: ['app/db/models/question.py', 'app/repositories/question.py', 'app/services/question.py'],
  },
  {
    id: 'answers',
    title: 'answers',
    subtitle: 'блоки контента',
    kind: 'data',
    x: 520,
    y: 430,
    summary: 'Ответы на вопрос: блоки текста и кода. Каскадно удаляются с вопросом.',
    files: ['app/db/models/question.py', 'app/repositories/answer.py'],
  },
  {
    id: 'categories',
    title: 'categories',
    subtitle: 'темы',
    kind: 'data',
    x: 760,
    y: 40,
    summary: 'Категории вопросов (Python, БД, сети…). Используются в фильтрах и шагах роадмапов.',
    files: ['app/db/models/question.py', 'app/repositories/category.py'],
  },
  {
    id: 'qcompanies',
    title: 'question_companies',
    subtitle: 'M:N + уровень',
    kind: 'data',
    x: 760,
    y: 230,
    summary: 'Где и на каком уровне задавали вопрос. Многие-ко-многим вопросы ↔ компании.',
    files: ['app/db/models/question.py'],
  },
  {
    id: 'companies',
    title: 'companies',
    subtitle: 'логотипы, описание',
    kind: 'data',
    x: 760,
    y: 430,
    summary: 'Компании, в которых встречались вопросы. Страница компании и «режим собеседования».',
    files: ['app/db/models/question.py', 'app/repositories/company.py'],
  },
  {
    id: 'roadmap_items',
    title: 'roadmap_items',
    subtitle: 'шаг → категория',
    kind: 'data',
    x: 1050,
    y: 40,
    summary: 'Шаги роадмапа. Каждый шаг ссылается на категорию, из которой берутся вопросы.',
    files: ['app/db/models/question.py', 'app/repositories/roadmap.py'],
  },
  {
    id: 'roadmaps',
    title: 'roadmaps',
    subtitle: 'план подготовки',
    kind: 'data',
    x: 1050,
    y: 230,
    summary: 'Роадмапы подготовки (например, Junior Python). Состоят из упорядоченных шагов.',
    files: ['app/db/models/question.py', 'app/services/roadmap.py', 'app/utils/roadmap_content.py'],
  },
  {
    id: 'content_imports',
    title: 'content_imports',
    subtitle: 'журнал импортов',
    kind: 'ops',
    x: 1050,
    y: 430,
    summary: 'Журнал импортов контента: когда, с какого git-коммита и что изменилось (JSONB). Внешних ключей нет.',
    files: ['app/db/models/question.py', 'app/content/importer.py'],
  },
];

const DATA_EDGES: DiagramEdge[] = [
  { from: 'audit', to: 'users', label: 'actor_id' },
  { from: 'reset', to: 'users', label: 'user_id' },
  {
    from: 'feedback',
    to: 'users',
    fromSide: 'left',
    toSide: 'left',
    via: [
      { x: 12, y: 632 },
      { x: 12, y: 262 },
    ],
  },
  { from: 'completions', to: 'users', label: 'user_id' },
  { from: 'completions', to: 'questions', label: 'question_id' },
  { from: 'favorites', to: 'users', label: 'user_id' },
  { from: 'favorites', to: 'questions', label: 'question_id' },
  { from: 'questions', to: 'users', label: 'user_id' },
  { from: 'answers', to: 'questions', label: 'question_id' },
  { from: 'questions', to: 'categories', label: 'category_id' },
  { from: 'qcompanies', to: 'questions' },
  { from: 'qcompanies', to: 'companies' },
  { from: 'roadmap_items', to: 'categories', label: 'category_id' },
  { from: 'roadmap_items', to: 'roadmaps', label: 'roadmap_id' },
];

/* ------------------------------------------------------------------ */
/* Слои бэкенда                                                         */
/* ------------------------------------------------------------------ */

interface Layer extends Details {
  id: string;
  modules: string[];
}

const LAYERS: Layer[] = [
  {
    id: 'mw',
    title: 'Middleware',
    kind: 'edge',
    modules: ['RequestIdMiddleware', 'ServerTimingMiddleware*', 'CookieAuthMiddleware', 'CORSMiddleware'],
    summary:
      'Обёртка над каждым запросом. RequestId метит запрос для логов, CookieAuth берёт access_token из куки и подставляет Authorization: Bearer, если заголовка нет.',
    points: ['* ServerTiming включается настройкой server_timing', 'Ошибки приводятся к единому формату в core/errors.py'],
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
    summary: 'Доступ к данным: запросы SQLAlchemy поверх AsyncSession. BaseRepository даёт общий CRUD.',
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

const CROSS_CUTTING: Layer[] = [
  {
    id: 'auth',
    title: 'core/auth',
    kind: 'ops',
    modules: ['JWT (python-jose)', 'bcrypt (passlib)', 'httpOnly cookies'],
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
    summary: 'Контракты запросов и ответов API. CI проверяет, что сгенерированные TS-типы фронтенда совпадают со схемой.',
    files: ['app/schemas/', 'frontend/src/types/'],
  },
];

/* ------------------------------------------------------------------ */
/* Путь запроса                                                         */
/* ------------------------------------------------------------------ */

const REQUEST_FLOW: { title: string; text: string }[] = [
  { title: 'Компонент', text: 'Страница вызывает questionService → ApiClient (axios, withCredentials: true).' },
  { title: 'Caddy', text: 'TLS, заголовки безопасности, лимит тела 1 МБ, проксирование /api/* на api:8888.' },
  { title: 'Middleware', text: 'Запросу присваивается request id, кука access_token превращается в Authorization: Bearer.' },
  { title: 'Router', text: 'Валидация входа (Pydantic), CurrentActiveUser декодирует JWT, Authorizer проверяет роль.' },
  { title: 'Service', text: 'Бизнес-логика, сборка ответа.' },
  { title: 'Repository', text: 'Запрос через AsyncSession → PostgreSQL.' },
  { title: 'Ответ', text: 'response_model сериализует в JSON → React Query кэширует.' },
  { title: '401?', text: 'Интерсептор axios вызывает /auth/refresh, остальные запросы ждут в очереди и повторяются.' },
];

/* ------------------------------------------------------------------ */
/* SVG-диаграмма                                                        */
/* ------------------------------------------------------------------ */

const DEFAULT_W = 180;
const DEFAULT_H = 64;

const box = (n: DiagramNode) => ({ x: n.x, y: n.y, w: n.w ?? DEFAULT_W, h: n.h ?? DEFAULT_H });

const anchor = (n: DiagramNode, side: Side) => {
  const b = box(n);
  switch (side) {
    case 'top':
      return { x: b.x + b.w / 2, y: b.y };
    case 'bottom':
      return { x: b.x + b.w / 2, y: b.y + b.h };
    case 'left':
      return { x: b.x, y: b.y + b.h / 2 };
    default:
      return { x: b.x + b.w, y: b.y + b.h / 2 };
  }
};

const autoSides = (a: DiagramNode, b: DiagramNode): [Side, Side] => {
  const ba = box(a);
  const bb = box(b);
  const dx = bb.x + bb.w / 2 - (ba.x + ba.w / 2);
  const dy = bb.y + bb.h / 2 - (ba.y + ba.h / 2);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? ['right', 'left'] : ['left', 'right'];
  return dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
};

const edgePath = (from: DiagramNode, to: DiagramNode, e: DiagramEdge) => {
  const [sa, sb] = autoSides(from, to);
  const fs = e.fromSide ?? sa;
  const ts = e.toSide ?? sb;
  const p1 = anchor(from, fs);
  const p2 = anchor(to, ts);
  if (e.via && e.via.length > 0) {
    const pts = [p1, ...e.via, p2];
    const a = e.via[0];
    const b = e.via[1] ?? p2;
    return { d: pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  }
  const vertical = (s: Side) => s === 'top' || s === 'bottom';
  let d: string;
  if (vertical(fs) && !vertical(ts)) {
    d = `M ${p1.x} ${p1.y} L ${p1.x} ${p2.y} L ${p2.x} ${p2.y}`;
  } else if (!vertical(fs) && vertical(ts)) {
    d = `M ${p1.x} ${p1.y} L ${p2.x} ${p1.y} L ${p2.x} ${p2.y}`;
  } else if (vertical(fs)) {
    const my = (p1.y + p2.y) / 2;
    d = `M ${p1.x} ${p1.y} L ${p1.x} ${my} L ${p2.x} ${my} L ${p2.x} ${p2.y}`;
  } else {
    const mx = (p1.x + p2.x) / 2;
    d = `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}`;
  }
  return { d, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } };
};

interface DiagramProps {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  width: number;
  height: number;
  selected: string | null;
  onSelect: (id: string) => void;
  /** Пунктирная рамка вокруг группы узлов (docker-сеть и т.п.). */
  group?: { label: string; ids: string[] };
}

const Diagram: React.FC<DiagramProps> = ({ nodes, edges, width, height, selected, onSelect, group }) => {
  const { c } = useTokens();
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);
  const related = useMemo(() => {
    if (!selected) return null;
    const s = new Set<string>([selected]);
    edges.forEach((e) => {
      if (e.from === selected) s.add(e.to);
      if (e.to === selected) s.add(e.from);
    });
    return s;
  }, [selected, edges]);

  const groupBox = useMemo(() => {
    if (!group) return null;
    const bs = group.ids.map((id) => box(byId[id]));
    const pad = 18;
    const x = Math.min(...bs.map((b) => b.x)) - pad;
    const y = Math.min(...bs.map((b) => b.y)) - pad - 14;
    const x2 = Math.max(...bs.map((b) => b.x + b.w)) + pad;
    const y2 = Math.max(...bs.map((b) => b.y + b.h)) + pad;
    return { x, y, w: x2 - x, h: y2 - y };
  }, [group, byId]);

  return (
    <Box sx={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: 720, display: 'block', fontFamily: fonts.sans }}
        role="img"
        aria-label="Схема системы"
      >
        <defs>
          <marker id="arch-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={c.textSubtle} />
          </marker>
          <marker id="arch-arrow-hl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill={c.accent} />
          </marker>
          <pattern id="arch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke={c.gridLine} strokeWidth="1" />
          </pattern>
        </defs>

        <rect x="0" y="0" width={width} height={height} fill="url(#arch-grid)" />

        {group && groupBox && (
          <g>
            <rect
              x={groupBox.x}
              y={groupBox.y}
              width={groupBox.w}
              height={groupBox.h}
              rx={14}
              fill="none"
              stroke={c.borderStrong}
              strokeDasharray="6 6"
            />
            <text x={groupBox.x + 14} y={groupBox.y + 18} fontSize="11" fill={c.textSubtle} fontFamily={fonts.mono}>
              {group.label}
            </text>
          </g>
        )}

        {edges.map((e) => {
          const from = byId[e.from];
          const to = byId[e.to];
          if (!from || !to) return null;
          const { d, mid } = edgePath(from, to, e);
          const hl = !!selected && (e.from === selected || e.to === selected);
          const dim = !!selected && !hl;
          return (
            <g key={`${e.from}-${e.to}`} opacity={dim ? 0.25 : 1} style={{ transition: 'opacity .2s' }}>
              <path
                d={d}
                fill="none"
                stroke={hl ? c.accent : c.borderStrong}
                strokeWidth={hl ? 2 : 1.5}
                strokeDasharray={e.dashed ? '5 5' : undefined}
                markerEnd={`url(#${hl ? 'arch-arrow-hl' : 'arch-arrow'})`}
              />
              {e.label && (
                <g>
                  <rect
                    x={mid.x - e.label.length * 3.4 - 6}
                    y={mid.y - 10}
                    width={e.label.length * 6.8 + 12}
                    height={20}
                    rx={6}
                    fill={c.bg}
                    stroke={hl ? c.accentBorder : c.border}
                  />
                  <text
                    x={mid.x}
                    y={mid.y + 4}
                    textAnchor="middle"
                    fontSize="11"
                    fontFamily={fonts.mono}
                    fill={hl ? c.accent : c.textMuted}
                  >
                    {e.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {nodes.map((n) => {
          const b = box(n);
          const col = kindColors(c, n.kind);
          const isSel = selected === n.id;
          const dim = !!related && !related.has(n.id);
          return (
            <g
              key={n.id}
              onClick={() => onSelect(n.id)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                  ev.preventDefault();
                  onSelect(n.id);
                }
              }}
              tabIndex={0}
              role="button"
              aria-label={n.title}
              aria-pressed={isSel}
              style={{ cursor: 'pointer', outline: 'none', transition: 'opacity .2s' }}
              opacity={dim ? 0.35 : 1}
            >
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx={12}
                fill={c.surface}
                stroke={isSel ? col.fg : c.border}
                strokeWidth={isSel ? 2 : 1}
              />
              <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={12} fill={col.bg} />
              <rect x={b.x + 12} y={b.y + 14} width={8} height={8} rx={2} fill={col.fg} />
              <text x={b.x + 28} y={b.y + 23} fontSize="13" fontWeight={600} fill={c.text}>
                {n.title}
              </text>
              <text x={b.x + 12} y={b.y + b.h - 15} fontSize="11" fill={c.textMuted} fontFamily={fonts.mono}>
                {n.subtitle}
              </text>
            </g>
          );
        })}
      </svg>
    </Box>
  );
};

/* ------------------------------------------------------------------ */
/* Панель деталей                                                       */
/* ------------------------------------------------------------------ */

const DetailsPanel: React.FC<{ item: Details | null; hint: string }> = ({ item, hint }) => {
  const { c } = useTokens();
  const panelSx = {
    border: `1px solid ${c.border}`,
    borderRadius: `${radius.lg}px`,
    backgroundColor: c.surface,
    p: 2.5,
  };
  if (!item) {
    return (
      <Box sx={{ ...panelSx, color: c.textMuted }}>
        <Typography variant="body2">{hint}</Typography>
      </Box>
    );
  }
  const col = kindColors(c, item.kind);
  return (
    <Box sx={{ ...panelSx, display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 3fr) minmax(0, 2fr)' }, columnGap: 3 }}>
      <Box>
      <Chip
        size="small"
        label={KIND_LABEL[item.kind]}
        sx={{ mb: 1.5, color: col.fg, backgroundColor: col.bg, fontWeight: 600 }}
      />
      <Typography variant="h6" sx={{ mb: 1, fontSize: 18 }}>
        {item.title}
      </Typography>
      <Typography variant="body2" sx={{ color: c.textMuted, mb: 2, lineHeight: 1.6 }}>
        {item.summary}
      </Typography>

      {item.points && item.points.length > 0 && (
        <Box component="ul" sx={{ m: 0, mb: 2, pl: 2.5, '& li': { mb: 0.75, fontSize: 14, lineHeight: 1.5 } }}>
          {item.points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </Box>
      )}
      </Box>

      <Box>
      {item.files && item.files.length > 0 && (
        <>
          <Typography variant="overline" sx={{ color: c.textSubtle, display: 'block', mb: 0.5 }}>
            Где смотреть
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: item.notes ? 2 : 0 }}>
            {item.files.map((f) => (
              <Box
                key={f}
                component="code"
                sx={{
                  fontFamily: fonts.mono,
                  fontSize: 12,
                  px: 1,
                  py: 0.5,
                  borderRadius: `${radius.sm}px`,
                  backgroundColor: c.surface2,
                  color: c.text,
                  wordBreak: 'break-all',
                }}
              >
                {f}
              </Box>
            ))}
          </Box>
        </>
      )}

      {item.notes && item.notes.length > 0 && (
        <Box
          sx={{
            borderLeft: `3px solid ${c.warning}`,
            backgroundColor: c.warningSoft,
            borderRadius: `${radius.sm}px`,
            p: 1.5,
          }}
        >
          <Typography variant="overline" sx={{ color: c.warning, display: 'block', lineHeight: 1.5, mb: 0.5 }}>
            Обратить внимание
          </Typography>
          {item.notes.map((n) => (
            <Typography key={n} variant="body2" sx={{ fontSize: 13, lineHeight: 1.55 }}>
              {n}
            </Typography>
          ))}
        </Box>
      )}
      </Box>
    </Box>
  );
};

/* ------------------------------------------------------------------ */
/* Слои: HTML-представление                                             */
/* ------------------------------------------------------------------ */

const LayerCard: React.FC<{ layer: Layer; selected: boolean; onSelect: () => void }> = ({ layer, selected, onSelect }) => {
  const { c } = useTokens();
  const col = kindColors(c, layer.kind);
  return (
    <Box
      component="button"
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      sx={{
        all: 'unset',
        boxSizing: 'border-box',
        display: 'block',
        width: '100%',
        cursor: 'pointer',
        p: 1.75,
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${selected ? col.fg : c.border}`,
        backgroundColor: col.bg,
        transition: 'border-color .15s, transform .15s',
        '&:hover': { borderColor: col.fg },
        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
        <Box sx={{ width: 8, height: 8, borderRadius: '2px', backgroundColor: col.fg }} />
        <Typography sx={{ fontWeight: 600, fontSize: 14, color: c.text }}>{layer.title}</Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
        {layer.modules.map((m) => (
          <Box
            key={m}
            component="span"
            sx={{
              fontFamily: fonts.mono,
              fontSize: 11,
              px: 0.75,
              py: 0.25,
              borderRadius: `${radius.xs}px`,
              backgroundColor: c.surface,
              border: `1px solid ${c.border}`,
              color: c.textMuted,
            }}
          >
            {m}
          </Box>
        ))}
      </Box>
    </Box>
  );
};

const LayersView: React.FC<{ selected: string | null; onSelect: (id: string) => void }> = ({ selected, onSelect }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 220px' }, gap: 2 }}>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        <Typography variant="caption" sx={{ color: c.textSubtle, fontFamily: fonts.mono, mb: 1 }}>
          HTTP-запрос ↓
        </Typography>
        {LAYERS.map((l, i) => (
          <React.Fragment key={l.id}>
            <LayerCard layer={l} selected={selected === l.id} onSelect={() => onSelect(l.id)} />
            {i < LAYERS.length - 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', color: c.textSubtle, lineHeight: 1, py: 0.5 }}>↓</Box>
            )}
          </React.Fragment>
        ))}
        <Box sx={{ display: 'flex', justifyContent: 'center', color: c.textSubtle, lineHeight: 1, py: 0.5 }}>↓</Box>
        <Box
          sx={{
            textAlign: 'center',
            p: 1.25,
            borderRadius: `${radius.lg}px`,
            border: `1px dashed ${c.borderStrong}`,
            fontFamily: fonts.mono,
            fontSize: 12,
            color: c.textMuted,
          }}
        >
          PostgreSQL
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <Typography variant="caption" sx={{ color: c.textSubtle, fontFamily: fonts.mono }}>
          Сквозное
        </Typography>
        {CROSS_CUTTING.map((l) => (
          <LayerCard key={l.id} layer={l} selected={selected === l.id} onSelect={() => onSelect(l.id)} />
        ))}
      </Box>
    </Box>
  );
};

/* ------------------------------------------------------------------ */
/* Корневой компонент                                                   */
/* ------------------------------------------------------------------ */

type View = 'infra' | 'layers' | 'data';

const VIEW_HINT: Record<View, string> = {
  infra: 'Нажми на блок схемы, чтобы увидеть, за что он отвечает, где лежит код и на что обратить внимание. Связанные блоки подсветятся.',
  layers: 'Запрос проходит слои сверху вниз. Нажми на слой, чтобы увидеть модули и файлы.',
  data: 'Стрелка ведёт от таблицы с внешним ключом к таблице, на которую он ссылается. Нажми на таблицу для деталей.',
};

export const AdminArchitecture: React.FC = () => {
  const { c } = useTokens();
  const [view, setView] = useState<View>('infra');
  const [selected, setSelected] = useState<string | null>(null);

  const toggle = (id: string) => setSelected((cur) => (cur === id ? null : id));

  const selectedItem: Details | null = useMemo(() => {
    if (!selected) return null;
    const pool: (Details & { id: string })[] =
      view === 'infra' ? INFRA_NODES : view === 'data' ? DATA_NODES : [...LAYERS, ...CROSS_CUTTING];
    return pool.find((n) => n.id === selected) ?? null;
  }, [selected, view]);

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ fontSize: 18 }}>
            Схема системы
          </Typography>
          <Typography variant="body2" sx={{ color: c.textMuted }}>
            interviewbox.ru: прод-стек из docker-compose.prod.yml
          </Typography>
        </Box>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={view}
          onChange={(_, v: View | null) => {
            if (v) {
              setView(v);
              setSelected(null);
            }
          }}
          aria-label="Вид схемы"
        >
          <ToggleButton value="infra">Инфраструктура</ToggleButton>
          <ToggleButton value="layers">Слои бэкенда</ToggleButton>
          <ToggleButton value="data">Данные</ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => {
          const col = kindColors(c, k);
          return (
            <Box key={k} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 12, color: c.textMuted }}>
              <Box sx={{ width: 10, height: 10, borderRadius: '3px', backgroundColor: col.fg }} />
              {KIND_LABEL[k]}
            </Box>
          );
        })}
        {view === 'infra' && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, fontSize: 12, color: c.textMuted }}>
            <svg width="22" height="6">
              <line x1="0" y1="3" x2="22" y2="3" stroke={c.borderStrong} strokeWidth="1.5" strokeDasharray="4 4" />
            </svg>
            фоновый / по расписанию
          </Box>
        )}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 2 }}>
        <Box
          sx={{
            border: `1px solid ${c.border}`,
            borderRadius: `${radius.lg}px`,
            backgroundColor: c.bg,
            p: { xs: 1.5, sm: 2 },
            minWidth: 0,
          }}
        >
          {view === 'infra' && (
            <Diagram
              nodes={INFRA_NODES}
              edges={INFRA_EDGES}
              width={1170}
              height={590}
              selected={selected}
              onSelect={toggle}
              group={{ label: 'сервер · docker network: internal', ids: ['caddy', 'static', 'api', 'db', 'migrations'] }}
            />
          )}
          {view === 'data' && (
            <Diagram nodes={DATA_NODES} edges={DATA_EDGES} width={1260} height={690} selected={selected} onSelect={toggle} />
          )}
          {view === 'layers' && <LayersView selected={selected} onSelect={toggle} />}
        </Box>

        <Box>
          <DetailsPanel item={selectedItem} hint={VIEW_HINT[view]} />
        </Box>
      </Box>

      <Box sx={{ mt: 4 }}>
        <Typography variant="h6" sx={{ fontSize: 16, mb: 1.5 }}>
          Путь одного запроса
        </Typography>
        <Box
          component="ol"
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' },
            gap: 1.5,
          }}
        >
          {REQUEST_FLOW.map((s, i) => (
            <Box
              component="li"
              key={s.title}
              sx={{
                p: 1.75,
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.lg}px`,
                backgroundColor: c.surface,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75 }}>
                <Box
                  sx={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    backgroundColor: c.accentSoft,
                    color: c.accent,
                    flexShrink: 0,
                  }}
                >
                  {i + 1}
                </Box>
                <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{s.title}</Typography>
              </Box>
              <Typography variant="body2" sx={{ color: c.textMuted, fontSize: 13, lineHeight: 1.5 }}>
                {s.text}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
};
