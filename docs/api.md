# API Reference

The API prefix defaults to `/api/v1` (paths below are relative to it). FastAPI generates the authoritative OpenAPI schema at `/openapi.json`; interactive documentation lives at `/docs` and `/redoc` and is **disabled when `ENVIRONMENT=production`**.

The table below is generated from the real routes by `scripts/gen_api_docs.py` and verified by the test suite (`tests/test_docs.py`) — do not edit it by hand. Regenerate with:

```bash
poetry run python scripts/gen_api_docs.py
```

Access levels: **Public** — no authentication; **Authenticated** — a valid access cookie or Bearer token; **Admin** — role `admin` (every admin mutation is written to `admin_audit_log`).

## Endpoints

<!-- endpoints:start -->
| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/home/` | Public | get_home |
| `POST` | `/questions/` | Admin | Создание нового вопроса - таблица Question |
| `GET` | `/questions/` | Authenticated | Получение списка вопросов с фильтрацией, сортировкой и пагинацией |
| `GET` | `/questions/by-slug/{slug}` | Authenticated | Карточка вопроса по slug: вопрос, опубликованные ответы, категория, next/prev |
| `GET` | `/questions/{question_id}` | Authenticated | Получение вопроса по ID |
| `PUT` | `/questions/{question_id}` | Admin | Обновление вопроса по ID |
| `DELETE` | `/questions/{question_id}` | Admin | Удаление вопроса по ID |
| `POST` | `/questions/{question_id}/answers/` | Admin | Создание нового ответа на вопрос |
| `GET` | `/questions/{question_id}/answers/` | Authenticated | Получение всех ответов на вопрос |
| `GET` | `/questions/{question_id}/answers/{answer_id}` | Authenticated | Получение ответа по ID |
| `PUT` | `/questions/{question_id}/answers/{answer_id}` | Admin | Обновление ответа по ID |
| `DELETE` | `/questions/{question_id}/answers/{answer_id}` | Admin | Удаление ответа по ID |
| `POST` | `/questions/categories/` | Admin | Создание новой категории |
| `GET` | `/questions/categories/` | Authenticated | Получение списка категорий с пагинацией |
| `GET` | `/questions/categories/{category_id}` | Authenticated | Получение категории по ID |
| `PUT` | `/questions/categories/{category_id}` | Admin | Обновление категории по ID |
| `DELETE` | `/questions/categories/{category_id}` | Admin | Удаление категории по ID |
| `POST` | `/companies/` | Admin | Создание новой компании |
| `GET` | `/companies/` | Authenticated | Получение списка компаний с пагинацией |
| `GET` | `/companies/with-questions` | Authenticated | Получение списка компаний с информацией о количестве вопросов |
| `GET` | `/companies/{company_id}` | Authenticated | Получение компании по ID |
| `PATCH` | `/companies/{company_id}` | Admin | Обновление компании |
| `DELETE` | `/companies/{company_id}` | Admin | Удаление компании |
| `GET` | `/companies/{company_id}/questions` | Authenticated | Получение вопросов компании с пагинацией |
| `POST` | `/questions/{question_id}/complete` | Authenticated | Отметить вопрос как выполненный |
| `PUT` | `/questions/{question_id}/mastery` | Authenticated | Степень знания вопроса: passed — прошёл (полный ответ), partial — частично, failed — не прошёл, null — снять отметку. Назначает следующее повторение (next_review_at). Та же оценка до срока ничего не меняет — идемпотентно. hints — сколько подсказок взято: с двумя passed засчитывается как partial. |
| `DELETE` | `/questions/{question_id}/complete` | Authenticated | Снять отметку выполнения с вопроса |
| `GET` | `/questions/{question_id}/is-completed` | Authenticated | Проверить, выполнен ли вопрос пользователем |
| `GET` | `/questions/completion/stats` | Authenticated | Получить статистику выполнения вопросов |
| `GET` | `/questions/completion/stats-by-category` | Authenticated | Получить статистику выполнения вопросов по категориям |
| `POST` | `/questions/{question_id}/favorite` | Authenticated | Добавить вопрос в избранное |
| `DELETE` | `/questions/{question_id}/favorite` | Authenticated | Удалить вопрос из избранного |
| `GET` | `/questions/{question_id}/is-favorited` | Authenticated | Проверить, находится ли вопрос в избранном |
| `GET` | `/questions/favorites/list` | Authenticated | Получить список избранных вопросов пользователя |
| `GET` | `/me/progress` | Authenticated | Степень знания (прошёл/частично/не прошёл) и избранные вопросы (только видимые) |
| `GET` | `/me/notes` | Authenticated | Личные заметки к вопросам (только по видимым вопросам), свежие сверху |
| `PUT` | `/questions/{question_id}/note` | Authenticated | Сохранить личную заметку к вопросу; пустой текст удаляет заметку |
| `GET` | `/questions/{question_id}/history` | Authenticated | История оценок вопроса: каждая засчитанная отметка с баллом ИИ-проверки, если оценка поставлена по её итогам |
| `GET` | `/me/streak` | Authenticated | Цель на день, сколько вопросов оценено сегодня и серия дней (день — по Москве) |
| `GET` | `/me/activity` | Authenticated | Аналитика для профиля: оценки по дням за 26 недель, итоги за всё время и средний балл ИИ-проверок (день — по Москве) |
| `PUT` | `/me/daily-goal` | Authenticated | Поставить цель на день (1..100 вопросов) или убрать её (null) |
| `GET` | `/me/ai-review/status` | Authenticated | Включена ли ИИ-проверка и сколько проверок осталось на сегодня (UTC) |
| `POST` | `/questions/{question_id}/ai-review` | Authenticated | Беспристрастная оценка ответа кандидата моделью (0..10, сильные стороны, пробелы, ошибки, улучшенный ответ). Суточный лимит на пользователя; ответ не сохраняется. hints — сколько подсказок взято: модель видит их текст, балл ограничен 10 / 8 / 6. |
| `POST` | `/ai-reviews/{review_id}/follow-up` | Authenticated | Ответ на уточняющий вопрос интервьюера после ИИ-проверки: оценка ответа, итоговый балл вопроса и, возможно, ещё одно уточнение (не больше двух). Суточный лимит не расходует; answer=null — «не знаю», 0 баллов без вызова ИИ. |
| `GET` | `/admin/ai-settings` | Admin | Настройки ИИ-проверки и расходы (ключ не отдаётся, только последние символы) |
| `PUT` | `/admin/ai-settings` | Admin | Изменить настройки ИИ-проверки. Неотправленное поле не меняется, null — «как в .env». Ключ хранится зашифрованным. |
| `POST` | `/admin/ai-settings/test` | Admin | Проверить ключ и модель коротким запросом к провайдеру (лимиты не расходует) |
| `GET` | `/me/access` | Authenticated | Платные функции, доступные пользователю, лимиты и текущая подписка. Фронтенд показывает разделы по `features`. |
| `GET` | `/billing/plans` | Authenticated | Тарифы. Пустой список, пока оформить подписку нельзя (раздел скрыт) |
| `POST` | `/billing/checkout` | Authenticated | Выставить счёт за тариф. Ответ содержит `confirmation_url` — туда нужно отправить пользователя. Повторный вызов в течение часа возвращает тот же незавершённый счёт. |
| `GET` | `/billing/payments` | Authenticated | Последние 50 платежей пользователя |
| `GET` | `/billing/payments/{payment_id}` | Authenticated | Статус своего платежа (страница возврата после оплаты) |
| `POST` | `/billing/payments/{payment_id}/mock-complete` | Authenticated | Только при PAYMENTS_PROVIDER=mock: завершить свой платёж на странице-заглушке так, как это сделал бы платёжный провайдер. |
| `POST` | `/billing/subscription/cancel` | Authenticated | Не продлевать подписку: доступ сохраняется до конца оплаченного периода |
| `POST` | `/billing/subscription/resume` | Authenticated | Вернуть продление подписки, отменённое ранее |
| `GET` | `/admin/billing/subscriptions` | Admin | Подписки, новые сверху |
| `POST` | `/admin/billing/subscriptions` | Admin | Выдать подписку вручную (без оплаты) или продлить действующую на `days` дней |
| `POST` | `/admin/billing/subscriptions/{subscription_id}/revoke` | Admin | Отозвать подписку: доступ пропадает сразу |
| `GET` | `/admin/billing/payments` | Admin | Платежи, новые сверху |
| `GET` | `/admin/billing/plans` | Admin | Все тарифы, включая выключенные |
| `PATCH` | `/admin/billing/plans/{plan_code}` | Admin | Изменить название, описание, цену или видимость тарифа |
| `GET` | `/admin/feature-access` | Admin | Кто видит платные разделы: off, admin, paid или all |
| `PUT` | `/admin/feature-access` | Admin | Сменить режим доступа к разделу «Вакансии»: off — выключен, admin — только админ, paid — по подписке, all — всем вошедшим |
| `GET` | `/jobs` | Authenticated | Лента вакансий, собранных на сервере. По умолчанию — открытые, без скрытых, по убыванию score. `match` — совпадение с основным резюме. |
| `GET` | `/jobs/meta` | Authenticated | Компании и валюты для фильтров, число открытых вакансий, время последнего сбора |
| `GET` | `/jobs/profile` | Authenticated | Ответы подбора: страны и регионы, формат, направления. `onboarded=false` — пользователь ещё не проходил знакомство с разделом |
| `PUT` | `/jobs/profile` | Authenticated | Сохранить ответы подбора; лента применяет их при `personal=true`. Пустые ответы — «просто покажите вакансии» |
| `GET` | `/jobs/postings/{posting_id}` | Authenticated | Вакансия целиком: описание, сигналы визы и релокации, совпадение с каждым резюме |
| `GET` | `/jobs/postings/{posting_id}/prepare` | Authenticated | Подготовка отклика: требования против резюме (по умолчанию — лучшая версия), условия найма для кандидата из РФ, совет, черновик письма, правки резюме, план собеседования и ссылки на вопросы InterviewBox |
| `POST` | `/jobs/postings/{posting_id}/letter-ai` | Authenticated | Письмо работодателю от ИИ по вакансии и версии резюме. Ключ и модель — из «ИИ-проверки»; свой дневной лимит jobs.ai.daily. Письмо не сохраняется: сохраните его в отклик через PATCH /jobs/applications/{id} |
| `POST` | `/jobs/postings/{posting_id}/hide` | Authenticated | Скрыть вакансию из ленты |
| `DELETE` | `/jobs/postings/{posting_id}/hide` | Authenticated | Вернуть скрытую вакансию в ленту |
| `GET` | `/jobs/resumes` | Authenticated | Версии резюме; основная — первой |
| `POST` | `/jobs/resumes` | Authenticated | Добавить версию резюме (текст). Первая версия становится основной |
| `POST` | `/jobs/resumes/import` | Authenticated | Текст резюме из PDF (до 5 МБ и 10 страниц). Ничего не сохраняет: проверьте текст и сохраните версию через POST /jobs/resumes |
| `PATCH` | `/jobs/resumes/{resume_id}` | Authenticated | Изменить название или текст, сделать основной |
| `DELETE` | `/jobs/resumes/{resume_id}` | Authenticated | Удалить версию резюме. Если она была основной, основной станет последняя изменённая |
| `GET` | `/jobs/applications` | Authenticated | Трекер откликов (без очереди). active — в работе, closed — отказ и завершённые |
| `POST` | `/jobs/applications` | Authenticated | Добавить вакансию в трекер или очередь: из ленты (`posting_id`) или с другого сайта (`url`, `company`, `title`). Очередь ограничена дневным лимитом |
| `PATCH` | `/jobs/applications/{application_id}` | Authenticated | Этап, даты, заметки, версия резюме. Смена этапа пишется в историю |
| `DELETE` | `/jobs/applications/{application_id}` | Authenticated | Удалить запись из трекера или очереди |
| `GET` | `/jobs/funnel` | Authenticated | Воронка откликов: сколько отправленных дошли до скрининга, собеседования и оффера. Фильтры — страна, источник (площадка или сайт), версия резюме |
| `GET` | `/jobs/searches` | Authenticated | Сохранённые поиски ленты |
| `POST` | `/jobs/searches` | Authenticated | Сохранить фильтры ленты под названием (до 20) |
| `DELETE` | `/jobs/searches/{search_id}` | Authenticated | Удалить сохранённый поиск. Если по нему шла автоочередь, она возьмёт всю ленту |
| `GET` | `/jobs/queue` | Authenticated | Очередь откликов: вакансии, отобранные для отправки, и дневной лимит |
| `POST` | `/jobs/queue/fill` | Authenticated | Добрать в очередь лучшие вакансии по фильтрам ленты до дневного лимита |
| `GET` | `/jobs/preferences` | Authenticated | Автоочередь: раз в день сервер добирает очередь по выбранному поиску |
| `PUT` | `/jobs/preferences` | Authenticated | Включить или выключить автоочередь и выбрать сохранённый поиск (пусто — вся лента) |
| `GET` | `/admin/jobs` | Admin | Сбор вакансий: источники, расписание, последние запуски |
| `GET` | `/admin/jobs/sources` | Admin | Источники вакансий. Сначала — с ошибкой последней проверки |
| `POST` | `/admin/jobs/sources` | Admin | Добавить компанию: площадка и идентификатор из адреса страницы вакансий |
| `PATCH` | `/admin/jobs/sources/{source_id}` | Admin | Включить/выключить источник, поправить площадку, идентификатор, название |
| `POST` | `/admin/jobs/runs` | Admin | Запустить сбор (все включённые источники или выбранные). Сбор выполняет сервис jobs-worker в течение минуты; повторный запрос вернёт ещё не начатый запуск |
| `GET` | `/admin/jobs/runs/{run_id}` | Admin | Запуск сбора: статус и статистика |
| `GET` | `/companies/{company_id}/mock-interviews/preview` | Authenticated | Состав собеседования по грейду до старта: свои вопросы компании и похожие |
| `POST` | `/companies/{company_id}/mock-interviews` | Authenticated | Начать собеседование «как в компании на грейд»: сервер подбирает вопросы (свои вопросы компании, при нехватке — похожие из банка) и лимиты времени |
| `GET` | `/companies/{company_id}/mock-interviews` | Authenticated | История собеседований пользователя по компании (последние 20) |
| `GET` | `/mock-interviews/{interview_id}` | Authenticated | Собеседование: план вопросов, лимиты времени и итоги по вопросам |
| `PUT` | `/mock-interviews/{interview_id}/questions/{question_id}` | Authenticated | Итог по вопросу: проверка ИИ (балл сервер считает сам), балл конструктора или самооценка, время на ответ. Текст ответа не передаётся и не хранится. |
| `POST` | `/mock-interviews/{interview_id}/extend` | Authenticated | «Ещё 10 минут» к общему лимиту времени (не больше 30 минут сверху) |
| `POST` | `/mock-interviews/{interview_id}/finish` | Authenticated | Завершить собеседование и получить отчёт |
| `GET` | `/mock-interviews/{interview_id}/report` | Authenticated | Отчёт: вердикт по грейду, средний итог, слабые темы, что повторить, время |
| `GET` | `/roadmaps/` | Public | Получить список всех активных дорожных карт |
| `GET` | `/roadmaps/professions` | Public | Получить список всех профессий |
| `GET` | `/roadmaps/profession/{profession}` | Public | Получить дорожные карты по профессии |
| `GET` | `/roadmaps/{roadmap_slug}` | Public | Получить дорожную карту по slug |
| `GET` | `/roadmaps/{roadmap_slug}/detail` | Public | Получить детали дорожной карты с вопросами по slug |
| `POST` | `/roadmaps/` | Admin | Создать новую дорожную карту (только для админа) |
| `PUT` | `/roadmaps/{roadmap_id}` | Admin | Обновить дорожную карту (только для админа) |
| `DELETE` | `/roadmaps/{roadmap_id}` | Admin | Удалить дорожную карту (только для админа) |
| `POST` | `/roadmaps/{roadmap_id}/items` | Admin | Добавить элемент в дорожную карту (только для админа) |
| `PUT` | `/roadmaps/items/{item_id}` | Admin | Обновить элемент дорожной карты (только для админа) |
| `DELETE` | `/roadmaps/items/{item_id}` | Admin | Удалить элемент дорожной карты (только для админа) |
| `GET` | `/me/sd-progress/{chapter}` | Authenticated | Сохранённое состояние главы симулятора; state = null, если глава не начата |
| `PUT` | `/me/sd-progress/{chapter}` | Authenticated | Сохранить состояние главы симулятора (до 64 КБ JSON), перезаписывает прежнее |
| `POST` | `/auth/register` | Public | Создает новый аккаунт пользователя с валидацией данных |
| `POST` | `/auth/login` | Public | Проверяет учетные данные и выдает токены доступа |
| `POST` | `/auth/refresh` | Public | Выдает новый access токен на основе refresh токена |
| `POST` | `/auth/logout` | Authenticated | Очищает все токены аутентификации |
| `GET` | `/auth/me` | Authenticated | Возвращает информацию о текущем аутентифицированном пользователе |
| `PUT` | `/auth/me` | Authenticated | Обновление доступных полей профиля текущего пользователя |
| `PUT` | `/auth/me/avatar` | Authenticated | JPEG, PNG или WebP до 256 КБ (тип определяется по содержимому). Клиент заранее ужимает фото до 320×320. avatar_url начинает указывать на загруженный файл |
| `DELETE` | `/auth/me/avatar` | Authenticated | Удаляет загруженное фото и очищает avatar_url — показываются инициалы |
| `POST` | `/auth/forgot-password` | Public | Всегда отвечает одинаково; если аккаунт есть, отправляет ссылку для сброса |
| `POST` | `/auth/reset-password` | Public | Сброс пароля по токену из письма |
| `GET` | `/auth/mfa` | Authenticated | Статус 2FA текущего пользователя |
| `POST` | `/auth/mfa/setup` | Authenticated | Выпустить секрет 2FA |
| `POST` | `/auth/mfa/enable` | Authenticated | Подтвердить код и включить 2FA |
| `POST` | `/auth/mfa/disable` | Authenticated | Выключить 2FA (нужен текущий код) |
| `GET` | `/users/` | Admin | Получение списка всех пользователей (только для админа) |
| `GET` | `/users/{user_id}` | Admin | Получение пользователя по ID (только для админа) |
| `GET` | `/users/{user_id}/avatar` | Authenticated | Фото профиля: своё — любому пользователю, чужое — только админу |
| `PUT` | `/users/{user_id}` | Admin | Обновление пользователя по ID (только для админа) |
| `PATCH` | `/users/{user_id}` | Admin | Частичное обновление: меняются только переданные поля (только для админа) |
| `DELETE` | `/users/{user_id}` | Admin | Удаление пользователя по ID (только для админа) |
| `POST` | `/users/feedback` | Authenticated | Отправка отзыва или предложения. Отзыв сохраняется, письмо уходит в фоне: ответ 202 не зависит от доступности SMTP |
| `GET` | `/admin/overview` | Admin | Сводка: пользователи, активность, безопасность и графики за 30 дней |
| `GET` | `/admin/activity` | Admin | Лента действий пользователей (новые сверху) |
| `GET` | `/admin/security-events` | Admin | Журнал событий безопасности |
| `POST` | `/admin/security-events/review` | Admin | Журнал не меняется: у администратора запоминается момент просмотра, и счётчик на «Обзоре» дальше считает только события после него |
| `GET` | `/admin/audit-log` | Admin | Журнал действий администраторов |
| `GET` | `/admin/audit-log/entities` | Admin | Сущности, встречающиеся в журнале действий |
| `GET` | `/admin/feedback` | Admin | Отзывы пользователей |
| `POST` | `/admin/feedback/{feedback_id}/read` | Admin | Отметить отзыв прочитанным |
| `GET` | `/admin/users/{user_id}` | Admin | Карточка пользователя: статистика, сессии, история |
| `POST` | `/admin/users/{user_id}/revoke-sessions` | Admin | Разлогинить пользователя на всех устройствах |
| `POST` | `/admin/users/{user_id}/unlock` | Admin | Снять блокировку после неудачных входов |
| `DELETE` | `/admin/users/{user_id}/mfa` | Admin | Сбросить 2FA другого пользователя (потерян телефон) и отозвать его сессии |
<!-- endpoints:end -->

System routes outside the prefix: `GET /` (welcome payload), `GET /health/live` (liveness, no DB access) and `GET /health/ready` (readiness: `200` when the database answers, `503` with `{"status": "unavailable"}` otherwise).

## Conventions

- Pagination uses `page_number` (1–1 000 000) and `limit` (max 1000).
- Records imported from `content/` carry `"source": "content"`; changing or deleting them returns `409`.
- Every response carries an `X-Request-ID` header; send your own safe value in the request to correlate logs.

## Error format

All errors have the same envelope; `detail` is a string, or a list of `{loc, msg, type}` for `422`:

```json
{ "detail": "Категория со слагом 'python' уже существует", "code": "conflict", "request_id": "3f2a…" }
```

| Status | `code` | Meaning |
| --- | --- | --- |
| 400 | `validation_error` | Business rule violated |
| 401 / 403 | `http_401` / `forbidden` | Not authenticated / role is not enough |
| 404 | `not_found` | Entity does not exist or is hidden from the caller |
| 409 | `conflict` | Duplicate slug, entity in use, content-managed record, self-lockout |
| 422 | `validation_error` | Request body or query failed validation (input values are not echoed) |
| 429 | `rate_limited` | Rate limit exceeded |
| 5xx | `internal_error` | Unexpected failure; the stack trace is only in the server log, correlated by `request_id` |
