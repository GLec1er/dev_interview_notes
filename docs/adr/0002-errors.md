# ADR 0002 — Error model

**Status:** accepted (Phase 1, T1.5)

**Decision.** Services raise `DomainError` subclasses from `app/core/errors.py` (`NotFoundError` 404, `ConflictError` 409, `ForbiddenError` 403, `DomainValidationError` 400). Routers do not catch exceptions. `register_exception_handlers` turns every error into `{detail, code, request_id}`: domain errors by status, `IntegrityError` → 409, database *data* errors (SQLSTATE class 22) → 422, request validation → 422 without echoing input values, `RateLimitExceeded` → 429, everything else → 500 with the stack trace logged exactly once.

**Consequences.** Broad `except Exception` went from 138 to 9 occurrences (readiness probe, mail sending, logging-safe spots). `schemathesis` fuzzes every operation and must see no 5xx (`tests/test_schemathesis.py`). A new route must be listed in the RBAC matrix test.
