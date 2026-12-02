# Фаза 0 — действия владельца (то, что нельзя/не нужно делать из кода)

Всё ниже выполняется вручную. Ветка `audit/phase-0` не запушена и не смержена.
Порядок важен: T0.2 → (деплой кода фазы 0) → остальное.

## T0.2 — секреты в истории git (SEC-1, DB-21)

В публичной истории (коммит `c421fb9`) лежит заполненный `.env`: SMTP-пароль,
JWT-ключи, пароль БД. Они совпадают с локальным `.env`. Считай их скомпрометированными.

### 0. Зеркальный бэкап репозитория (до любой перезаписи истории)
```bash
git clone --mirror <url-репозитория> ~/backups/interviewbox-mirror.git
```

### 1. Сразу: сменить SMTP-пароль
В кабинете почтового провайдера (отправитель — `SMTP_USER` из прод-`.env`) смени пароль
или выпусти новый app-password. Старый должен перестать работать. Затем обнови `SMTP_PASSWORD`
в прод-`.env` и перезапусти api.

### 2. Сравнить прод-секреты с историческими (без печати значений)
Сравнивай хеши, не значения. Исторический `.env`:
```bash
git show c421fb9:.env | sed -n 's/^\(SECRET_KEY\|REFRESH_SECRET_KEY\|DB_PASSWORD\)=//p' | shasum -a 256
```
Имена переменных: `SECRET_KEY`, `REFRESH_SECRET_KEY`, `DB_PASSWORD`, `SMTP_PASSWORD` (см. `app/core/configs/`).
То же на проде для текущего `.env`, по каждой переменной отдельно:
```bash
sed -n 's/^SECRET_KEY=//p' .env | tr -d '\n' | shasum -a 256
```
(для сравнения оба раза используй один и тот же способ: `tr -d '\n'` и там, и там).
Совпадение хеша = прод использует скомпрометированное значение → ротировать.

### 3. Ротация при совпадении
```bash
openssl rand -hex 32   # отдельно для access- и refresh-ключа (должны различаться)
```
- JWT-ключи: все выданные токены станут недействительными (пользователи перелогинятся).
- `DB_PASSWORD`: `docker compose -f docker-compose.prod.yml exec db psql -U $DB_USER -c "ALTER USER $DB_USER PASSWORD '<новый>'"`,
  затем поменять в `.env`, перезапустить api. (Смена `POSTGRES_PASSWORD` в env у существующего тома пароль НЕ меняет.)
- Перегенерируй локальный `.env` dev-значениями (`deploy/init-env.sh` или руками).

### 4. Вычистить историю
```bash
pip install git-filter-repo
git clone <url> clean && cd clean         # свежий клон, не рабочая копия
git filter-repo --path .env --invert-paths
git remote add origin <url> && git push --force --all && git push --force --tags
```
После: все клоны (включая сервер деплоя) нужно переклонировать или `git fetch && git reset --hard origin/main`.
Ветку `audit/phase-0` ребейзни/перенеси поверх переписанной истории (хеши изменятся).

