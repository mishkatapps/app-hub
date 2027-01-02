-- ترتيب البطاقات حسب رغبة المستخدم. يمكن تكراره.
alter table public.hub_apps add column if not exists position integer;
notify pgrst, 'reload schema';
