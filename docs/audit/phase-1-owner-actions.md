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
