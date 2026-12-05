# Деплой на прод (CI/CD)

## Как это работает

1. PR вливается в `main`.
2. Workflow **CI** проверяет `main`: тесты, сборка образов, trivy, gitleaks.
3. Если CI зелёный, запускается workflow **Deploy** (`.github/workflows/deploy.yml`). Он ждёт подтверждения в окружении `production`, если оно включено.
4. Deploy собирает фронт на раннере GitHub (`yarn build`). На сервере это делать нельзя: сборке с mermaid нужно около 1,5 ГБ памяти Node, и там она падала с `JavaScript heap out of memory`. Сборка упаковывается в архив вместе с файлом `build-sha`.
5. Deploy заходит на сервер по SSH отдельным ключом. Этот ключ умеет запускать только `deploy/deploy.sh`: командой передаётся sha коммита, архив с фронтом — через stdin.
6. `deploy/deploy.sh` на сервере выполняет шаги по порядку:
   - проверяет, что `.env` есть, а `SECRET_KEY` и `REFRESH_SECRET_KEY` длиной от 32 символов и различаются;
   - проверяет, что коммит есть в `origin/main`;
   - распаковывает архив с фронтом в `.web-dist/` и сверяет `build-sha` с выкатываемым коммитом. Образ `web` собирается из этой готовой сборки (`WEB_DIST=prebuilt`), без Node. Прошлая сборка остаётся в `.web-dist/prev` на случай отката;
   - снимает и проверяет бэкап базы (`~/backups/predeploy/`, хранятся последние 5);
   - переключает код на этот коммит и собирает образы. Старая версия продолжает работать;
   - запускает job `migrations`: миграции, импорт контента и синхронизация списка источников вакансий (`python -m app.scripts.jobs_sources`, добавляет только новые компании и не трогает правки из админки);
   - если сборка или миграции упали, возвращает код на прошлый коммит и ничего не переключает;
   - выполняет `up -d --no-deps` для `db`, `api`, `web` и `jobs-worker` (без повторного запуска `migrations`) и проверяет `/health/ready` внутри сети и снаружи через Caddy.

Если после переключения проверка не прошла, скрипт пишет, какой бэкап восстановить и какой коммит вернуть. Базу автоматически он не откатывает никогда.

Вручную: GitHub → Actions → Deploy → Run workflow. Поле sha пустое — выкатится текущий `main`, или можно указать коммит.

## Разовая настройка

### 1. Подготовка прода
Сделай её до первого деплоя, по `docs/audit/rollout-runbook.md`:
- бэкап с проверенным восстановлением;
- проверка дублей email;
- переменные в `.env`;
- `FEEDBACK_RECIPIENT`;
- JWT-ключи длиной от 32 символов.

Пока секреты GitHub не заданы, Deploy падает сразу на первом шаге и сервер не трогает.

### 2. Пользователь на сервере
Под ним запускается деплой. Можно взять существующего, если он владеет папкой проекта и состоит в группе `docker`.

```bash
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG docker deploy
sudo chown -R deploy:deploy /path/to/project   # папка с docker-compose.prod.yml и .env
```

У пользователя должен работать `git fetch origin` в папке проекта. Если репозиторий приватный, нужен read-only deploy key на GitHub: Settings → Deploy keys.

Группа `docker` даёт права, равные root. Поэтому ключ CI ниже ограничен одним скриптом.

### 3. Ключ для GitHub Actions
Создай отдельный ключ без пароля, на своей машине:
```bash
ssh-keygen -t ed25519 -N "" -C github-deploy -f ./github-deploy
```

На сервере допиши в `~deploy/.ssh/authorized_keys` одну строку. Это публичная часть `github-deploy.pub`, перед ней ограничения:
```
command="/path/to/project/deploy/deploy.sh",no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-pty ssh-ed25519 AAAA... github-deploy
```
С таким ключом можно только запустить деплой коммита из `main`. Обычный shell по нему не открыть.

### 4. Секреты GitHub
Settings → Secrets and variables → Actions → New repository secret:

