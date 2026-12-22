-- مركز إدارة التطبيقات — المرحلة الثانية: الصيانة

create table public.hub_tasks (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.hub_apps(id) on delete cascade,
  kind text not null default 'task' check (kind in ('task','bug')),
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 10000),
  priority text not null default 'normal' check (priority in ('urgent','normal','low')),
  status text not null default 'open' check (status in ('open','doing','done')),
  due_on date,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hub_tasks_app_idx on public.hub_tasks(app_id);

create table public.hub_changes (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.hub_apps(id) on delete cascade,
  changed_on date not null default current_date,
  version text check (length(version) <= 40),
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hub_changes_app_idx on public.hub_changes(app_id);

create table public.hub_guides (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.hub_apps(id) on delete cascade,
  section text not null check (length(btrim(section)) between 1 and 60),
  body text not null check (length(btrim(body)) between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hub_guides_app_idx on public.hub_guides(app_id);

-- وقت الإنجاز يُضبط في القاعدة حتى يبقى مطابقًا للحالة
create function public.hub_task_done() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status <> 'done' then new.done_at := null;
  elsif tg_op = 'INSERT' or old.status <> 'done' then new.done_at := now();
  else new.done_at := old.done_at; end if;
  return new;
end $$;
revoke execute on function public.hub_task_done() from public, anon, authenticated;

create trigger hub_tasks_done before insert or update on public.hub_tasks for each row execute function public.hub_task_done();
create trigger hub_tasks_touch before update on public.hub_tasks for each row execute function public.hub_touch();
create trigger hub_changes_touch before update on public.hub_changes for each row execute function public.hub_touch();
create trigger hub_guides_touch before update on public.hub_guides for each row execute function public.hub_touch();

alter table public.hub_tasks enable row level security;
alter table public.hub_changes enable row level security;
alter table public.hub_guides enable row level security;
revoke all on public.hub_tasks, public.hub_changes, public.hub_guides from anon, authenticated;
grant select, insert, update, delete on public.hub_tasks, public.hub_changes, public.hub_guides to authenticated;

create policy hub_tasks_owner on public.hub_tasks for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));
create policy hub_changes_owner on public.hub_changes for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));
create policy hub_guides_owner on public.hub_guides for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));
