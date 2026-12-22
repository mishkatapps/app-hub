-- مركز إدارة التطبيقات — المرحلة الرابعة: خطوات إنشاء التطبيق الجديد
-- app_id فارغ: خطوة في القالب. عند إنشاء تطبيق تُنسخ خطوات القالب إليه

create table public.hub_steps (
  id uuid primary key default gen_random_uuid(),
  app_id uuid references public.hub_apps(id) on delete cascade,
  phase text not null check (length(btrim(phase)) between 1 and 60),
  title text not null check (length(btrim(title)) between 1 and 200),
  details text check (length(details) <= 4000),
  position double precision not null default 0,
  auto text check (auto in ('github','live','database','account','guide','shots')),  -- تكتمل تلقائيًا عند تسجيل هذا البيان
  status text not null default 'open' check (status in ('open','done','skipped')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hub_steps_app_idx on public.hub_steps(app_id);
create trigger hub_steps_done before insert or update on public.hub_steps for each row execute function public.hub_task_done();
create trigger hub_steps_touch before update on public.hub_steps for each row execute function public.hub_touch();

alter table public.hub_steps enable row level security;
revoke all on public.hub_steps from anon, authenticated;
grant select, insert, update, delete on public.hub_steps to authenticated;
create policy hub_steps_owner on public.hub_steps for all to authenticated
  using ((select public.is_app_owner())) with check ((select public.is_app_owner()));

insert into public.hub_steps (phase, title, details, auto, position)
select phase, title, details, auto, row_number() over () * 10 from (values
  ('الفكرة', 'اكتب الفكرة في جملة واحدة', 'من سيستخدم التطبيق، وأي مشكلة يحلها له؟ اكتبها في وصف التطبيق.', null),
  ('الفكرة', 'حدد وظائف النسخة الأولى', 'من 3 إلى 5 وظائف فقط. سجّل الباقي كمهام لوقت لاحق.', null),
  ('الفكرة', 'حدد لمن التطبيق', 'لك وحدك، أم مجاني للناس، أم للبيع؟ هذا يحدد الدخول والحماية. لو أردت نسخة خاصة وأخرى للبيع، فافصل بياناتهما من البداية.', null),
  ('التجهيز', 'أنشئ مستودع GitHub وسجّله', 'كود المستودع العام يراه الجميع. لا تضع فيه كلمات سر أو بيانات فعلية.', 'github'),
  ('التجهيز', 'جهّز مكان البيانات وسجّله', 'يمكن استخدام مشروع Supabase موجود مع بادئة خاصة لأسماء جداول التطبيق. لو كان التطبيق لا يحفظ بيانات، اختر «لا ينطبق».', 'database'),
  ('التجهيز', 'سجّل الحساب المرتبط', 'البريد أو اسم المستخدم الذي يملك المستودع والقاعدة، حتى تعرف من أين تدخل بعد سنة.', 'account'),
  ('التجهيز', 'اختر الاسم والأيقونة', 'أضف رابط الأيقونة من «تعديل» في صفحة التطبيق.', null),
  ('البناء', 'ابنِ النسخة الأولى', 'ابدأ بالوظيفة الأهم وجرّبها قبل الانتقال إلى التالية.', null),
  ('البناء', 'جرّبه على الهاتف والكمبيوتر', 'راجع العربية واتجاه الصفحة والوضع الداكن، وماذا يحدث عند انقطاع الإنترنت.', null),
  ('البناء', 'استخدمه بنفسك عدة أيام', 'سجّل كل مشكلة في «المهام والأعطال» وأصلح العاجل قبل النشر.', null),
  ('الحماية', 'تأكد من حماية الجداول', 'فعّل سياسات RLS على كل جدول، ثم ادخل بحساب آخر وتأكد أنه لا يرى بيانات غيره.', null),
  ('الحماية', 'تأكد أن الكود خالٍ من الأسرار', 'لا مفاتيح خدمة ولا كلمات سر، حتى في الملفات القديمة داخل المستودع.', null),
  ('الحماية', 'اكتب سياسة الخصوصية ووسيلة التواصل', 'مطلوبة إذا كان التطبيق يحفظ بيانات أشخاص آخرين.', null),
  ('النشر', 'انشر التطبيق وسجّل رابطه', 'بعد التسجيل يبدأ الفحص اليومي للرابط تلقائيًا.', 'live'),
  ('النشر', 'افتحه من جهاز وحساب آخرين', 'جرّب الدخول والحفظ كأنك مستخدم جديد.', null),
  ('النشر', 'اختبر وصول التحديثات', 'انشر تعديلًا صغيرًا، وتأكد أنه يظهر لمن فتح التطبيق من قبل.', null),
  ('النشر', 'أضفه إلى موقع مشكاة', 'صفحة التعريف، والسعر وطريقة التفعيل إن كان للبيع.', null),
  ('التشغيل', 'تأكد من النسخ الاحتياطي', 'قواعد Supabase المسجلة في مستودع النسخ تُنسخ يوميًا. لو استخدمت قاعدة جديدة فأضفها إليه.', null),
  ('التشغيل', 'اكتب دليل التشغيل', 'خطوات النشر والاستعادة على الأقل.', 'guide'),
  ('التشغيل', 'أضف لقطات الشاشة', 'شاشات التطبيق وأماكن الملفات والإعدادات.', 'shots'),
  ('التشغيل', 'سجّل أول إصدار', 'من «سجل التعديلات»، وغيّر حالة التطبيق إلى «يعمل».', null)
) v(phase, title, details, auto);
