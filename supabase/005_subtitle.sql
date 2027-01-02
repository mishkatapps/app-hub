-- سطر ثانٍ يميّز صفحات التطبيق الواحد، ووقت استخدام كل صفحة. يمكن تكراره.
alter table public.hub_apps add column if not exists subtitle text check (length(subtitle) <= 120);
alter table public.hub_apps add column if not exists use_when text check (length(use_when) <= 300);
notify pgrst, 'reload schema';
