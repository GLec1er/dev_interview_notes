#!/usr/bin/env bash
# Выполняет runnable SQL-сниппеты из content/ на Postgres и сравнивает вывод с .expect.
# Использование: scripts/check_sql_snippets.sh <dir-со-сниппетами>   (PG* переменные окружения)
set -u
dir="${1:?каталог со сниппетами}"
fail=0; total=0
for sql in "$dir"/*.sql; do
  total=$((total + 1))
  base="${sql%.sql}"
  # каждый сниппет — в чистой схеме (сниппеты используют одинаковые имена таблиц)
  psql -X -q -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' >/dev/null 2>&1
  out="$(psql -X -q -At -v ON_ERROR_STOP=1 -f "$sql" 2>/tmp/snippet_stderr)"; rc=$?
  if [ $rc -ne 0 ]; then
    echo "FAIL $(basename "$sql"): psql exit $rc"; tail -5 /tmp/snippet_stderr; fail=$((fail + 1)); continue
  fi
  if [ -f "$base.expect" ] && [ "$(printf '%s\n' "$out")" != "$(cat "$base.expect")" ]; then
    echo "FAIL $(basename "$sql"): вывод не совпал с .expect"
    diff <(printf '%s\n' "$out") "$base.expect" | head -10
    fail=$((fail + 1))
  fi
done
echo "sql: $((total - fail))/$total сниппетов прошли"
[ $fail -eq 0 ]
