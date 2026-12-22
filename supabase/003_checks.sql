-- مركز إدارة التطبيقات — المرحلة الثالثة: فحص الروابط وآخر تعديل على GitHub
-- يحتاج الامتدادين pg_net و pg_cron

create table public.hub_checks (
  source_id uuid primary key references public.hub_sources(id) on delete cascade,
  url text not null,                -- الرابط الذي فُحص؛ إن تغيّر المصدر تُهمل النتيجة
  ok boolean,                       -- null: لم يُعرف (مثل مستودع خاص)
  status int,
  error text,
  fails int not null default 0,     -- مرات الفشل المتتالية
  down_since timestamptz,
  checked_at timestamptz,
  last_commit_at timestamptz,
  last_commit text,
  request_id bigint,
  requested_at timestamptz
);
alter table public.hub_checks enable row level security;
revoke all on public.hub_checks from anon, authenticated;
grant select on public.hub_checks to authenticated;
create policy hub_checks_read on public.hub_checks for select to authenticated using ((select public.is_app_owner()));

-- قراءة الردود التي وصلت. ترجع عدد الفحوص المنتظرة
create function public.hub_check_collect() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; good boolean; entry text; waiting int;
begin
  for r in
    select c.source_id, s.kind, p.id as got, p.status_code, p.timed_out, p.error_msg, p.content
    from public.hub_checks c join public.hub_sources s on s.id = c.source_id
    left join net._http_response p on p.id = c.request_id
    where c.request_id is not null and (p.id is not null or c.requested_at < now() - interval '3 minutes')
    for update of c
  loop
    good := coalesce(r.status_code between 200 and 399, false);
    if r.kind = 'github' then
      entry := split_part(coalesce(r.content, ''), '<entry>', 2);
      update public.hub_checks set
        ok = case when good then true end, status = r.status_code, checked_at = now(), request_id = null, fails = 0, down_since = null,
        error = case when not good then left(coalesce(r.error_msg, 'HTTP ' || r.status_code, 'timeout'), 300) end,
        last_commit_at = coalesce(substring(entry from '<updated>\s*(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)')::timestamptz, last_commit_at),
        last_commit = coalesce(nullif(left(btrim(regexp_replace(
          replace(replace(replace(replace(replace(substring(entry from '<title>([^<]*)</title>'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&amp;', '&'),
          '\s+', ' ', 'g')), 200), ''), last_commit)
      where source_id = r.source_id;
    else
      update public.hub_checks set
        ok = good, status = r.status_code, checked_at = now(), request_id = null,
        fails = case when good then 0 else fails + 1 end,
        down_since = case when not good then coalesce(down_since, now()) end,
        error = case when not good then left(coalesce(r.error_msg, 'HTTP ' || r.status_code, 'timeout'), 300) end
      where source_id = r.source_id;
    end if;
  end loop;
  select count(*) into waiting from public.hub_checks where request_id is not null;
  return waiting;
end $$;

-- إرسال الفحوص. only_failed لإعادة فحص ما فشل فقط، حتى لا ينبه خلل عابر
create function public.hub_check_start(only_failed boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare s record; target text; hdr jsonb; req bigint;
begin
  perform public.hub_check_collect();
  for s in
    select x.id, x.kind, x.url from public.hub_sources x left join public.hub_checks c on c.source_id = x.id
    where x.kind in ('live', 'download', 'github') and x.url ~* '^https?://'
      and c.request_id is null and (not only_failed or c.fails > 0)
  loop
    if s.kind = 'github' then
      target := substring(s.url from '(?i)^https?://(?:www\.)?github\.com/([\w.-]+/[\w.-]+)');
      continue when target is null;
      target := 'https://github.com/' || regexp_replace(target, '\.git$', '') || '/commits.atom';
      hdr := '{"User-Agent": "Mozilla/5.0 (compatible; link-check)"}';
    else
      target := s.url;
      -- أول بايت يكفي: لا داعي لتنزيل الصفحة أو الملف كاملًا
      hdr := '{"User-Agent": "Mozilla/5.0 (compatible; link-check)", "Range": "bytes=0-0"}';
    end if;
    begin
      req := net.http_get(url := target, headers := hdr, timeout_milliseconds := 20000);
    exception when others then continue;   -- رابط غير صالح لا يوقف فحص الباقي
    end;
    insert into public.hub_checks as c (source_id, url, request_id, requested_at) values (s.id, s.url, req, now())
    on conflict (source_id) do update set request_id = excluded.request_id, requested_at = excluded.requested_at, url = excluded.url,
      fails = case when c.url = excluded.url then c.fails else 0 end,
      down_since = case when c.url = excluded.url then c.down_since end,
      ok = case when c.url = excluded.url then c.ok end,
      checked_at = case when c.url = excluded.url then c.checked_at end,
      last_commit_at = case when c.url = excluded.url then c.last_commit_at end,
      last_commit = case when c.url = excluded.url then c.last_commit end;
  end loop;
  return (select count(*) from public.hub_checks where request_id is not null);
end $$;

-- زر «افحص الآن»: start لبدء الفحص، وبدونه لمتابعة النتيجة
create function public.hub_check(start boolean) returns int
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_app_owner() then raise exception 'permission denied' using errcode = '42501'; end if;
  if start then return public.hub_check_start(false); end if;
  return public.hub_check_collect();
end $$;

revoke all on function public.hub_check_collect(), public.hub_check_start(boolean), public.hub_check(boolean) from public, anon, authenticated;
grant execute on function public.hub_check(boolean) to authenticated;

-- يوميًا (UTC): فحص الكل، ثم إعادة فحص ما فشل، ثم قراءة النتيجة
select cron.schedule('hub-check-all', '17 4 * * *', 'select public.hub_check_start(false)');
select cron.schedule('hub-check-retry', '22 4 * * *', 'select public.hub_check_start(true)');
select cron.schedule('hub-check-collect', '27 4 * * *', 'select public.hub_check_collect()');
