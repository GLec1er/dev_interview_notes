# InterviewBox — вакансии, автоотклики и платная подписка (проект)

> **Статус:** 2026-12-05 — этап 0 (доступ и биллинг на моках) реализован в ветке `feat/billing-stage0`, см. «Этап 0: что сделано». Этапы 1–4 ждут ответов из раздела «Открытые вопросы».

**Цель.** Перенести в InterviewBox сценарий из личного VacPar (`~/Desktop/job_parser`): подбор вакансий под профиль, подготовка откликов, очередь, трекер. Пока раздел видит только админ. Потом он станет платной функцией. Оплату сейчас делаем на моках, но с теми же интерфейсами, что будут у реального провайдера.

**Ограничения.** Действует решение [interviewbox-scope-lite]: до ~100 пользователей, без Redis, без очередей задач и метрик. Фоновая работа — CLI-скрипт по cron на сервере, как ночной бэкап.

---

## 1. Что такое «автоотклик» и почему не полный автомат

Где реально можно подать отклик без участия человека:

| Канал | Автоподача | Что мешает |
| --- | --- | --- |
| Greenhouse / Lever / Ashby (большая часть VacPar) | Через их API — только с ключом работодателя | Публичные API только читают вакансии. Подача формы ботом — reCAPTCHA, нарушение условий площадок, риск блокировки IP сервера |
| hh.ru | Соискательский API, по сообщениям на Хабре, закрыт с 15.12.2025 | Остаётся только браузерная автоматизация, это запрещено офертой hh |
| Email из объявления | Да | Письмо с нашего домена от имени пользователя → спам-фильтры и вопрос согласия. Отправка с почты пользователя требует OAuth Gmail/Яндекса |
| Карьерный сайт компании | Нет | Формы везде разные |

**Решение (рекомендация):** «автопилот с подтверждением».

1. Система сама каждый день отбирает до N вакансий под профиль, считает совпадение с резюме и готовит черновик сопроводительного письма (через уже настроенный AI-ключ из `ai_settings`).
2. Пользователь видит очередь «готово к отправке» и подтверждает каждую карточку.
3. Подача: для email — письмо уходит само после подтверждения (этап 3+); для ATS — открывается прямая ссылка на форму, данные копируются в один клик, после подачи — «Я отправил».
4. Полная автоподача в ATS через Playwright — отдельный эксперимент только для админа, с режимом dry-run и скриншотом формы как доказательством. В платный тариф не входит, пока не ясно, что это не ведёт к блокировкам.

Это честно продаётся как «экономим 90% времени на отклик», а не «бот откликается за вас».

## 2. Модули и данные

### 2.1. Биллинг и доступ (общий, не только для вакансий)

```
plans               code PK, title, price_minor, currency, period_days,
                    features JSONB (["jobs.feed","jobs.queue"]),
                    limits JSONB ({"jobs.queue.daily": 10}), is_active, sort
subscriptions       id, user_id FK, plan_code FK, status, current_period_start,
                    current_period_end, cancel_at_period_end, provider,
                    provider_subscription_id, granted_by (админ выдал вручную)
payments            id, user_id, subscription_id, amount_minor, currency, status,
                    provider, provider_payment_id UNIQUE, idempotency_key UNIQUE,
                    confirmation_url, created_at, paid_at, raw JSONB
payment_events      id, provider, provider_event_id UNIQUE, payload JSONB,
                    processed_at  — журнал вебхуков, защищает от повторной обработки
feature_access      singleton как ai_settings: jobs_mode = off | admin | paid | all
```

Статусы подписки: `trialing → active → past_due → canceled | expired`. Статусы платежа: `pending → succeeded | canceled`, затем возможен `refunded`.

**Провайдер оплаты** — интерфейс `PaymentProvider`:

```python
class PaymentProvider(Protocol):
    async def create_payment(self, *, payment: Payment, return_url: str) -> CreatedPayment: ...
    async def parse_webhook(self, request: Request) -> ProviderEvent: ...  # проверка подписи
    async def refund(self, payment: Payment, amount_minor: int) -> None: ...
```

- `MockProvider` (сейчас): `confirmation_url` ведёт на страницу `/billing/mock-checkout/:paymentId` с кнопками «Оплатить» и «Отказ». Кнопки шлют событие в тот же обработчик вебхука, что и реальный провайдер. Включён только при `PAYMENTS_PROVIDER=mock`.
- `YooKassaProvider` (позже): ЮKassa умеет рекуррентные списания по сохранённому способу оплаты и чеки по 54-ФЗ. Альтернативы — CloudPayments, Т-Банк. Нужен юридический статус (самозанятый или ИП), оферта и политика обработки ПДн.

