-- Network Incident Analytics Hub – Supabase schema
-- Run in the Supabase SQL editor (or `supabase db push`) once per project.

create table if not exists public.nia_uploads (
  id            uuid primary key,
  file_name     text not null,
  file_size     bigint,
  uploaded_at   timestamptz not null default now(),
  row_count     integer not null default 0,
  columns       jsonb not null default '[]'::jsonb,   -- every original header, duplicates distinguished
  date_columns  jsonb not null default '[]'::jsonb,
  validation    jsonb,                                -- missing columns, invalid dates, duplicates...
  storage_path  text,                                 -- original file in the incident-files bucket
  uploaded_by   uuid default auth.uid()
);

-- One row per Excel row. `data` holds ALL original columns/values exactly as uploaded,
-- so new columns in future files are supported without schema changes.
create table if not exists public.nia_incidents (
  id          bigint generated always as identity primary key,
  upload_id   uuid not null references public.nia_uploads(id) on delete cascade,
  sheet       text not null,
  row_index   integer not null,
  data        jsonb not null
);
create index if not exists nia_incidents_upload_idx on public.nia_incidents(upload_id);
create index if not exists nia_incidents_incident_no_idx on public.nia_incidents ((data->>'Incident Number'));

create table if not exists public.nia_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Row level security: any signed-in user of the project shares the team dataset.
alter table public.nia_uploads   enable row level security;
alter table public.nia_incidents enable row level security;
alter table public.nia_settings  enable row level security;

drop policy if exists nia_uploads_rw on public.nia_uploads;
create policy nia_uploads_rw on public.nia_uploads for all to authenticated using (true) with check (true);
drop policy if exists nia_incidents_rw on public.nia_incidents;
create policy nia_incidents_rw on public.nia_incidents for all to authenticated using (true) with check (true);
drop policy if exists nia_settings_rw on public.nia_settings;
create policy nia_settings_rw on public.nia_settings for all to authenticated using (true) with check (true);

-- Storage bucket for the original Excel files
insert into storage.buckets (id, name, public) values ('incident-files', 'incident-files', false)
on conflict (id) do nothing;

drop policy if exists nia_files_rw on storage.objects;
create policy nia_files_rw on storage.objects for all to authenticated
  using (bucket_id = 'incident-files') with check (bucket_id = 'incident-files');
