/* Инфраструктура: прод-стек из docker-compose.prod.yml, CI/CD, бэкапы. */
import type { DiagramEdge, DiagramNode, Section } from './types';
import {
  API_HEALTH,
  API_MIDDLEWARES,
  API_RATE_LIMITS,
  API_ROUTERS,
  BACKUP_FACTS,
  CADDY,
  CI_JOBS,
  COMPOSE_SERVICES,
  DB_TABLES,
  DEPLOY_STEPS,
  EDGE_FACTS,
  FE_BUILD,
  FE_ROUTES,
  FE_SERVICES,
  FE_STATE,
} from './facts';

const BASE_NODES: DiagramNode[] = [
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
    y: 180,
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
    notes: [
      'Базу автоматически не откатывает никогда: при сбое после переключения скрипт пишет, какой бэкап восстановить.',
    ],
  },
  {
    id: 'browser',
    title: 'Браузер · React SPA',
    subtitle: 'Vite · MUI · React Query',
    kind: 'client',
    x: 610,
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
    x: 610,
    y: 180,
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
    x: 940,
    y: 180,
    summary:
      'Собранный фронтенд. Многостадийная сборка: node делает yarn build, результат копируется в образ caddy.',
    files: ['Dockerfile.frontend.prod', 'frontend/vite.config.ts'],
  },
  {
    id: 'api',
    title: 'FastAPI (api)',
    subtitle: 'uvicorn ×2 · :8888',
    kind: 'backend',
    x: 610,
    y: 390,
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
    x: 1240,
    y: 390,
    summary:
      'Исходящая почта: письма сброса пароля и обратная связь от пользователей администратору.',
    points: [
      'EmailService — письмо со ссылкой на /reset-password',
      'Feedback сначала пишется в таблицу feedback, потом уходит письмом: сбой SMTP его не теряет',
      'TLS обязателен (SMTP_SECURITY), сертификат проверяется',
    ],
    files: [
      'app/services/email.py',
      'app/services/feedback.py',
      'app/services/smtp.py',
      'app/core/configs/email.py',
    ],
  },
  {
    id: 'migrations',
    title: 'migrations',
    subtitle: 'job при каждом деплое',
    kind: 'ops',
    x: 320,
    y: 390,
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
    y: 600,
    summary:
      'Контент (вопросы, ответы, категории, компании, роадмапы) живёт в репозитории как YAML. Его заливает в базу job migrations при каждом деплое.',
    points: [
      'Идемпотентная запись одной транзакцией, журнал в content_imports (git sha + статистика)',
      'CI проверяет YAML и прогоняет Python- и SQL-сниппеты из ответов',
      '--delete-legacy удаляет вопросы source=content, которых больше нет в content/ (вместе с прогрессом), после подтверждения или с --yes',
    ],
    files: ['content/', 'app/content/loader.py', 'app/content/importer.py', 'docs/content.md'],
  },
  {
    id: 'db',
    title: 'PostgreSQL 15',
    subtitle: 'volume postgres_data',
    kind: 'data',
    x: 610,
    y: 600,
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
    x: 1240,
    y: 600,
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

const BASE_EDGES: DiagramEdge[] = [
  { from: 'github', to: 'deploysh', label: 'SSH + sha' },
  {
    from: 'deploysh',
    to: 'migrations',
    label: 'build, up',
    dashed: true,
    fromSide: 'bottom',
    toSide: 'left',
  },
  { from: 'browser', to: 'caddy', label: 'HTTPS' },
  { from: 'caddy', to: 'static', label: 'GET /*' },
  { from: 'caddy', to: 'api', label: '/api/* → :8888' },
  { from: 'api', to: 'db', label: 'asyncpg' },
  { from: 'api', to: 'smtp', label: 'письма' },
  {
    from: 'content',
    to: 'migrations',
    label: 'import',
    dashed: true,
    fromSide: 'top',
    toSide: 'bottom',
  },
  { from: 'migrations', to: 'db', dashed: true, fromSide: 'right', toSide: 'left' },
  { from: 'backup', to: 'db', label: 'pg_dump', dashed: true },
];

/* ------------------------------------------------------------------ */
/* Раскрывающиеся секции из facts.ts                                    */
/* ------------------------------------------------------------------ */

const service = (name: string): Section[] => {
  const s = COMPOSE_SERVICES[name];
  if (!s) return [];
  const rows: string[][] = [];
  if (s.image) rows.push(['image / build', s.image]);
  if (s.command) rows.push(['command', s.command]);
  if (s.ports?.length) rows.push(['ports', s.ports.join(', ')]);
  if (s.volumes?.length) rows.push(['volumes', s.volumes.join(', ')]);
  if (s.healthcheck) rows.push(['healthcheck', s.healthcheck]);
  if (s.dependsOn?.length) rows.push(['depends_on', s.dependsOn.join(', ')]);
  if (s.limits) rows.push(['limits', s.limits]);
  const out: Section[] = [
    {
      kind: 'table',
      title: `docker compose · ${name}`,
      head: ['Параметр', 'Значение'],
      rows,
      mono: [0, 1],
    },
  ];
  if (s.envVars?.length)
    out.push({
      kind: 'list',
      title: `Переменные окружения (${s.envVars.length})`,
      items: s.envVars,
    });
  if (s.facts?.length) out.push({ kind: 'list', title: 'Особенности сервиса', items: s.facts });
  return out;
};

const endpointCount = API_ROUTERS.reduce((n, r) => n + r.endpoints.length, 0);
const routersByFile = API_ROUTERS.map((r): Section => ({
  kind: 'endpoints',
  title: r.file.replace('app/routers/', '').replace('app/core/', 'core/'),
  caption: r.prefix,
  endpoints: r.endpoints,
}));

const EXTRA: Record<string, Partial<DiagramNode>> = {
  github: {
    badge: `${CI_JOBS.length} jobs`,
    sections: CI_JOBS.map((j): Section => ({ kind: 'steps', title: j.job, items: j.steps })),
  },
  deploysh: {
    badge: `${DEPLOY_STEPS.length} шагов`,
    sections: [
      { kind: 'steps', title: 'Шаги deploy.sh по порядку', items: DEPLOY_STEPS, open: true },
    ],
  },
  browser: {
    badge: `${FE_ROUTES.length} маршрутов`,
    sections: [
      {
        kind: 'table',
        title: `Маршруты (${FE_ROUTES.length})`,
        head: ['Путь', 'Страница', 'Доступ'],
        rows: FE_ROUTES.map((r) => [r.path, r.page, r.access]),
        mono: [0],
        open: true,
      },
      {
        kind: 'table',
        title: `services/ (${FE_SERVICES.length})`,
        head: ['Файл', 'Что делает'],
        rows: FE_SERVICES.map((s) => [s.file.replace('frontend/src/', ''), s.what]),
        mono: [0],
      },
      { kind: 'list', title: 'Состояние, авторизация, ошибки', items: FE_STATE },
      { kind: 'list', title: 'Сборка и бюджеты', items: FE_BUILD },
    ],
  },
  caddy: {
    badge: `${CADDY.routes.length} правил`,
    sections: [
      {
        kind: 'table',
        title: 'Маршрутизация',
        head: ['Запрос', 'Что делает Caddy'],
        rows: CADDY.routes.map((r) => [r.match, r.action]),
        mono: [0],
        open: true,
      },
      { kind: 'list', title: 'Заголовки безопасности', items: CADDY.headers },
      { kind: 'list', title: 'Прочее', items: CADDY.other },
      ...service('web'),
    ],
  },
  static: {
    sections: [
      {
        kind: 'table',
        title: 'Что отдаётся',
        head: ['Запрос', 'Ответ'],
        rows: CADDY.routes
          .filter((r) => /assets|SPA/.test(r.match))
          .map((r) => [r.match, r.action]),
        mono: [0],
        open: true,
      },
      { kind: 'list', title: 'Сборка и бюджеты', items: FE_BUILD },
    ],
  },
  api: {
    badge: `${endpointCount} эндпоинтов`,
    sections: [
      {
        kind: 'table',
        title: 'Middleware по порядку (снаружи → внутрь)',
        head: ['Middleware', 'Что делает'],
        rows: API_MIDDLEWARES.map((m) => [m.name, m.what]),
        mono: [0],
        open: true,
      },
      ...routersByFile,
      { kind: 'list', title: 'Health-чеки', items: API_HEALTH },
      { kind: 'list', title: 'Rate limits и защита', items: API_RATE_LIMITS },
      ...service('api'),
    ],
  },
  migrations: {
    sections: service('migrations'),
  },
  db: {
    badge: `${Object.keys(DB_TABLES).length} таблиц`,
    sections: [
      {
        kind: 'table',
        title: `Таблицы (${Object.keys(DB_TABLES).length})`,
        head: ['Таблица', 'Полей', 'FK'],
        rows: Object.entries(DB_TABLES).map(([name, t]) => [
          name,
          String(t.columns.length),
          t.columns
            .filter((col) => col.fk)
            .map((col) => col.fk!.split(' ')[0])
            .join(', ') || '—',
        ]),
        mono: [0, 2],
        open: true,
      },
      ...service('db'),
    ],
  },
  backup: {
    sections: [{ kind: 'list', title: 'Бэкапы и восстановление', items: BACKUP_FACTS, open: true }],
  },
};

export const INFRA_NODES: DiagramNode[] = BASE_NODES.map((n) => ({ ...n, ...EXTRA[n.id] }));

export const INFRA_EDGES: DiagramEdge[] = BASE_EDGES.map((e) => ({
  ...e,
  facts: EDGE_FACTS[`${e.from}>${e.to}`],
}));