**Проверка доступа** — одна зависимость FastAPI:

```python
require_feature("jobs.queue")
# admin → пропускает всегда
# feature_access.jobs_mode == "off" → 404 (раздел не существует)
# "admin" → 404 для всех, кроме админа
# "paid" → нужна подписка active/trialing с этой фичей, иначе 402
# "all" → пропускает всех вошедших
```

Отдельный `GET /me/access` отдаёт `{features, limits, subscription, can_purchase, jobs_mode}` (`/auth/me` не трогаем, чтобы не добавлять запрос к каждому вызову). Фронтенд прячет навигацию по ним, но настоящую защиту делает только бэкенд. Все ручные выдачи подписок и смена режима пишутся в существующий `admin_audit_log`.

Продление: `python -m app.scripts.billing_tick` по cron раз в час переводит истёкшие подписки в `expired` (на моках) и запускает рекуррентное списание (с реальным провайдером).

### 2.2. Вакансии

```
jobs           id, source_key ("greenhouse:stripe"), external_id, url_norm UNIQUE,
               company_name, company_id FK NULL (связь с компаниями InterviewBox),
               title, location, regions[], remote, salary, visa, relocation,
               description, apply_url, apply_channel (ats|email|site),
               apply_email, posted_at, first_seen_at, last_seen_at, is_active
job_imports    id, started_at, finished_at, source, added, updated, closed, errors JSONB
```

**Откуда вакансии (решение владельца 2026-12-05):** сбор целиком переезжает на сервер InterviewBox, локальный VacPar выключается. Код сбора VacPar (только stdlib) переносится в `app/services/jobs/vacpar/` почти без изменений, список компаний — в базу (`job_sources`), запуск — отдельный сервис `jobs-worker` в `docker-compose.prod.yml` по расписанию и по кнопке из админки. Подробности — раздел 7.

**Связь с InterviewBox — главная ценность.** `company_id` сопоставляется с компаниями сайта. В карточке вакансии кнопка «Готовиться к собеседованию в X» ведёт в режим интервью по вопросам этой компании. В трекере на этапе «Собеседование» — подборка вопросов и роадмап по стеку из вакансии.

### 2.3. Профиль и отклики пользователя

```
job_profiles      user_id PK, regions[], keywords[], exclude_keywords[], min_score,
                  daily_limit, resume_versions JSONB (имя, текст, дата),
                  default_resume, cover_letter_tone
job_matches       user_id, job_id, score, matched_skills[], missing_skills[],
                  computed_at   — кэш скоринга, пересчёт при изменении профиля/импорте
applications      id, user_id, job_id, UNIQUE(user_id, job_id),
                  status: queued | draft_ready | approved | submitted | skipped | failed,
                  stage: applied | screening | interview | offer | rejected | ghosted,
                  resume_version, cover_letter, channel, submitted_at,
                  next_contact_at, notes, error, history JSONB
```

Скоринг — перенос логики `score_job` и сравнения навыков из VacPar в `app/services/jobs/scoring.py` (чистые функции, словарь навыков из профиля). AI нужен только для черновика письма и разбора требований, с учётом лимита `daily_limit_per_user`.

Резюме — персональные данные. Храним только текст, не файлы. Удаление аккаунта удаляет профиль и отклики (`ON DELETE CASCADE`). В политике ПДн нужен пункт про резюме.

### 2.4. Ежедневная очередь

`python -m app.scripts.jobs_tick` раз в день:

1. для каждого пользователя с доступом — пересчитать `job_matches` по новым вакансиям;
2. взять топ по score, которых нет в `applications`, до `daily_limit`;
3. создать `applications(status=queued)`, сгенерировать черновики → `draft_ready`;
4. (опционально) письмо-дайджест «10 откликов готовы» через существующий SMTP.

## 3. API

