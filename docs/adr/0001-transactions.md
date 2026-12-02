# ADR 0001 — Transactions and the unit of work

**Status:** accepted (Phase 1, T1.5)

**Context.** The session dependency used to commit in its teardown. Since FastAPI 0.118 the teardown of a `yield` dependency runs *after* the response is sent, so a failed commit was invisible to the client (a `201` for data that was never saved). Repositories and routers also committed in random places.

**Decision.**
- `SessionDep` is `Depends(get_session, scope="function")`: the commit runs before the response is built; any commit error becomes a 5xx with a `request_id`.
- One request = one transaction. Repositories only `flush`; routers never commit.
- A service commits explicitly only where it must persist state *before* raising an error (failed-login counters, lockouts) — the dependency would roll the transaction back otherwise.
- Unhandled `IntegrityError` becomes `409` in the global handler; services still pre-check uniqueness to return a friendly message.

**Consequences.** Tests assert that a failing commit reaches the client (`tests/test_errors_and_uow.py`). Background tasks must not use the request session.
