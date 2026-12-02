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