| Метод | Путь | Доступ |
| --- | --- | --- |
| GET | `/billing/plans` | все |
| GET | `/billing/me` | вошедший |
| POST | `/billing/checkout` `{plan_code}` → `{confirmation_url}` | вошедший, при `jobs_mode ∈ {paid, all}` или админ |
| POST | `/billing/cancel` | вошедший |
| POST | `/billing/webhooks/{provider}` | провайдер (подпись) — появится вместе с реальным провайдером |
| POST | `/billing/payments/{payment_id}/mock-complete` `{outcome}` | владелец платежа, только при `PAYMENTS_PROVIDER=mock` |
| GET/PUT | `/jobs/profile` | `jobs.feed` |
| GET | `/jobs?region=&q=&min_score=&page=` | `jobs.feed` |
| GET | `/jobs/{id}` | `jobs.feed` |
| GET/POST/PATCH | `/applications…` (очередь, подтверждение, этапы) | `jobs.queue` |
| POST | `/applications/{id}/draft` | `jobs.queue` + AI-лимит |
| POST | `/admin/jobs/import` | admin |
| GET/PATCH | `/admin/billing/subscriptions`, `/admin/billing/payments`, `/admin/feature-access` | admin |
| POST | `/admin/billing/grant` `{user_id, plan_code, days}` | admin |

## 4. Фронтенд

- `/jobs` — лента с фильтрами и score; `/jobs/:id` — детали, разбор требований, «В очередь», «Готовиться к собеседованию».
- `/jobs/queue` — карточки «готово к отправке»: письмо (правка), ссылка на форму, «Скопировать данные», «Я отправил», «Пропустить».
- `/jobs/tracker` — канбан по этапам + воронка (как в VacPar).
- `/jobs/profile` — регионы, ключевые слова, версии резюме.
- `/pricing`, `/billing` — тариф, статус, отмена; `/billing/mock-checkout/:id` — заглушка оплаты.
- Админка: разделы «Подписки», «Платежи», «Импорт вакансий», переключатель режима доступа.
- Пункт «Вакансии» в шапке показывается только при наличии фичи в `entitlements`. Для `paid` без подписки — страница-витрина с кнопкой оформления.

## 5. Этапы

| Этап | Что входит | Видимость |
| --- | --- | --- |
| **0. Каркас доступа и биллинга** | таблицы `plans/subscriptions/payments/payment_events/feature_access`, `require_feature`, `MockProvider`, ручная выдача подписки, `entitlements` в `/me`, страницы pricing/billing/mock-checkout, админ-разделы | admin |
| **1. Вакансии и трекер** | `jobs`, импорт из VacPar, лента, профиль, скоринг, трекер (перенос из localStorage VacPar) | admin |
| **2. Очередь и черновики** | `jobs_tick`, `applications`, AI-черновики, связь с компаниями и вопросами | admin |
| **3. Реальная оплата** | ЮKassa (или другой), оферта, чеки, рекуррент, `billing_tick`; режим `paid` | платные |
| **4. Эксперимент: автоподача** | Playwright-подача в ATS с dry-run и скриншотом, email-отправка после подтверждения | admin |

Этапы 0–2 идут без внешних зависимостей. Этап 3 упирается в юридический статус владельца и договор с провайдером.

## 6. Этап 0: что сделано

- **Данные:** миграция `e4a1c7d92b16` — `plans` (стартовые `pro_month` 490 ₽ и `pro_quarter` 1290 ₽, цены — заглушки), `subscriptions` (одна «живая» на пользователя, частичный уникальный индекс), `payments`, `payment_events` (уникальный `(provider, provider_event_id)`), `feature_access` (строка с `jobs_mode='admin'`).
- **Бэкенд:** `app/services/billing/{access,providers,service}.py`, роутер `app/routers/billing.py`, ошибка `PaymentRequiredError` (402), настройка `PAYMENTS_PROVIDER=mock`, скрипт `python -m app.scripts.billing_tick` (по желанию в cron: доступ и без него пропадает вовремя).
- **Зависимость для будущих разделов:** `dependencies=[require_feature("jobs.feed")]`. Админ проходит всегда; `off`/`admin` → 404, `paid` без подписки → 402, `all` → всем.
- **Фронтенд:** `/billing` (подписка, тарифы, история), `/billing/mock-checkout/:paymentId` (заглушка оплаты), `/jobs` (заготовка раздела), пункт «Вакансии» в шапке по `features`, «Подписка» в меню профиля, раздел админки «Подписки» (режим доступа, ручная выдача, отзыв, платежи, цены тарифов).
- **Проверки:** `tests/test_billing.py` (режимы, оплата, повтор события, продление, истечение, выдача/отзыв, аудит), строки в RBAC-матрице, `BillingPage.test.tsx`.

## 7. Этап 1: сбор на сервере, лента, резюме, трекер

