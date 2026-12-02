# Фаза 1 — действия владельца

Ветка фазы 1 не запушена и не смержена. Всё ниже нужно сделать вручную.

## T1.3 — миграции: сверка схемы прода и удаление `create_all`

Что сделано в коде:
- Исторически пустая начальная ревизия `eb7522cc711c` теперь создаёт базовые таблицы
  (схема на момент этой ревизии). Это единственная правка уже существующей ревизии;
  на БД, которые уже прошли её, она не влияет (функция `upgrade` там не запускается).
- Новая ревизия `a1f4c9d27b60` (идемпотентная) добирает расхождения между цепочкой и моделями.
- `alembic upgrade head && alembic check` на пустом Postgres дают пустой diff (проверено в тестах).
- `init_db.py` **не тронут**: `create_all` пока остаётся.

Что нужно сделать (по порядку, до удаления `create_all`):

1. Снять схему прода без данных:
   ```bash
   docker compose -f docker-compose.prod.yml exec -T db \
     pg_dump -U "$DB_USER" -d "$DB_NAME" --schema-only --no-owner --no-privileges > prod-schema.sql
   ```
2. Собрать свежую БД миграциями и снять схему так же:
   ```bash
   docker run -d --name fresh -e POSTGRES_PASSWORD=x -p 55432:5432 postgres:15-alpine
   DB_HOST=localhost DB_PORT=55432 DB_USER=postgres DB_PASSWORD=x DB_NAME=postgres \
     poetry run alembic upgrade head
   PGPASSWORD=x pg_dump -h localhost -p 55432 -U postgres -d postgres \
     --schema-only --no-owner --no-privileges > fresh-schema.sql
   ```
3. Сравнить: `diff <(grep -v '^--' prod-schema.sql) <(grep -v '^--' fresh-schema.sql)`.
   Допустимы различия только в порядке объектов и именах констрейнтов. Всё остальное
   (колонки, типы, индексы, ENUM) — прислать на разбор, до удаления `create_all` не идти.
4. На проде `alembic_version` должна быть `a1f4c9d27b60` после деплоя (ревизия идемпотентна):
   `alembic upgrade head` выполнится автоматически job-ом `migrations`.
   Если `alembic_version` пуста (прод поднят `create_all` без stamp): `alembic stamp d9e2b6a35c18`,
   затем `alembic upgrade head`.
5. Только после этого — отдельным коммитом удалить `create_all` из `app/db/init_db.py`
   и заменить команду job-а `migrations` на `alembic upgrade head`.

## Порядок выката фазы 1 (важно)

1. Сделать бэкап БД (как в фазе 0) и убедиться, что он восстанавливается.
2. T1.3 п. 1–3 (сверка схемы) — до деплоя.
3. Задеплоить. Job `migrations` теперь: `python -m app.db.init_db && python -m app.scripts.import_content --apply`. Миграции фазы 1: `a1f4c9d27b60` (дрейф схемы), `c7a91e3b5d02` (роли, `created_by`, `admin_audit_log`), `d3e8f1a64c27` (`source`/`content_hash`, `content_imports`), `e4f2a7b91c53` (`pg_stat_statements`, best effort).
4. После первого деплоя пересоздать Postgres-контейнер (`docker compose -f docker-compose.prod.yml up -d db`): новые флаги `shared_preload_libraries=pg_stat_statements` и `log_min_duration_statement=200` применяются только при рестарте.

## Что изменится для пользователей и администраторов

