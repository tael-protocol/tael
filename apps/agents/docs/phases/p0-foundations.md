# P0 — Foundations

**Goal:** a multi-tenant skeleton that cannot leak between tenants.

## Why first

Retrofitting multi-tenancy is the single most expensive mistake available here.
Every table, every query, every cache key assumes it. Do it before there is any
data to migrate.

## Scope

**In**
- `workspace` (the tenant), `member`, `api_key`
- Dashboard auth + session
- Migration tooling
- **Postgres RLS on every table**

**Out** — anything that produces or reads content. No ingestion, no retrieval,
no LLM calls.

## Approach

Shared schema, `workspace_id` on every row, RLS enforced at the database.

```sql
alter table chunk enable row level security;
create policy tenant_isolation on chunk
  using (workspace_id = current_setting('app.workspace_id')::uuid);
```

Every request opens a connection that sets `app.workspace_id` once. A forgotten
`WHERE workspace_id = ...` then returns zero rows instead of another tenant's
data. Application-level scoping is the convention; RLS is the guarantee.

Three key types from the start — they have very different blast radii:

| Key | Used by | Can |
| --- | --- | --- |
| public | widget in a browser | ask, scoped to a domain allowlist |
| server | customer's backend | ask, manage content |
| agent | AI agents over HTTP | ask, file tickets (rate limited) |

## Done when

Two workspaces exist, each with data, and a query run under one cannot see the
other's rows **even with the tenant filter deliberately removed from the SQL**.
Write that as a test — it's the only proof that matters.

## Watch out

- RLS does not apply to the table owner by default. The app must connect as a
  role that is subject to it.
- Connection poolers reuse sessions. `app.workspace_id` must be set per
  checkout, not per connection, or requests inherit the previous tenant.
- Background jobs need the same treatment. They're the usual leak path.
