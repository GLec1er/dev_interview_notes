/* Данные: таблицы PostgreSQL и внешние ключи. */
import type { DiagramEdge, DiagramNode } from './types';
import { DB_TABLES } from './facts';

const BASE_NODES: DiagramNode[] = [
  {
    id: 'audit',
    title: 'admin_audit_log',
    subtitle: 'кто, что, когда',
    kind: 'ops',
    x: 30,
    y: 40,
    summary:
      'Журнал действий в админке: автор, действие, сущность и diff (JSONB). При удалении автора остаётся запись (SET NULL).',
    files: ['app/core/authorizer.py', 'app/db/models/auth.py', 'app/services/user_admin.py'],
  },
  {
    id: 'users',
    title: 'users',
    subtitle: 'email, пароль, роль',
    kind: 'data',
    x: 30,
    y: 270,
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
    y: 500,
    summary: 'Токены сброса пароля. Удаляются вместе с пользователем (ON DELETE CASCADE).',
    files: ['app/db/models/auth.py', 'app/repositories/password_reset.py'],
  },
  {
    id: 'feedback',
    title: 'feedback',
    subtitle: 'отзывы пользователей',
    kind: 'data',
    x: 30,
    y: 720,
    summary:
      'Обратная связь. Сохраняется до отправки письма (sent_at), чтобы сбой SMTP её не терял.',
    files: ['app/db/models/auth.py', 'app/services/feedback.py'],
  },
  {
    id: 'completions',
    title: 'question_completions',
    subtitle: 'прогресс пользователя',
    kind: 'data',
    x: 330,
    y: 40,
    summary: 'Степень знания вопроса: прошёл / частично / не прошёл (нет строки — не выполнял). В прогрессе засчитывается только «прошёл». Каскадное удаление с обеих сторон.',
    files: [
      'app/db/models/question_utils.py',
      'app/routers/question_completion.py',
      'app/routers/progress.py',
    ],
  },
  {
    id: 'favorites',
    title: 'question_favorites',
    subtitle: 'избранное',
    kind: 'data',
    x: 330,
    y: 500,
    summary: 'Избранные вопросы пользователя. Связь user ↔ question, каскадное удаление.',
    files: ['app/db/models/question_utils.py', 'app/routers/question_favorite.py'],
  },
  {
    id: 'questions',
    title: 'questions',
    subtitle: 'центр модели',
    kind: 'backend',
    x: 640,
    y: 270,
    summary:
      'Вопрос: текст, сложность, категория, компания, автор. Категория, компания и автор — SET NULL при удалении.',
    files: [
      'app/db/models/question.py',
      'app/repositories/question.py',
      'app/services/question.py',
    ],
    notes: [
      'category_id объявлен NOT NULL, но с ON DELETE SET NULL: на уровне БД категорию с вопросами удалить нельзя — SET NULL нарушит NOT NULL.',
      'company_id — устаревшая связь 1:N, API её не заполняет; актуальная связь с компаниями — question_companies.',
    ],
  },
  {
    id: 'answers',
    title: 'answers',
    subtitle: 'блоки контента',
    kind: 'data',
    x: 640,
    y: 500,
    summary: 'Ответы на вопрос: блоки текста и кода. Каскадно удаляются с вопросом.',
    files: ['app/db/models/question.py', 'app/repositories/answer.py'],
    notes: [
      'Ещё один FK не нарисован, чтобы не путать схему: answers.created_by → users.id (SET NULL), только для аудита.',
    ],
  },
  {
    id: 'categories',
    title: 'categories',
    subtitle: 'темы',
    kind: 'data',
    x: 1000,
    y: 40,
    summary: 'Категории вопросов (Python, БД, сети…). Используются в фильтрах и шагах роадмапов.',
    files: ['app/db/models/question.py', 'app/repositories/category.py'],
  },
  {
    id: 'qcompanies',
    title: 'question_companies',
    subtitle: 'M:N + источник',
    kind: 'data',
    x: 1000,
    y: 270,
    summary:
      'В каких компаниях задавали вопрос и где это видно (source_url). Многие-ко-многим, CASCADE с обеих сторон. Уровень хранится у компании.',
    files: ['app/db/models/question.py'],
  },
  {
    id: 'companies',
    title: 'companies',
    subtitle: 'логотипы, описание',
    kind: 'data',
    x: 1000,
    y: 500,
    summary: 'Компании, в которых встречались вопросы. Страница компании и «режим собеседования».',
    files: ['app/db/models/question.py', 'app/repositories/company.py'],
  },
  {
    id: 'roadmap_items',
    title: 'roadmap_items',
    subtitle: 'шаг → категория',
    kind: 'data',
    x: 1320,
    y: 40,
    summary: 'Шаги роадмапа. Каждый шаг ссылается на категорию, из которой берутся вопросы.',
    files: ['app/db/models/question.py', 'app/repositories/roadmap.py'],
  },
  {
    id: 'roadmaps',
    title: 'roadmaps',
    subtitle: 'план подготовки',
    kind: 'data',
    x: 1320,
    y: 270,
    summary: 'Роадмапы подготовки (например, Junior Python). Состоят из упорядоченных шагов.',
    files: ['app/db/models/question.py', 'app/services/roadmap.py', 'app/utils/roadmap_content.py'],
  },
  {
    id: 'content_imports',
    title: 'content_imports',
    subtitle: 'журнал импортов',
    kind: 'ops',
    x: 1320,
    y: 500,
    summary:
      'Журнал импортов контента: когда, с какого git-коммита и что изменилось (JSONB). Внешних ключей нет.',
    files: ['app/db/models/question.py', 'app/content/importer.py'],
  },
];