- **Все пользователи один раз войдут заново**: токены без `iss`/`aud`/`jti` больше не принимаются (T1.4A). Пароли менять не нужно: старые bcrypt-хеши проверяются и при входе заменяются на argon2id.
- **Вопросы и ответы больше не принадлежат автору.** Колонка `user_id` переименована в `created_by` (`ON DELETE SET NULL`): удаление пользователя больше не удаляет его вопросы. Раньше «личные» вопросы псевдо-админа были видны только ему; теперь видимость определяется только `is_published`.
- **Контент из `content/` в админке только для чтения.** Миграция ничего не помечает как `source='content'`: все существующие записи (в том числе вопросы с `created_by IS NULL`, которые на main создавал и админ через API) остаются `source='admin'`. Импортёр при первом запуске «усыновляет» по slug только то, что есть в `content/`: ставит `source='content'`, считает `adopted` и печатает список усыновлённых slug (поле `adopted_slugs` в логе job-а и в `content_imports.stats`). Ручные вопросы без пары в `content/` остаются редактируемыми, а `--delete-legacy` их не трогает. **Проверьте после первого деплоя**: `SELECT source, count(*) FROM questions GROUP BY 1;` и список `adopted_slugs`: если среди усыновлённых оказался вопрос, который вы считали своим, он станет read-only в UI (вернуть: `UPDATE questions SET source='admin' WHERE slug IN (…)` и убрать/переименовать slug в `content/`).
- Админ не может удалить, разжаловать или заблокировать себя, а также последнего активного админа (409). Каждая админская мутация пишется в `admin_audit_log`.

## Контракт `is_admin` (следующий релиз)

Колонка `users.is_admin` оставлена на один релиз и синхронизируется из `role`. После того как эта версия отработает на проде без откатов, нужна отдельная миграция (contract): удалить колонку и поле `is_admin_legacy` из модели. Не делайте этого в том же деплое.

## Секреты и окружение

- `DEBUG` по умолчанию теперь `false`; SQL-эхо включается только `DB_ECHO=true`. Если в прод-`.env` явно стоит `DEBUG=true`, старт в production упадёт (проверка из фазы 0).
- Новые необязательные переменные: `SERVER_TIMING` (заголовок `Server-Timing`: по умолчанию включён вне production и выключен в production), `LOG_LEVEL` (по умолчанию `INFO`; в production DEBUG игнорируется).
- В логах production теперь JSON на stdout без файлов; каталог `logs/` внутри контейнера больше не нужен.
- Образ api работает не от root (uid 10001): если на хосте смонтированы тома в `/app`, права нужно проверить (в prod-compose таких томов нет).

## GitHub (нужно сделать руками)

- Включить branch protection на `main`: обязательные проверки `backend`, `content`, `frontend`, `api-types`, `docker`, `secrets`; запретить push в `main` напрямую.
- Включить Dependabot (файл `.github/dependabot.yml` уже есть) и Dependabot alerts.
- Первый прогон CI не проверялся (нет доступа к GitHub из этой сессии): job `docker` использует `hadolint` и `trivy`, их результаты нужно посмотреть; `lighthouse` и `size-limit` в режиме warning.
- Если в репозитории включён Pages/Actions secrets scanning — `gitleaks` в CI ругнётся на старый `.env` в истории (T0.2); после очистки истории проверка зазеленеет, до этого её можно временно пометить `continue-on-error`.

## Что не сделано в фазе 1 и почему

- Удаление `create_all` из `init_db` — ждёт сверки схемы прода (T1.3 выше).
- Пути с конвертером `{id:uuid}` (ARC-19): не менял, чтобы не превращать 422 в 404 на неверный UUID до фазы 2 (контракт API).
- `strictTypeChecked` в ESLint и Prettier по всему `src/` — включены только конфигурация Prettier и ESLint с 0 ошибок; переход на строгие правила и массовое форматирование стоит делать отдельным PR, чтобы не смешивать с логикой.
- `ContentBlock` как discriminated union: тип `StrictContentBlock` добавлен, но существующие компоненты остались на мягком `ContentBlock` (переход затронет редактор контента).
- mypy: настроен поэтапно (`app/core`, `app/services/user.py`), в CI пока не блокирует — на моделях в стиле `Column` остаётся ~17 ошибок.
- Python-зависимости, которые остались без усилий владельца: проверено `pip-audit` (чисто); `yarn audit` (runtime): 0 high, остаётся 1 moderate.
