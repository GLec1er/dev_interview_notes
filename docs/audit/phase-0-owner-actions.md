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
