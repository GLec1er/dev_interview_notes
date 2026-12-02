# ADR 0003 — Authentication and roles

**Status:** accepted (Phase 1, T1.4A / T1.6)

**Decision.**
- Passwords: `pwdlib` with argon2id for new hashes; bcrypt `$2b$` hashes keep verifying and are re-hashed on successful login. Passwords are limited to 72 UTF-8 bytes.
- Tokens: PyJWT, HS256 only (`algorithms=["HS256"]`), UTC `exp`/`iat`, `iss`, `aud`, `jti`, `type`; `exp, iat, type, iss, aud, jti` are required on decode. `token_version` revokes all tokens.
- `role` is the single source of rights (`ADMIN ⊇ USER`); `is_admin` is a derived property. The legacy `users.is_admin` column is kept in sync for one release (expand) and dropped by a later migration (contract).
- Access checks are dependencies (`require_access`), not decorators; every admin mutation is appended to `admin_audit_log`.
- `questions.user_id`/`answers.user_id` became `created_by` (`ON DELETE SET NULL`): authorship is for audit only and never affects visibility.

**Consequences.** Tokens issued before the upgrade (no `iss`/`aud`/`jti`) are rejected: users sign in again once.
