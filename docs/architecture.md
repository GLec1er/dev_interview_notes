# Architecture

## System overview

Dev Interview Notes is split into a browser client, a REST API, and a PostgreSQL database.

```text
React/Vite browser client
          |
          | JSON over HTTP; cookies included
          v
FastAPI application
          |
          | SQLAlchemy 2 async sessions
          v
PostgreSQL
```

Docker Compose runs the database, a migration job (Alembic + content import), the API, and the frontend as separate services on a private bridge network. The API and the job use the internal database address `db:5432`; the host-facing database port is `5454`. Production (`docker-compose.prod.yml`) adds Caddy for HTTPS and static files and does not publish the database port.

## Backend layers

### Routers

Files under `app/routers/` define HTTP paths, status codes, dependencies, response models, and access checks. Routers stay thin: services are injected with `Annotated[XService, Depends(get_x_service)]` (`app/services/deps.py`) and routers do not catch exceptions — errors become responses in `app/core/errors.py`.

### Services

Files under `app/services/` coordinate use cases such as authentication, question management, favorites, progress tracking, companies, roadmaps, and email delivery. Services are the preferred place for validation that involves more than one repository or entity.

### Repositories

Files under `app/repositories/` encapsulate SQLAlchemy queries and persistence operations. This keeps database access separate from HTTP concerns and makes service logic easier to reason about.

### Schemas

Files under `app/schemas/` contain Pydantic models for request validation, filtering, pagination, and API responses. The API uses UUID identifiers and structured JSON content for questions.

### Models and database

SQLAlchemy models live under `app/db/models/`. The async engine and request-scoped session dependency are defined in `app/db/database.py`. See [ADR 0001](adr/0001-transactions.md): the session dependency has `scope="function"`, so the commit happens before the response is sent and a failed commit is a 5xx; repositories only `flush`.

## Main domain entities

| Entity | Responsibility |
| --- | --- |
| User | Account identity, role, active state, login protection, and profile data |
| Category | Groups questions by subject or technology |
| Question | Main study unit with structured content, difficulty, publication state, company links, and `created_by` (audit only) |
| Answer | Explanation associated with a question |
| Company | Company profile and company-specific question collection |
| Roadmap | Profession-oriented study plan composed of ordered roadmap items |
| QuestionFavorite | User-to-question saved-item relationship |
| QuestionCompletion | User-to-question progress relationship |
| Feedback | User feedback delivered through the email service |
| AdminAuditLog | Who changed what: written for every admin mutation |
| ContentImport | Journal of content imports (git sha, statistics) |

## Request lifecycle

1. The frontend sends a request to the `/api/v1` API prefix.
2. `RequestIdMiddleware` assigns a request id (log context, `X-Request-ID`, access log with duration), `CookieAuthMiddleware` lifts the access cookie into an `Authorization` header, CORS validates the origin.
3. FastAPI resolves dependencies: the database session, the current active user, and `require_access(...)` (role/permission check; admin mutations are audited).
4. The router delegates to a service; the service calls repositories and raises domain errors (`NotFoundError`, `ConflictError`, …) instead of returning `None`/`False` for failures.
5. The session dependency commits before the response is sent (or rolls back on error).
6. Exception handlers produce a uniform JSON error `{detail, code, request_id}`.
7. Pydantic response models serialize the result into JSON.

## Authentication and authorization

Authentication uses two JWTs:

- An access token for short-lived API access.
- A refresh token for issuing a new access token.

Both are stored as HTTP-only cookies. Cookies use `secure=True` in production and `SameSite=Lax` in the current implementation.

Passwords are hashed with argon2id (legacy bcrypt `$2b$` hashes still verify and are upgraded on the next login). JWTs are signed with HS256 and carry `iss`, `aud`, `jti`, `iat`, `exp` and a `type`; `token_version` revokes all tokens of a user.

`role` (`user` < `admin`) is the single source of access rights; `is_admin` is derived from it (see [ADR 0003](adr/0003-auth-and-roles.md)). Admins cannot delete, demote or deactivate themselves, nor remove the last active admin (`409`).

## Migrations and content

Alembic owns schema evolution and builds the schema from an empty database (`alembic upgrade head`; `alembic check` shows no diff — verified by `tests/test_migrations.py`). In production the `migrations` job runs `python -m app.db.init_db` (until the owner confirms the production schema matches, see `docs/audit/phase-1-owner-actions.md`) followed by `python -m app.scripts.import_content --apply`.

Curated content lives in `content/` and is the source of truth for rows marked `source='content'` ([ADR 0004](adr/0004-content-source-of-truth.md), [content.md](content.md)).

## Operational considerations

- Use environment-provided secrets; the defaults in the settings classes are for development only.
- Restrict `CORS_ORIGINS` to trusted frontend origins in production.
- `DEBUG` defaults to false; production start-up fails on debug mode, default or short secrets (`app/core/configs/__init__.py`).
- Run the API behind HTTPS so production cookies are marked secure.
- Configure a real SMTP provider before enabling password recovery or email-based feedback delivery.
- Monitor `/health/live` (process) and `/health/ready` (database); logs are JSON on stdout in production with a `request_id` on every line.
