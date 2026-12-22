-- مركز إدارة التطبيقات — المرحلة الأولى
-- الوصول لصاحب التطبيقات فقط عبر الدالة الموجودة public.is_app_owner()

create table public.hub_apps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  name_en text check (length(name_en) <= 120),
  description text check (length(description) <= 2000),
  category text check (length(category) <= 60),
  status text not null default 'dev' check (status in ('idea','dev','live','maintenance','stopped')),
  version text check (length(version) <= 40),
  icon_url text check (icon_url ~* '^https://'),
  notes text check (length(notes) <= 10000),
  -- بنود الاكتمال التي لا تنطبق على هذا التطبيق (مثل: database)
  not_needed text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.hub_sources (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.hub_apps(id) on delete cascade,
  kind text not null check (length(btrim(kind)) between 1 and 60),
  title text not null check (length(btrim(title)) between 1 and 160),
  url text check (url ~* '^https?://'),
  account text check (length(account) <= 160),
  notes text check (length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hub_sources_app_idx on public.hub_sources(app_id);

create table public.hub_shots (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.hub_apps(id) on delete cascade,
  path text not null unique,
  caption text check (length(caption) <= 300),
  category text not null default 'app' check (length(category) <= 60),
  created_at timestamptz not null default now()
);
create index hub_shots_app_idx on public.hub_shots(app_id);

create function public.hub_touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke execute on function public.hub_touch() from public, anon, authenticated;

create trigger hub_apps_touch before update on public.hub_apps
  for each row execute function public.hub_touch();
create trigger hub_sources_touch before update on public.hub_sources
  for each row execute function public.hub_touch();

alter table public.hub_apps enable row level security;
alter table public.hub_sources enable row level security;
alter table public.hub_shots enable row level security;

revoke all on public.hub_apps, public.hub_sources, public.hub_shots from anon, authenticated;
grant select, insert, update, delete on public.hub_apps, public.hub_sources, public.hub_shots to authenticated;

create policy hub_apps_owner on public.hub_apps for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));
create policy hub_sources_owner on public.hub_sources for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));
create policy hub_shots_owner on public.hub_shots for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hub-shots','hub-shots',false,10485760,array['image/png','image/jpeg','image/webp','image/gif']);

create policy hub_shots_files_read on storage.objects for select to authenticated
  using (bucket_id = 'hub-shots' and (select public.is_app_owner()));
create policy hub_shots_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'hub-shots' and (select public.is_app_owner()));
create policy hub_shots_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'hub-shots' and (select public.is_app_owner()));
