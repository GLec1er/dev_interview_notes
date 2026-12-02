# ADR 0004 — `content/` as the source of truth

**Status:** accepted (Phase 1, T1.9)

**Decision.** Curated questions, answers, categories, companies and roadmaps live in `content/*.yaml`. Rows created by the importer carry `source='content'`, a `content_hash` and `imported_at`; the API answers `409` to edits and deletes of such rows and the admin UI shows an "из content/" badge. The importer owns only `source='content'` rows, adopts rows with a matching slug (counted as `adopted`), skips unchanged rows by hash, runs under `pg_advisory_xact_lock`, journals each run in `content_imports`, and renames only through an explicit `renamed_from`. The `migrations` job applies migrations and then `import_content --apply`; `--delete-legacy` is never part of the automatic job.

**Consequences.** Editing curated content = a pull request that CI validates (`--check`, python snippets, every SQL snippet against PostgreSQL). Content created in the admin UI stays editable and is never touched by the importer.