| Секрет | Значение |
|---|---|
| `DEPLOY_HOST` | IP или домен сервера |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_PORT` | порт SSH, если не 22 (необязательно) |
| `DEPLOY_SSH_KEY` | содержимое приватного `github-deploy` целиком |
| `DEPLOY_KNOWN_HOSTS` | вывод `ssh-keyscan -p <порт> <host>`. Сверь отпечаток с `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` на сервере |

Сохранив `DEPLOY_SSH_KEY` в GitHub, удали локальный `github-deploy`.

### 5. Подтверждение деплоя (рекомендуется)
Settings → Environments → `production` → Required reviewers → ты. Каждый деплой будет ждать кнопку «Approve» в Actions. Когда автодеплой себя покажет, подтверждение можно снять.

### 6. Первый запуск — на сервере, руками
Ключ CI привязан к `deploy/deploy.sh`, а на сервере этого файла ещё нет: он появляется только с этим коммитом. Поэтому первый выкат запускается вручную, в папке проекта под пользователем `deploy`:
```bash
git fetch origin
git show origin/main:deploy/deploy.sh > /tmp/deploy.sh
PROJECT_DIR="$PWD" bash /tmp/deploy.sh "$(git rev-parse origin/main)"
```
Скрипт печатает шаги с отметками времени. После этого `deploy/deploy.sh` лежит на месте, и дальше выкатывает GitHub Actions. Проверить его можно так: Actions → Deploy → Run workflow. На том же коммите скрипт ответит `already at …, nothing to do`.

## Сбор вакансий (`jobs-worker`)
Отдельный контейнер из образа `api`, команда `python -m app.scripts.jobs_worker`. Наружу не смотрит, ходит только в базу и на карьерные сайты компаний.
- Раз в минуту берёт запуск из очереди (кнопка «Собрать всё» в админке → «Сбор вакансий»), раз в 12 часов сам ставит плановый.
- Полный сбор идёт несколько минут; одновременно выполняется один. Зависший дольше `JOBS_RUN_TIMEOUT_MINUTES` помечается ошибкой.
- Раз в сутки добирает очередь откликов тем, кто включил «Добирать очередь каждый день» (по их сохранённому поиску, в пределах дневного лимита).
- Job `migrations` после синхронизации источников досчитывает подборки «Для переезда» и «Валютная удалёнка» у вакансий, собранных до их появления; новые вакансии получают их при сборе.
- Логи: `docker compose -f docker-compose.prod.yml logs -f jobs-worker`.

Переменные `.env` (все необязательные):

| Переменная | По умолчанию | Что делает |
|---|---|---|
| `JOBS_COLLECT_INTERVAL_HOURS` | `12` | период планового сбора |
| `JOBS_COLLECT_WORKERS` | `8` | параллельных запросов к источникам |
| `JOBS_WORKER_POLL_SECONDS` | `60` | как часто воркер смотрит очередь |
| `JOBS_RUN_TIMEOUT_MINUTES` | `120` | после этого запуск считается зависшим |
| `JOBS_SCHEDULE_ENABLED` | `true` | `false` — только ручные запуски из админки |

**Первый деплой с воркером.** Выкат запускает `deploy/deploy.sh` из уже лежащей на сервере версии, а в ней `jobs-worker` в списке сервисов ещё нет. Поэтому после первого выката воркер может не подняться. Тогда один раз на сервере:
```bash
docker compose -f docker-compose.prod.yml up -d jobs-worker
```
Со следующего деплоя он перезапускается сам.

## Ночной бэкап
На проде бэкап делает скрипт вне репозитория, `/home/deploy/bin/interviewbox-backup.sh`. Деплой его не трогает.
- Cron пользователя `deploy` запускает его в 03:30.
- Скрипт делает `pg_dump -Fc`, проверяет дамп через `pg_restore --list` и кладёт его в `/home/deploy/backups/nightly/`.
- Дампы хранятся 14 дней. Лог пишется в `/home/deploy/backups/backup.log`.

Бэкап локальный, на том же сервере. Если сервер пропадёт, пропадут и бэкапы. Для внешней копии с шифрованием есть `deploy/backup.sh`: age и rclone, нужен `AGE_RECIPIENT`.

## Откат
Код и база откатываются вместе: старый код не понимает новую схему.
1. Найди бэкап `~/backups/predeploy/predeploy-<время>-<прошлый sha>.dump` или ночной в `~/backups/nightly/`.
2. Восстанови его в пересозданную базу, чтобы не остались таблицы новой версии:
   ```bash
   set -a; . ./.env; set +a
   C="docker compose -f docker-compose.prod.yml"
   $C stop api web jobs-worker
   $C exec -T db dropdb -U "$DB_USER" "$DB_NAME"
   $C exec -T db createdb -U "$DB_USER" "$DB_NAME"
   $C exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner < ~/backups/predeploy/<файл>.dump
   ```
3. Верни код на прошлый коммит: `git reset --hard <прошлый sha>`.
4. Пересобери и запусти: `docker compose -f docker-compose.prod.yml build && docker compose -f docker-compose.prod.yml up -d`. Если в `.web-dist/current/build-sha` лежит этот же коммит, фронт можно не собирать на сервере: `WEB_DIST=prebuilt docker compose -f docker-compose.prod.yml build`.

Прямо на сервере тот же деплой запускается так: `deploy/deploy.sh <sha>`. `DEPLOY_FORCE=1` повторяет выкат текущего коммита. Без архива в stdin фронт собирается на самом сервере с лимитом кучи Node 2 ГБ. Если памяти не хватит, выкатывай через Actions → Deploy → Run workflow.

Коммит старше уже выкаченного скрипт пропускает, ничего не меняя. Так запоздавшее событие CI или ручной запуск со старым sha не перезапишут новую версию. Чтобы откатить код намеренно, запусти на сервере `DEPLOY_ALLOW_OLDER=1 deploy/deploy.sh <старый sha>` и восстанови базу, как описано выше.