const BASE_EDGES: DiagramEdge[] = [
  { from: 'audit', to: 'users', label: 'actor_id' },
  { from: 'reset', to: 'users', label: 'user_id' },
  {
    from: 'feedback',
    to: 'users',
    fromSide: 'left',
    toSide: 'left',
    via: [
      { x: 12, y: 764 },
      { x: 12, y: 314 },
    ],
  },
  { from: 'completions', to: 'users', label: 'user_id' },
  { from: 'completions', to: 'questions', label: 'question_id' },
  { from: 'favorites', to: 'users', label: 'user_id' },
  { from: 'favorites', to: 'questions', label: 'question_id' },
  { from: 'questions', to: 'users', label: 'created_by' },
  { from: 'answers', to: 'questions', label: 'question_id' },
  { from: 'questions', to: 'categories', label: 'category_id' },
  { from: 'qcompanies', to: 'questions' },
  { from: 'qcompanies', to: 'companies' },
  { from: 'roadmap_items', to: 'categories', label: 'category_id' },
  { from: 'roadmap_items', to: 'roadmaps', label: 'roadmap_id' },
];

/* ------------------------------------------------------------------ */

export const DATA_NODES: DiagramNode[] = BASE_NODES.map((n) => {
  const t = DB_TABLES[n.title];
  if (!t) return n;
  return {
    ...n,
    badge: `${t.columns.length} полей`,
    sections: [
      {
        kind: 'columns',
        title: `Поля (${t.columns.length})`,
        columns: t.columns,
        constraints: t.constraints,
        open: true,
      },
      ...(n.sections ?? []),
    ],
  };
});

/** Для стрелки «таблица → таблица» берём FK-колонки из модели: имя, ON DELETE, nullable. */
export const DATA_EDGES: DiagramEdge[] = BASE_EDGES.map((e) => {
  const from = BASE_NODES.find((n) => n.id === e.from);
  const to = BASE_NODES.find((n) => n.id === e.to);
  const cols =
    from && to
      ? (DB_TABLES[from.title]?.columns ?? []).filter((c) => c.fk?.startsWith(`${to.title}.`))
      : [];
  if (!cols.length) return e;
  return {
    ...e,
    // Подпись — имя FK-колонки; у обходной ломаной (via) подписи нет, чтобы не залезала за край.
    label: e.label ?? (e.via ? undefined : cols.map((c) => c.name).join(', ')),
    facts: {
      protocol: 'FOREIGN KEY',
      details: cols.map(
        (c) =>
          `${from!.title}.${c.name} → ${c.fk!.replace(' · ', ', ON DELETE ')}${c.nullable ? ', nullable' : ', NOT NULL'}`,
      ),
    },
  };
});
