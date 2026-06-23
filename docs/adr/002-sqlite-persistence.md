# ADR 002: SQLite persistence strategy

**Status:** Accepted  
**Date:** 2026-06-20

## Context

All jobs, sheets, parts, and audit history must survive restarts and work 100% offline.

## Decisions

1. **Single schema** (`schema.sql`) applied via `user_version` pragma migrations.
2. **Repository pattern** — UI never writes raw SQL.
3. **Browser MVP:** sql.js loaded from `/sql-wasm.wasm`, persisted to IndexedDB via export/import on change (debounced). Full OPFS via wa-sqlite is Phase 1 hardening.
4. **Desktop target:** better-sqlite3 file at user-configurable path (Tauri command).
5. **Backup format:** `.topaznest-backup` — single SQLite file export (Phase 1 hardening).

## Schema versioning

`PRAGMA user_version` tracks migration level. Each migration is idempotent DDL in `migrations.ts`.

## Consequences

- Tests use in-memory sql.js — fast, no browser APIs.
- Browser shows storage banner when IndexedDB unavailable (private mode).