### 5. Кэши GitHub
- Открытые PR/форки могут хранить старые объекты. Через GitHub Support
  (https://support.github.com/contact) запроси «remove cached views and references to sensitive data»,
  указав репозиторий и старые SHA (`c421fb9` и последующие коммиты с `.env`).
- Удали/пересоздай форки и закрытые PR со ссылками на старые коммиты, если есть.

### 6. Проверка
```bash
brew install gitleaks   # или docker run zricethezav/gitleaks
gitleaks detect --log-opts="--all"    # ожидается: no leaks found
pip install pre-commit && pre-commit install   # хук gitleaks уже в .pre-commit-config.yaml
```
Старый SMTP-пароль должен отвечать ошибкой авторизации.

## T0.3 — бэкапы (OPS-5, SEC-26)

Скрипт `deploy/backup.sh` переписан (pg_dump -Fc в файл → `pg_restore --list` → проверка размера →
`age` → offsite `rclone` → ротация только после успеха → ping healthchecks). Проверено только на заглушках
(упавший `docker` даёт exit 1 и не трогает старые копии); с реальной БД, age и rclone **не запускалось**.

Что сделать на сервере:
1. Установить `age`, `rclone`, `curl`. Сгенерировать ключ **на другой машине**: `age-keygen -o key.txt`;
   публичный ключ (`age1...`) — в конфиг, `key.txt` хранить офлайн (менеджер паролей). Без него бэкапы не расшифровать.
2. Настроить `rclone config` (S3-совместимое хранилище: Yandex Object Storage / Selectel / Backblaze), создать бакет.
3. Создать check на healthchecks.io (или аналог), скопировать ping-URL.
4. `/etc/interviewbox/backup.env` (`chmod 600`):
   ```
   AGE_RECIPIENT=age1...
   RCLONE_REMOTE=remote:bucket-name
   HEALTHCHECK_URL=https://hc-ping.com/<uuid>
   BACKUP_DIR=/var/backups/interviewbox
   ```
5. Поправить `User`/`WorkingDirectory` в `deploy/backup.service`, затем:
   ```bash
   sudo cp deploy/backup.service deploy/backup.timer /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now backup.timer
   sudo systemctl start backup.service && journalctl -u backup.service -n 50
   ```
6. Проверить отказ: `docker compose -f docker-compose.prod.yml stop db`, запустить скрипт → exit ≠ 0, старые копии на месте; поднять db обратно.
7. **Первый restore (обязательно, до миграций T0.6):** скачать копию из offsite, расшифровать
   (`age -d -i key.txt file.dump.age > file.dump`), поднять временный контейнер и восстановить:
   ```bash
   docker run -d --name restore-test -e POSTGRES_PASSWORD=x postgres:15-alpine
   docker cp file.dump restore-test:/tmp/f.dump
   docker exec restore-test createdb -U postgres t
   docker exec restore-test pg_restore -U postgres -d t --no-owner /tmp/f.dump
   docker exec restore-test psql -U postgres -d t -c "select count(*) from users" -c "select count(*) from questions"
   docker rm -f restore-test
   ```
   Сравнить числа с продом. Критерий готовности T0.3 — совпадение и копия лежит offsite.

## T0.4 / T0.5 — зависимости и сборка (QA-1, DEP-1, DEP-2, OPS-2, QA-13, SEC-15)

Код: `bcrypt==4.0.1` добавлен в `pyproject.toml`/`poetry.lock`; Dockerfile ставит `poetry==2.2.1` и
`poetry install --only main --no-root` строго по `poetry.lock` (`poetry.lock` убран из `.dockerignore`).
Я не добавлял `--sync` из плана: при `virtualenvs.create false` poetry может удалить из системного окружения
собственные зависимости, а образ и так собирается с нуля. `docker build` здесь **не запускался** (нет Docker daemon).

**До деплоя этой ветки, на проде:**
1. Зафиксировать текущее состояние образа и сравнить с lock:
   ```bash
   docker compose -f docker-compose.prod.yml exec api pip freeze | sort > prod-freeze-before.txt
   docker compose -f docker-compose.prod.yml exec api python -c 'import bcrypt; print(bcrypt.__version__)'
   ```
   Если `import bcrypt` падает — сейчас прод не может ни логинить, ни регистрировать (это и есть QA-1);
   новый образ это исправит. Если версия ≠ 4.0.1 — это нормально, образ пересоберётся на 4.0.1; существующие `$2b$`-хеши продолжат проверяться (покрыто тестом).
2. После сборки нового образа: `pip freeze | sort > prod-freeze-after.txt`, `diff` с «before»; расхождения (прод ушёл от lock) разобрать.
3. Критерий T0.5: две сборки одного SHA дают одинаковый `pip freeze`.
4. Проверка из чистого клона: `git clone <url> /tmp/c && cd /tmp/c && docker build -t t .`
5. После деплоя: register → login → `/auth/me` вручную; при выключенном bcrypt api теперь падает на старте, а не отдаёт «Invalid credentials».

## T0.6 — миграции и сброс пароля (SEC-2, ARC-4, DB-13, SEC-25)

Новые ревизии: `c4d8a1f07e35` (таблица `password_reset_tokens`, `users.token_version`) и
`d9e2b6a35c18` (email → lower, `UNIQUE INDEX uq_users_email_lower`). Применённые ревизии не менялись.
Проверено локально на Postgres 15: апгрейд с `b7c3e51a92f4` до head, нижний регистр применяется,
при дублях по регистру миграция падает с понятным сообщением и данные не меняются.

До деплоя (после первого успешного restore из T0.3!):
1. Проверить дубли на проде заранее:
   ```sql
   SELECT lower(email), count(*) FROM users GROUP BY 1 HAVING count(*) > 1;
   ```
   Если строки есть — объединить/переименовать аккаунты вручную, иначе `migrations` упадёт и api не поднимется.
2. Убедиться, что в прод-`.env` реальные `SMTP_*`, `FRONTEND_BASE_URL=https://interviewbox.ru`, `PASSWORD_RESET_EXPIRE_MINUTES`
   (в `.env.production.example` — заглушки: без SMTP письма со ссылкой не уйдут).
3. После деплоя: «Забыли пароль» для своего аккаунта → письмо со ссылкой → смена пароля → вход.
   Токены, выданные до миграции, остаются рабочими (по умолчанию `token_version = 0`); после смены пароля все старые сессии отзываются.
4. Старый механизм (новый пароль в открытом виде в письме и в ответе API) удалён.
   Фронтенд и бэкенд деплоить вместе: старая форма ждала поле `email` в ответе.

## T0.7–T0.9 — заметки к деплою
- `include_inactive=true` и `is_published=false` теперь работают только для админа; публичные `/roadmaps/{slug}` для неактивных — 404.
  Если админка смотрела неактивные роадмапы по slug — открывать их по id.
- `DELETE /questions/categories/{id}` отвечает 409, пока есть любые вопросы (включая черновики) или шаги роадмапов.
- `python -m app.scripts.import_content --apply --delete-legacy` теперь удаляет только вопросы с `user_id IS NULL`, печатает список и число
  затронутых completions/favorites и просит ввести `yes` (`--dry-run` — только отчёт, `--yes` — без вопроса). Перед реальным прогоном на проде — сделать backup.
- Фронтенд: добавлена зависимость `react-error-boundary`; `package-lock.json` при этом дополнился optional-пакетами esbuild для других платформ (нормально).

## T0.10 — Caddy, health, секреты в production (SEC-3, SEC-6, SEC-7, SEC-8, OPS-9, OPS-10, OPS-16, ARC-12, ARC-13, DEP-16, DEP-3, QA-6, ARC-23)

Caddy в этой среде не запускался (`caddy validate` не выполнен) — проверить на сервере:
```bash
docker run --rm -v $PWD/deploy/Caddyfile:/etc/caddy/Caddyfile caddy:2 caddy validate --config /etc/caddy/Caddyfile
```
После деплоя:
```bash
head -c 5000000 /dev/zero | curl -s -o /dev/null -w '%{http_code}\n' -X POST --data-binary @- https://interviewbox.ru/api/v1/auth/login   # ожидается 413
curl -s -o /dev/null -w '%{http_code}\n' https://interviewbox.ru/docs                      # ожидается 200 с SPA-заглушкой, но НЕ Swagger; /openapi.json — не JSON схемы
curl -sI https://interviewbox.ru/ | grep -i 'strict-transport\|content-security\|x-content-type\|referrer\|permissions\|^server'
docker compose -f docker-compose.prod.yml stop db; curl -s -o /dev/null -w '%{http_code}\n' https://interviewbox.ru/health/ready  # 503
```
- `/docs`, `/redoc`, `/openapi.json` больше не проксируются, а в production и сам FastAPI их не отдаёт (`ENVIRONMENT=production`).
- CSP пока `Report-Only`; хэш inline-скрипта темы посчитан по `frontend/index.html`. Откройте сайт с консолью, проверьте нарушения (в том числе Python-демо на главной, Google Fonts),
  сверьте хэш с собранным `dist/index.html`, и только потом переименуйте заголовок в `Content-Security-Policy`.
- HSTS выставлен на год без `includeSubDomains`/`preload`; решите отдельно.
- `/health` заменён на `/health/live` и `/health/ready` (без версии БД и текста ошибок). Если внешний мониторинг ходил на `/health` — перенастроить на `/health/ready`.
- SMTP: TLS теперь обязателен. Новая переменная `SMTP_SECURITY` (`starttls` по умолчанию для порта 587, `tls` для 465, `none` только для dev и запрещён в production); добавьте её в прод-`.env` (при порте 465 — `tls`). Сертификат и имя хоста проверяются. Если `SMTP_SERVER` отдаёт сертификат на другое имя — отправка начнёт падать (см. лог api «Ошибка при отправке письма»). Проверить отправкой письма сброса.
- **Приложение не стартует в production** при: `DEBUG=true`, дефолтных/placeholder-секретах (`secretkey1234567890`, `CHANGE_ME…`), `SECRET_KEY`/`REFRESH_SECRET_KEY` короче 32 символов
  или равных друг другу, `DB_PASSWORD` = `postgres`/пустой/`CHANGE_ME…`. Перед деплоем проверить прод-`.env` (значения не печатать):
  `awk -F= '/^(SECRET_KEY|REFRESH_SECRET_KEY)=/{print $1, length($2)}' .env`.
- `sort_by` принимает только перечисленные поля (`created_at`, `updated_at`, `title`, `difficulty` для вопросов), иначе 422.

## Как прогнать тесты локально
```bash
poetry install            # bcrypt берётся из lock
pip install pytest pytest-asyncio   # пока не в pyproject (Фаза 1)
python -m pytest tests -q                          # без БД: DB-тесты пропускаются
TEST_DB_PORT=5432 TEST_DB_USER=postgres TEST_DB_NAME=throwaway python -m pytest tests -q   # с пустой БД
```
**Внимание:** DB-тесты делают `DROP ALL` + `CREATE ALL` в базе `TEST_DB_NAME` — указывать только одноразовую БД.
