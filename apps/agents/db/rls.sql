-- Row Level Security: the guarantee behind tenant isolation.
--
-- Application code scopes queries by workspace_id as a convention. This is the
-- backstop that makes a forgotten WHERE clause return zero rows instead of
-- another tenant's data.
--
-- Applied after every drizzle-kit migration. Idempotent.

-- ---------------------------------------------------------------------------
-- The application role.
--
-- RLS does NOT apply to the table owner, and BYPASSRLS roles ignore it too.
-- Connecting as the owner (the usual default) silently disables every policy
-- below, which looks identical to working correctly until it doesn't. The app
-- must connect as this role.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'tael_app') then
    create role tael_app login password 'tael_dev_password' nobypassrls;
  end if;
end $$;

grant usage on schema public to tael_app;
grant select, insert, update, delete on all tables in schema public to tael_app;
alter default privileges in schema public
  grant select, insert, update, delete on tables to tael_app;

-- ---------------------------------------------------------------------------
-- current_workspace()
--
-- Reads the per-transaction setting the app sets via `set local`. The `true`
-- argument makes current_setting return NULL instead of raising when unset —
-- so an unscoped connection sees nothing rather than erroring in a way that
-- might get caught and ignored.
-- ---------------------------------------------------------------------------
create or replace function current_workspace() returns uuid as $$
  select nullif(current_setting('app.workspace_id', true), '')::uuid;
$$ language sql stable;

-- ---------------------------------------------------------------------------
-- Policies.
--
-- `using` governs what is visible to select/update/delete.
-- `with check` governs what may be written — without it a tenant could insert
-- a row stamped with someone else's workspace_id.
-- ---------------------------------------------------------------------------

alter table workspace enable row level security;
alter table workspace force row level security;
drop policy if exists workspace_isolation on workspace;
create policy workspace_isolation on workspace
  using (id = current_workspace())
  with check (id = current_workspace());

alter table member enable row level security;
alter table member force row level security;
drop policy if exists member_isolation on member;
create policy member_isolation on member
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table api_key enable row level security;
alter table api_key force row level security;
drop policy if exists api_key_isolation on api_key;
create policy api_key_isolation on api_key
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table source enable row level security;
alter table source force row level security;
drop policy if exists source_isolation on source;
create policy source_isolation on source
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table document enable row level security;
alter table document force row level security;
drop policy if exists document_isolation on document;
create policy document_isolation on document
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

-- chunk carries workspace_id directly rather than joining through document.
-- Denormalised on purpose: RLS runs on every row of every retrieval query, and
-- a join in the policy predicate would be evaluated per candidate row.
alter table chunk enable row level security;
alter table chunk force row level security;
drop policy if exists chunk_isolation on chunk;
create policy chunk_isolation on chunk
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

-- `force` matters: without it the table owner bypasses RLS even when the
-- policies exist. With it, nothing escapes except explicit BYPASSRLS roles.

-- P2 runtime tables.
alter table guidance enable row level security;
alter table guidance force row level security;
drop policy if exists guidance_isolation on guidance;
create policy guidance_isolation on guidance
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table conversation enable row level security;
alter table conversation force row level security;
drop policy if exists conversation_isolation on conversation;
create policy conversation_isolation on conversation
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

-- event is append-only by convention in the application; RLS enforces tenancy.
-- Revoking UPDATE/DELETE at the grant level is the next step, once nothing
-- legitimately needs them.
alter table event enable row level security;
alter table event force row level security;
drop policy if exists event_isolation on event;
create policy event_isolation on event
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table run enable row level security;
alter table run force row level security;
drop policy if exists run_isolation on run;
create policy run_isolation on run
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

-- P5 actions. An action carries the customer's own API credentials, so a
-- cross-tenant read here would hand one workspace another's secrets.
alter table action enable row level security;
alter table action force row level security;
drop policy if exists action_isolation on action;
create policy action_isolation on action
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

-- P6/P7. A ticket carries a customer's bug report and a gap carries the
-- questions their users could not get answered — both are competitively
-- sensitive, and a cross-tenant read would expose one customer's roadmap to
-- another.
alter table ticket enable row level security;
alter table ticket force row level security;
drop policy if exists ticket_isolation on ticket;
create policy ticket_isolation on ticket
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table cluster enable row level security;
alter table cluster force row level security;
drop policy if exists cluster_isolation on cluster;
create policy cluster_isolation on cluster
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());

alter table gap enable row level security;
alter table gap force row level security;
drop policy if exists gap_isolation on gap;
create policy gap_isolation on gap
  using (workspace_id = current_workspace())
  with check (workspace_id = current_workspace());