Решение владельца (2026-12-05): весь VacPar переезжает в InterviewBox, локальный запуск больше не нужен. Отклик пока заглушка: ссылка на форму работодателя и кнопка «Я отправил».

**Сбор**
- `app/services/jobs/vacpar/` — перенесённые модули VacPar (`core`, `job_details`, `itrelocate`, `regional_*`, `us_career_sites`, банки). Изменения: относительные импорты, нет CLI/HTML/CSV, Revolut без локального снимка страницы.
- `job_sources` — компании (платформа, идентификатор, каталог, статус последней проверки). Начальный список — `app/services/jobs/data/sources.json` (из `companies.txt`, `additions.json`, `ranking_sources.json`), синхронизация идемпотентная и не трогает правки админа.
- `job_postings` — вакансии, ключ — нормализованная ссылка. Вакансия закрывается, если успешно опрошенный источник её больше не отдаёт; при ошибке источника прежние вакансии остаются.
- `job_collection_runs` — запуски (по расписанию / из админки), статистика и ошибки по источникам.
- `jobs-worker` (`python -m app.scripts.jobs_worker`): раз в минуту берёт запуск из очереди, раз в `JOBS_COLLECT_INTERVAL_HOURS` (12) ставит плановый. Один сбор одновременно: запуск берётся `FOR UPDATE SKIP LOCKED` и только когда нет идущего; зависший дольше `JOBS_RUN_TIMEOUT_MINUTES` помечается ошибкой. Сетевой сбор идёт без открытой транзакции, запись — одной транзакцией в конце.

**Пользователь** (всё под `require_feature("jobs.feed")`)
- Лента: поиск, регион, формат, направление, минимальный score, зарплата, виза/релокация, компания, «только новые», скрытые.
- Карточка вакансии: описание, навыки и предупреждения, зарплата, сигналы визы/релокации с цитатами, совпадение с резюме.
- Резюме: несколько версий текстом, основная версия, процент совпадения навыков как в VacPar.
- Очередь: до 10 вакансий в день (`limits.jobs.queue.daily`), «Открыть форму» и «Я отправил».
- Трекер: этапы VacPar (Планирую → Отклик отправлен → Скрининг → Интервью → Тестовое → Оффер / Отказ / Завершено), дата отклика, следующий контакт, заметки, история.

**Админка «Сбор вакансий»:** источники (вкл/выкл, статус, ошибка, число вакансий, добавить), «Собрать всё» / «Собрать источник», история запусков.

**Не входит в этап 1** (перенести позже): вкладки «Для переезда» и «Валютная удалёнка» (фильтры ленты частично их заменяют), воронка, адаптация резюме и PDF, черновик письма, Levels.fyi/H1B-ссылки, план подготовки к интервью, импорт из Hirify.

**Риск:** часть источников может не отвечать с сервера (гео-ограничения, 403). Статус каждого источника виден в админке.

**Что сделано**
- Миграция `b7c3e9a1d540`: `job_sources`, `job_postings`, `job_collection_runs`, `resumes`, `job_applications`, `hidden_jobs`.
- Бэкенд: `app/services/jobs/{sources,collect,runs,feed,resumes,applications,admin,skills}.py`, роутер `app/routers/jobs.py` (`/jobs/*` и `/admin/jobs/*`), скрипты `jobs_worker` и `jobs_sources`, сервис `jobs-worker` в `docker-compose.prod.yml` и `deploy/deploy.sh`.
- Фронтенд: `/jobs` с вкладками «Вакансии», «Очередь», «Трекер», «Резюме» и карточкой `/jobs/postings/:id` — отдельный ленивый чанк со своей маршрутизацией; раздел админки «Сбор вакансий».
- Проверки: `tests/test_jobs.py`, перенесённые тесты VacPar в `tests/vacpar/`, строки RBAC-матрицы, `JobsPage.test.tsx`. Локальный полный сбор и сценарий «резюме → очередь → Я отправил → трекер» проверены в браузере.

## 8. Открытые вопросы к владельцу

1. ~~Автоотклик~~ — пока заглушка (ссылка + «Я отправил»), к автоподаче вернёмся отдельно.
2. ~~Источник вакансий~~ — сбор на сервере, VacPar выключается.
3. **Тарифы.** Один тариф на месяц или месяц/квартал? Нужен ли пробный период? Цены можно оставить в `plans` и поменять позже.
4. **Юридический статус** для реальной оплаты (самозанятый/ИП) — нужен только к этапу 3.
