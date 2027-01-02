'use strict';
(() => {
  const SB_URL = 'https://uakmtakkctlkjvuityug.supabase.co';
  // مفتاح عام بطبيعته؛ الحماية في سياسات RLS داخل قاعدة البيانات
  const SB_KEY = 'sb_publishable_qHWTZdtAJgTlYMmYuGq2mA_6nE8nX-J';
  const BUCKET = 'hub-shots';
  const MAX_MB = 10;
  const IMG_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

  const STATUS = { live: 'يعمل', dev: 'قيد التطوير', maintenance: 'صيانة', idea: 'فكرة', stopped: 'متوقف' };
  // short: نص زر الفتح السريع في القائمة
  const KINDS = {
    live: { label: 'رابط التشغيل', short: 'تشغيل' },
    github: { label: 'مستودع GitHub', short: 'GitHub' },
    database: { label: 'قاعدة البيانات', short: 'البيانات' },
    drive: { label: 'ملفات Google Drive' },
    sheet: { label: 'جوجل شيت' },
    script: { label: 'Apps Script' },
    admin: { label: 'لوحة الإدارة' },
    download: { label: 'رابط التحميل' },
    video: { label: 'فيديو الشرح' },
    store: { label: 'متجر التطبيقات' },
    hosting: { label: 'الاستضافة والنشر' },
    docs: { label: 'توثيق' },
  };
  const SHOT_CATS = { app: 'شاشات التطبيق', files: 'أماكن الملفات', settings: 'إعدادات وحسابات', error: 'أعطال', other: 'أخرى' };
  const PRIO = { urgent: 'عاجلة', normal: 'عادية', low: 'منخفضة' };
  const TKIND = { bug: 'عطل', task: 'مهمة' };
  const TSTAT = { open: 'مفتوحة', doing: 'جارٍ العمل', done: 'منتهية' };
  const SECTIONS = ['النشر', 'النسخ الاحتياطي', 'الاستعادة', 'الإعداد من الصفر', 'مشاكل معروفة'];
  const TABS = { sources: 'المصادر', plan: 'خطوات الإنشاء', work: 'المهام والأعطال', log: 'سجل التعديلات', guide: 'دليل التشغيل', shots: 'لقطات الشاشة' };
  const CHECKS = {
    github: { short: 'مستودع الكود', text: 'مستودع الكود غير مسجل', add: 'github', ok: s => s.some(x => x.kind === 'github') },
    live: { short: 'رابط التشغيل', text: 'رابط التشغيل أو التحميل غير مسجل', add: 'live', ok: s => s.some(x => ['live', 'download', 'store'].includes(x.kind)) },
    database: { short: 'مكان قاعدة البيانات', text: 'مكان قاعدة البيانات غير مسجل', add: 'database', ok: s => s.some(x => ['database', 'sheet'].includes(x.kind)) },
    account: { short: 'الحساب المرتبط', text: 'الحساب المرتبط غير مسجل', ok: s => s.some(x => x.account) },
    guide: { short: 'دليل التشغيل', text: 'دليل التشغيل فارغ', tab: 'guide', ok: (s, shots, a) => state.guides.some(g => g.app_id === a.id) },
    shots: { short: 'لقطات الشاشة', text: 'لا توجد لقطات شاشة', tab: 'shots', ok: (s, shots) => shots.length > 0 },
  };

  const root = document.getElementById('root');
  const state = { user: null, apps: [], sources: [], shots: [], tasks: [], changes: [], guides: [], steps: [], checks: [], checking: false, showDone: false, q: '', status: '', view: 'list' };
  let sb;

  /* ---------- أدوات ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
    return el;
  }
  // تفضيلات هذا الجهاز فقط؛ قد يمنع المتصفح التخزين
  const recall = k => { try { return localStorage.getItem('hub-' + k); } catch { return null; } };
  const remember = (k, v) => { try { localStorage.setItem('hub-' + k, v); } catch { /* لا يضر */ } };
  state.view = recall('view') === 'cards' ? 'cards' : 'list';
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
  }
  function errText(e) {
    const m = String((e && e.message) || e || '');
    if (/fetch|network/i.test(m)) return 'تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى.';
    if (/jwt|row-level|permission/i.test(m)) return 'انتهت الجلسة أو لا توجد صلاحية. سجّل الدخول مرة أخرى.';
    return 'تعذر إتمام العملية: ' + m;
  }
  async function q(promise) { const { data, error } = await promise; if (error) throw error; return data; }
  const kindLabel = k => (Object.hasOwn(KINDS, k) ? KINDS[k].label : k);
  const isWeb = u => /^https?:\/\//i.test(u || '');
  const isMail = a => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a || '');
  const srcOf = id => state.sources.filter(s => s.app_id === id);
  const shotsOf = id => state.shots.filter(s => s.app_id === id);
  const missing = a => Object.keys(CHECKS).filter(k => !a.not_needed.includes(k) && !CHECKS[k].ok(srcOf(a.id), shotsOf(a.id), a));
  const of = (list, id) => state[list].filter(x => x.app_id === id);
  const today = () => new Date().toLocaleDateString('en-CA');
  const fmtDate = d => new Date(d.length === 10 ? d + 'T12:00' : d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  const isOpen = t => t.status !== 'done';
  const late = t => isOpen(t) && !!t.due_on && t.due_on < today();
  const hot = t => isOpen(t) && (t.kind === 'bug' || t.priority === 'urgent' || late(t));
  const score = t => (late(t) ? 0 : 4) + (t.priority === 'urgent' ? 0 : t.priority === 'normal' ? 1 : 2) + (t.kind === 'bug' ? 0 : 0.5);
  const byUrgency = (a, b) => score(a) - score(b) || (a.due_on || '9').localeCompare(b.due_on || '9');
  const norm = s => String(s || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

  /* ---------- فحص الروابط ---------- */
  // النتيجة تخص الرابط الذي فُحص؛ إن عُدّل المصدر ننتظر فحصًا جديدًا
  const checkOf = s => state.checks.find(c => c.source_id === s.id && c.url === s.url && c.checked_at);
  // فشل واحد قد يكون عابرًا، لذلك لا نعتبره عطلًا إلا بعد فشل ثانٍ
  const isDown = s => { const c = s.kind !== 'github' && checkOf(s); return !!c && c.ok === false && c.fails >= 2; };
  const lastEdit = id => srcOf(id).map(checkOf).map(c => c && c.last_commit_at).filter(Boolean).sort().pop();
  const why = c => (c.status ? `الخطأ ${c.status}` : 'لا يستجيب');
  function checkLine(s) {
    const c = checkOf(s);
    if (!c) return null;
    if (s.kind === 'github') {
      if (c.last_commit_at) return h('div', { class: 'mut' }, 'آخر تعديل: ' + fmtDate(c.last_commit_at), c.last_commit && [' · ', h('bdi', {}, c.last_commit)], c.status === 404 && ' · المستودع لم يعد متاحًا للعامة');
      return h('div', { class: 'mut' }, c.status === 404 ? 'تاريخ آخر تعديل غير متاح لأن المستودع خاص.' : 'تعذرت معرفة آخر تعديل.');
    }
    if (c.ok) return h('div', { class: 'up' }, 'الرابط يعمل');
    return isDown(s) ? h('div', { class: 'over' }, `الرابط متعطل منذ ${fmtDate(c.down_since)} · ${why(c)}`) : h('div', { class: 'miss' }, `لم يفتح في آخر فحص · ${why(c)}`);
  }
  async function runChecks() {
    if (state.checking) return;
    state.checking = true; render();
    let msg;
    try {
      let left = await q(sb.rpc('hub_check', { start: true }));
      for (let i = 0; left > 0 && i < 15; i++) { await new Promise(r => setTimeout(r, 2500)); left = await q(sb.rpc('hub_check', { start: false })); }
      state.checks = await q(sb.from('hub_checks').select('*'));
      const bad = state.sources.filter(s => { const c = s.kind !== 'github' && checkOf(s); return c && c.ok === false; }).length;
      msg = left > 0 ? 'لم يكتمل الفحص بعد. أعد المحاولة بعد دقائق.' : bad ? `انتهى الفحص. روابط لم تفتح: ${bad}` : 'انتهى الفحص، وكل الروابط تعمل.';
    } catch (e) { msg = errText(e); }
    state.checking = false; render(); toast(msg);
  }

  // روابط جوجل تُفتح بالحساب المسجل مع المصدر
  function openUrl(s) {
    try {
      const u = new URL(s.url);
      if (isMail(s.account) && /^(docs|drive|mail|sheets)\.google\.com$/.test(u.hostname)) u.searchParams.set('authuser', s.account);
      return u.href;
    } catch { return s.url; }
  }
  const link = (s, label, cls) => h('a', { class: cls, href: openUrl(s), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${label}: ${s.title} (نافذة جديدة)` }, label);

  function icon(a) {
    const letter = [...a.name.trim()][0] || '؟';
    // أيقونات دائرية خارجها شفاف: تظهر بلا مربع خلفها ولا قص للأركان
    const clear = /\/icons\/survey-(sema|stu|emp)-192\.png$|^https:\/\/esri-usc\.github\.io\/img\/icon-192\.png$|^https:\/\/survey-form-builder\.vercel\.app\/pwa-192x192\.png$/.test(a.icon_url || '');
    const box = h('span', { class: 'ico' + (clear ? ' clear' : ''), 'aria-hidden': 'true' });
    if (a.icon_url) box.append(h('img', { src: a.icon_url + (clear ? '?v=3' : ''), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => box.replaceChildren(letter) }));
    else box.append(letter);
    return box;
  }
  const status = a => h('span', { class: 'st ' + a.status }, STATUS[a.status]);
  // صفحات التطبيق الواحد تحمل الاسم نفسه، ويميّزها السطر الثاني. fullName حيث يظهر الاسم وحده
  const fullName = a => a.name + (a.subtitle ? ' - ' + a.subtitle : '');
  const nameLines = a => [h('span', { class: 'nm' }, a.name), a.subtitle && h('span', { class: 'sub' }, a.subtitle)];
  const whenUse = a => a.use_when && h('p', { class: 'use' }, h('b', {}, 'متى تُستخدم؟ '), a.use_when);

  /* ---------- نوافذ ---------- */
  function dialog(title, fields, onSave, saveLabel = 'حفظ', danger = false) {
    const err = h('p', { class: 'err', role: 'alert' });
    const save = h('button', { class: 'btn ' + (danger ? 'bad' : 'pri'), type: 'submit' }, saveLabel);
    const form = h('form', {}, h('h2', {}, title), fields, err,
      h('div', { class: 'row' }, save, h('button', { class: 'btn', type: 'button', onclick: () => d.close() }, 'إلغاء')));
    const d = h('dialog', { 'aria-label': title }, form);
    form.addEventListener('submit', async e => {
      e.preventDefault(); save.disabled = true; err.textContent = '';
      try { await onSave(Object.fromEntries(new FormData(form))); d.close(); }
      catch (x) { err.textContent = x.userText || errText(x); save.disabled = false; }
    });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
    return d;
  }
  const field = (label, el, hint) => h('label', {}, label, el, hint && h('span', { class: 'hint' }, hint));
  const input = (name, value, o = {}) => h('input', { name, value: value || '', autocomplete: 'off', ...o });
  const area = (name, value, o = {}) => h('textarea', { name, value: value || '', ...o });
  const select = (name, value, opts) => { const s = h('select', { name }, Object.entries(opts).map(([k, v]) => h('option', { value: k }, v))); s.value = value; return s; };
  const blank = v => (String(v || '').trim() || null);

  async function setLogin(a, level) {
    const rec = loginRec(a);
    if (level === 'auto') { if (rec) { await q(sb.from('hub_sources').delete().eq('id', rec.id)); state.sources = state.sources.filter(x => x !== rec); } }
    else if (!rec || rec.title !== GOOGLE[level]) await put('sources', a, rec, rec ? { title: GOOGLE[level] } : { kind: LOGIN, title: GOOGLE[level] });
  }
  function editApp(a) {
    const plan = h('input', { type: 'checkbox', name: 'plan', class: 'cb', checked: true });
    dialog(a ? 'تعديل بيانات التطبيق' : 'إضافة تطبيق', [
      field('اسم التطبيق', input('name', a && a.name, { required: true, maxlength: 120 })),
      // الحقلان موجودان بعد تشغيل 005_subtitle.sql
      state.apps.some(x => 'subtitle' in x) && [field('السطر الثاني', input('subtitle', a && a.subtitle, { maxlength: 120 }), 'اختياري. يميّز صفحات التطبيق الواحد، مثل: استبيان الطلاب.'),
        field('متى تُستخدم؟', area('use_when', a && a.use_when, { maxlength: 300 }))],
      h('div', { class: 'two' },
        field('الحالة', select('status', a ? a.status : 'idea', STATUS)),
        field('الإصدار', input('version', a && a.version, { maxlength: 40, class: 'ltr', placeholder: '1.0.0' }))),
      h('div', { class: 'two' },
        field('الاسم بالإنجليزية', input('name_en', a && a.name_en, { maxlength: 120, class: 'ltr' })),
        field('التصنيف', input('category', a && a.category, { maxlength: 60, list: 'cats' }))),
      h('datalist', { id: 'cats' }, [...new Set(state.apps.map(x => x.category).filter(Boolean))].map(c => h('option', { value: c }))),
      field('الدخول بحساب جوجل', select('google', a && loginRec(a) ? googleOf(a).level : 'auto', { auto: 'تلقائي' + (a ? ` (${GOOGLE[loginAuto(a) ? loginAuto(a)[2] : 'none']})` : ''), must: 'نعم، الدخول بحساب جوجل', part: 'اختياري', none: 'لا' })),
      field('الوصف', area('description', a && a.description, { maxlength: 2000 })),
      field('رابط الأيقونة', input('icon_url', a && a.icon_url, { type: 'url', pattern: 'https://.*', class: 'ltr', placeholder: 'https://' }), 'اختياري. رابط صورة يبدأ بـ https'),
      field('ملاحظات', area('notes', a && a.notes, { maxlength: 10000 }), 'لا تكتب كلمات مرور أو مفاتيح سرية. اكتب مكان حفظها فقط.'),
      !a && stepsOf(null).length > 0 && h('label', { class: 'check' }, plan, 'أضف خطوات الإنشاء من القالب'),
    ], async ({ plan: withPlan, google: login, ...v }) => {
      const rec = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)]));
      if (!rec.name) throw { userText: 'اكتب اسم التطبيق.' };
      if (a) { Object.assign(a, await q(sb.from('hub_apps').update(rec).eq('id', a.id).select().single())); await setLogin(a, login); }
      else { const n = await q(sb.from('hub_apps').insert(rec).select().single()); state.apps.push(n); sortApps(); try { await setLogin(n, login); } catch { /* يُضبط لاحقًا من «تعديل» */ } go(`#/app/${n.id}${withPlan ? '/plan' : ''}`);
        // التطبيق حُفظ بالفعل: فشل الخطوات لا يعيد إنشاءه
        if (withPlan) { try { await addPlan(n); } catch (e) { render(); return toast('حُفظ التطبيق، لكن لم تُضف الخطوات. أضفها من «خطوات الإنشاء».'); } }
      }
      sortApps(); render(); toast('تم الحفظ');
    });
  }

  function editSource(app, s, kind) {
    const cur = s ? s.kind : (kind || 'github');
    const known = Object.hasOwn(KINDS, cur);
    const custom = field('اسم النوع الجديد', input('custom', known ? '' : cur, { maxlength: 60 }));
    const sel = select('kind', known ? cur : '__other', { ...Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, v.label])), __other: 'نوع آخر…' });
    const sync = () => { custom.hidden = sel.value !== '__other'; custom.style.display = custom.hidden ? 'none' : ''; };
    sel.addEventListener('change', sync); sync();
    dialog(s ? 'تعديل المصدر' : 'إضافة مصدر', [
      field('النوع', sel), custom,
      field('الاسم', input('title', s && s.title, { maxlength: 160 }), 'مثال: اسم المستودع أو اسم الملف. إن تركته فارغًا نستخدم اسم النوع.'),
      field('الرابط', input('url', s && s.url, { type: 'url', pattern: 'https?://.*', class: 'ltr', placeholder: 'https://' })),
      field('الحساب المرتبط', input('account', s && s.account, { maxlength: 160, class: 'ltr', list: 'accs' }), 'البريد أو اسم المستخدم. ملفات جوجل تُفتح بهذا البريد مباشرة.'),
      h('datalist', { id: 'accs' }, [...new Set(state.sources.map(x => x.account).filter(Boolean))].map(c => h('option', { value: c }))),
      field('ملاحظات', area('notes', s && s.notes, { maxlength: 4000 }), 'لا تكتب كلمات مرور أو مفاتيح سرية.'),
    ], async v => {
      const k = v.kind === '__other' ? blank(v.custom) : v.kind;
      if (!k) throw { userText: 'اكتب اسم النوع الجديد.' };
      const rec = { kind: k, title: blank(v.title) || kindLabel(k), url: blank(v.url), account: blank(v.account), notes: blank(v.notes) };
      if (!rec.url && !rec.notes) throw { userText: 'اكتب الرابط، أو اشرح مكان المصدر في الملاحظات.' };
      if (s) Object.assign(s, await q(sb.from('hub_sources').update(rec).eq('id', s.id).select().single()));
      else state.sources.push(await q(sb.from('hub_sources').insert({ ...rec, app_id: app.id }).select().single()));
      render(); toast('تم الحفظ');
    });
  }

  function confirmDelete(title, text, run) {
    dialog(title, [h('p', {}, text)], async () => { await run(); render(); toast('تم الحذف'); }, 'حذف نهائي', true);
  }
  async function removeFiles(paths) { if (paths.length) await q(sb.storage.from(BUCKET).remove(paths)); }

  function deleteApp(a) {
    const n = srcOf(a.id).length, m = shotsOf(a.id).length, w = of('tasks', a.id).length + of('changes', a.id).length + of('guides', a.id).length;
    confirmDelete(`حذف «${fullName(a)}»؟`, `سيُحذف سجل التطبيق هنا مع مصادره (${n}) وصوره (${m}) وسجلات الصيانة (${w}). المستودعات والملفات الأصلية لن تتأثر.`, async () => {
      await removeFiles(shotsOf(a.id).map(s => s.path));
      await q(sb.from('hub_apps').delete().eq('id', a.id));
      state.apps = state.apps.filter(x => x !== a);
      for (const l of ['sources', 'shots', 'tasks', 'changes', 'guides', 'steps']) state[l] = state[l].filter(x => x.app_id !== a.id);
      go('#/');
    });
  }

  /* ---------- الصيانة ---------- */
  // حفظ موحد: تعديل السجل إن وُجد أو إضافته
  async function put(list, app, rec, data) {
    const t = sb.from('hub_' + list);
    if (rec) Object.assign(rec, await q(t.update(data).eq('id', rec.id).select().single()));
    else state[list].push(await q(t.insert({ ...data, app_id: app.id }).select().single()));
  }
  function drop1(list, rec, title) {
    confirmDelete(title, 'لا يمكن استرجاع السجل بعد حذفه.', async () => { await q(sb.from('hub_' + list).delete().eq('id', rec.id)); state[list] = state[list].filter(x => x !== rec); });
  }
  function editTask(app, t, kind) {
    dialog(t ? 'تعديل' : kind === 'bug' ? 'تسجيل عطل' : 'إضافة مهمة', [
      field('العنوان', input('title', t && t.title, { required: true, maxlength: 200 })),
      h('div', { class: 'two' }, field('النوع', select('kind', t ? t.kind : kind, TKIND)), field('الأولوية', select('priority', t ? t.priority : 'normal', PRIO))),
      h('div', { class: 'two' }, field('الحالة', select('status', t ? t.status : 'open', TSTAT)), field('الموعد النهائي', input('due_on', t && t.due_on, { type: 'date' }), 'اختياري')),
      field('التفاصيل', area('details', t && t.details, { maxlength: 10000 }), 'للعطل: ماذا حدث، وكيف يتكرر، وما الحل.'),
    ], async v => {
      if (!blank(v.title)) throw { userText: 'اكتب العنوان.' };
      await put('tasks', app, t, { ...v, title: blank(v.title), details: blank(v.details), due_on: blank(v.due_on) });
      render(); toast('تم الحفظ');
    });
  }
  async function setTask(t, status, btn) {
    btn.disabled = true;
    try { await put('tasks', null, t, { status }); render(); toast(status === 'done' ? 'تم الإنهاء' : 'تم الحفظ'); }
    catch (e) { toast(errText(e)); btn.disabled = false; }
  }
  function editChange(app, c, from) {
    const bump = h('input', { type: 'checkbox', name: 'bump', class: 'cb' });
    dialog(c ? 'تعديل السجل' : 'تسجيل تعديل', [
      field('ماذا تغيّر؟', input('title', c ? c.title : from && from.title, { required: true, maxlength: 200 })),
      h('div', { class: 'two' }, field('التاريخ', input('changed_on', c ? c.changed_on : today(), { type: 'date', required: true })),
        field('الإصدار', input('version', c && c.version, { maxlength: 40, class: 'ltr', placeholder: app.version || '1.0.0' }))),
      !c && h('label', { class: 'check' }, bump, 'اجعله الإصدار الحالي للتطبيق'),
      field('التفاصيل', area('details', c ? c.details : from && from.details, { maxlength: 10000 })),
    ], async v => {
      const version = blank(v.version);
      if (!blank(v.title)) throw { userText: 'اكتب ماذا تغيّر.' };
      if (v.bump && !version) throw { userText: 'اكتب رقم الإصدار أولًا.' };
      await put('changes', app, c, { title: blank(v.title), changed_on: v.changed_on, version, details: blank(v.details) });
      if (v.bump) {
        try { Object.assign(app, await q(sb.from('hub_apps').update({ version }).eq('id', app.id).select().single())); }
        catch (e) { render(); return toast('سُجل التعديل، لكن لم يتغير رقم إصدار التطبيق. عدّله من «تعديل».'); }
      }
      render(); toast('تم الحفظ');
    });
  }
  function editGuide(app, g, section) {
    dialog(g ? 'تعديل القسم' : 'إضافة قسم إلى الدليل', [
      field('القسم', input('section', g ? g.section : section, { required: true, maxlength: 60, list: 'secs' })),
      h('datalist', { id: 'secs' }, SECTIONS.map(x => h('option', { value: x }))),
      field('الخطوات', area('body', g && g.body, { required: true, maxlength: 20000, rows: 10 }), 'اكتب كل خطوة في سطر. لا تكتب كلمات مرور أو مفاتيح سرية.'),
    ], async v => {
      if (!blank(v.section) || !blank(v.body)) throw { userText: 'اكتب اسم القسم والخطوات.' };
      await put('guides', app, g, { section: blank(v.section), body: v.body.trim() });
      render(); toast('تم الحفظ');
    });
  }
  function taskRow(t, withApp) {
    const app = state.apps.find(a => a.id === t.app_id);
    return h('div', { class: 'src task' + (isOpen(t) ? '' : ' done') },
      h('div', { class: 'grow' },
        h('div', { class: 'row tags' }, h('span', { class: 'tag ' + t.kind }, TKIND[t.kind]), isOpen(t) && t.priority !== 'normal' && h('span', { class: 'tag ' + t.priority }, PRIO[t.priority]),
          t.status === 'doing' && h('span', { class: 'tag doing' }, TSTAT.doing), withApp && app && h('a', { href: `#/app/${app.id}/work` }, fullName(app))),
        h('div', { class: 't' }, t.title),
        isOpen(t) ? t.due_on && h('div', { class: late(t) ? 'over' : 'mut' }, (late(t) ? 'متأخرة منذ ' : 'الموعد: ') + fmtDate(t.due_on)) : t.done_at && h('div', { class: 'mut' }, 'انتهت: ' + fmtDate(t.done_at)),
        t.details && h('p', { class: 'mut' }, t.details)),
      h('div', { class: 'row' },
        t.status === 'open' && h('button', { class: 'btn sm', onclick: e => setTask(t, 'doing', e.target) }, 'بدء العمل'),
        isOpen(t) && h('button', { class: 'btn sm pri', onclick: e => setTask(t, 'done', e.target) }, 'إنهاء'),
        !isOpen(t) && h('button', { class: 'btn sm', onclick: () => editChange(app, null, t) }, 'أضف إلى السجل'),
        !isOpen(t) && h('button', { class: 'btn sm', onclick: e => setTask(t, 'open', e.target) }, 'إعادة فتح'),
        h('button', { class: 'btn sm', onclick: () => editTask(app, t) }, 'تعديل'),
        h('button', { class: 'btn sm bad', onclick: () => drop1('tasks', t, `حذف «${t.title}»؟`) }, 'حذف')));
  }
  function workTab(a) {
    const all = of('tasks', a.id), open = all.filter(isOpen).sort(byUrgency), done = all.filter(t => !isOpen(t)).sort((x, y) => (y.done_at || '').localeCompare(x.done_at || ''));
    return [h('div', { class: 'sh' }, h('h2', {}, 'المهام والأعطال'), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => editTask(a, null, 'bug') }, 'تسجيل عطل'), h('button', { class: 'btn', onclick: () => editTask(a, null, 'task') }, 'إضافة مهمة'))),
      h('div', { class: 'list' }, open.length ? open.map(t => taskRow(t)) : h('div', { class: 'empty' }, 'لا توجد مهام أو أعطال مفتوحة.')),
      done.length > 0 && h('details', { class: 'old', open: state.showDone, ontoggle: e => { state.showDone = e.target.open; } }, h('summary', {}, `المنتهية (${done.length})`), h('div', { class: 'list' }, done.map(t => taskRow(t))))];
  }
  function logTab(a) {
    const list = of('changes', a.id).sort((x, y) => y.changed_on.localeCompare(x.changed_on) || y.created_at.localeCompare(x.created_at));
    return [h('div', { class: 'sh' }, h('h2', {}, 'سجل التعديلات'), h('button', { class: 'btn', onclick: () => editChange(a) }, 'تسجيل تعديل')),
      h('div', { class: 'list' }, list.length ? list.map(c => h('div', { class: 'src' },
        h('div', { class: 'grow' }, h('div', { class: 'k' }, fmtDate(c.changed_on), c.version && [' · الإصدار ', h('bdi', {}, c.version)]), h('div', { class: 't' }, c.title), c.details && h('p', { class: 'mut' }, c.details)),
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => editChange(a, c) }, 'تعديل'), h('button', { class: 'btn sm bad', onclick: () => drop1('changes', c, `حذف «${c.title}»؟`) }, 'حذف'))))
        : h('div', { class: 'empty' }, 'لا توجد تعديلات مسجلة.'))];
  }
  function guideTab(a) {
    const rank = s => (SECTIONS.includes(s) ? SECTIONS.indexOf(s) : 99), list = of('guides', a.id).sort((x, y) => rank(x.section) - rank(y.section));
    const left = SECTIONS.filter(s => !list.some(g => g.section === s));
    return [h('div', { class: 'sh' }, h('h2', {}, 'دليل التشغيل'), h('button', { class: 'btn', onclick: () => editGuide(a) }, 'إضافة قسم')),
      list.map(g => h('article', { class: 'guide' }, h('div', { class: 'sh' }, h('h3', {}, g.section), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => editGuide(a, g) }, 'تعديل'), h('button', { class: 'btn sm bad', onclick: () => drop1('guides', g, `حذف قسم «${g.section}»؟`) }, 'حذف'))),
        h('p', {}, g.body), h('div', { class: 'mut' }, 'آخر تحديث: ' + fmtDate(g.updated_at)))),
      left.length > 0 && h('div', { class: 'row' }, h('span', { class: 'mut' }, 'أقسام لم تُكتب:'), left.map(s => h('button', { class: 'btn sm', onclick: () => editGuide(a, null, s) }, s)))];
  }
  function tasksView() {
    const open = state.tasks.filter(isOpen).sort(byUrgency), f = { '': ['الكل', () => true], hot: ['يحتاج انتباهك', hot], bug: ['أعطال', t => t.kind === 'bug'], doing: ['جارٍ العمل', t => t.status === 'doing'] };
    const bar = h('div', { class: 'filters', role: 'group', 'aria-label': 'تصفية المهام' }), list = h('div', { class: 'list' });
    const fill = k => {
      bar.replaceChildren(...Object.entries(f).map(([x, [l, fn]]) => h('button', { class: 'chip', 'aria-pressed': String(x === k), onclick: () => fill(x) }, l, h('b', {}, open.filter(fn).length))));
      const shown = open.filter(f[k][1]);
      list.replaceChildren(...(shown.length ? shown.map(t => taskRow(t, true)) : [h('div', { class: 'empty' }, 'لا توجد مهام أو أعطال هنا.')]));
    };
    fill('');
    return shell(h('h1', {}, 'الصيانة'), bar, list);
  }

  /* ---------- خطوات الإنشاء ---------- */
  // app_id فارغ يعني خطوة في القالب
  const stepsOf = id => state.steps.filter(x => x.app_id === id).sort((a, b) => a.position - b.position);
  const autoOk = (a, x) => !!x.auto && CHECKS[x.auto].ok(srcOf(a.id), shotsOf(a.id), a);
  const stepOpen = (a, x) => x.status === 'open' && !autoOk(a, x);
  const phasesOf = list => [...new Set(list.map(x => x.phase))].map(p => [p, list.filter(x => x.phase === p)]);
  async function addPlan(a) {
    const rows = stepsOf(null).map(({ phase, title, details, auto, position }) => ({ app_id: a.id, phase, title, details, auto, position }));
    state.steps.push(...await q(sb.from('hub_steps').insert(rows).select()));
  }
  function editStep(app, x, phase) {
    const list = stepsOf(app ? app.id : null);
    dialog(x ? 'تعديل الخطوة' : 'إضافة خطوة', [
      field('الخطوة', input('title', x && x.title, { required: true, maxlength: 200 })),
      field('المرحلة', input('phase', x ? x.phase : phase, { required: true, maxlength: 60, list: 'phases' }), 'اختر مرحلة موجودة أو اكتب مرحلة جديدة.'),
      h('datalist', { id: 'phases' }, phasesOf(list).map(([p]) => h('option', { value: p }))),
      field('التوضيح', area('details', x && x.details, { maxlength: 4000 })),
    ], async v => {
      if (!blank(v.title) || !blank(v.phase)) throw { userText: 'اكتب الخطوة والمرحلة.' };
      const rec = { title: blank(v.title), phase: blank(v.phase), details: blank(v.details) };
      if (!x || x.phase !== rec.phase) {
        const same = list.filter(y => y !== x && y.phase === rec.phase), all = same.length ? same : list;
        rec.position = all.length ? all[all.length - 1].position + (same.length ? 0.01 : 10) : 10;
      }
      await put('steps', app || { id: null }, x, rec);
      render(); toast('تم الحفظ');
    });
  }
  async function act(btn, run, msg) {
    btn.disabled = true;
    try { await run(); render(); if (msg) toast(msg); } catch (e) { toast(errText(e)); btn.disabled = false; }
  }
  // نص جاهز يُلصق في محادثة جديدة لبدء العمل على التطبيق
  function brief(a) {
    const steps = stepsOf(a.id), left = steps.filter(x => stepOpen(a, x)), src = srcOf(a.id);
    return [`أريد العمل على تطبيق «${fullName(a)}»${a.name_en ? ` (${a.name_en})` : ''}.`, a.description && `الوصف: ${a.description}`, a.version && `الإصدار الحالي: ${a.version}`, a.notes && `ملاحظات: ${a.notes}`,
      src.length && 'المصادر:\n' + src.map(s => `- ${kindLabel(s.kind)}: ${[s.title, s.url].filter(Boolean).join(' — ')}`).join('\n'),
      left.length && 'الخطوات الباقية بالترتيب:\n' + left.map(x => `- [${x.phase}] ${x.title}${x.details ? `: ${x.details}` : ''}`).join('\n'),
      'ابدأ بأول خطوة باقية، واشرح لي بالعربية البسيطة، ولا تطلب مني كلمات سر في المحادثة.'].filter(Boolean).join('\n\n');
  }
  function planTab(a) {
    const list = stepsOf(a.id), left = list.filter(x => stepOpen(a, x)), next = left[0];
    if (!list.length) return [h('div', { class: 'sh' }, h('h2', {}, 'خطوات الإنشاء')), h('div', { class: 'list' }, h('div', { class: 'empty' }, h('p', {}, 'لا توجد خطوات لهذا التطبيق.'),
      stepsOf(null).length > 0 && h('button', { class: 'btn', onclick: e => act(e.target, () => addPlan(a), 'تمت إضافة الخطوات') }, 'إضافة الخطوات من القالب')))];
    const set = (x, status) => e => act(e.target, () => put('steps', null, x, { status }));
    return [h('div', { class: 'sh' }, h('h2', {}, 'خطوات الإنشاء'), h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => navigator.clipboard.writeText(brief(a)).then(() => toast('تم النسخ. الصق النص في محادثة جديدة مع Claude.'), () => toast('تعذر النسخ')) }, 'نسخ ملخص لـ Claude'),
        h('button', { class: 'btn', onclick: () => editStep(a, null, next && next.phase) }, 'إضافة خطوة'))),
      h('div', { class: 'prog' }, h('progress', { value: list.length - left.length, max: list.length, 'aria-label': 'نسبة الإنجاز' }), h('span', {}, left.length ? `${list.length - left.length} من ${list.length}` : 'اكتملت كل الخطوات')),
      phasesOf(list).map(([p, xs]) => h('div', { class: 'phase' }, h('h3', {}, p, h('span', { class: 'mut' }, `${xs.filter(x => !stepOpen(a, x)).length} من ${xs.length}`)),
        h('div', { class: 'list' }, xs.map(x => {
          const auto = x.status === 'open' && autoOk(a, x), open = stepOpen(a, x), ck = x.auto && CHECKS[x.auto];
          return h('div', { class: 'src step' + (open ? '' : ' done') + (x === next ? ' next' : '') },
            h('div', { class: 'grow' }, x === next && h('div', { class: 'k' }, 'الخطوة التالية'), h('div', { class: 't' }, x.title),
              !open && h('div', { class: x.status === 'skipped' ? 'mut' : 'up' }, auto ? 'تمت تلقائيًا، لأن البيان مسجل' : x.status === 'skipped' ? 'لا ينطبق' : 'تمت: ' + fmtDate(x.done_at)),
              open && x.details && h('p', { class: 'mut' }, x.details)),
            h('div', { class: 'row' },
              open && ck && ck.add && h('button', { class: 'btn sm', onclick: () => editSource(a, null, ck.add) }, 'تسجيل'),
              open && ck && ck.tab && h('a', { class: 'btn sm', href: `#/app/${a.id}/${ck.tab}` }, 'فتح'),
              open && h('button', { class: 'btn sm' + (x === next ? ' pri' : ''), onclick: set(x, 'done') }, 'تمت'),
              open && h('button', { class: 'btn sm', onclick: set(x, 'skipped') }, 'لا ينطبق'),
              x.status !== 'open' && h('button', { class: 'btn sm', onclick: set(x, 'open') }, 'تراجع'),
              h('button', { class: 'btn sm', onclick: () => editStep(a, x) }, 'تعديل'),
              h('button', { class: 'btn sm bad', onclick: () => drop1('steps', x, `حذف «${x.title}»؟`) }, 'حذف')));
        })))),
      h('p', { class: 'mut tpl' }, 'هذه نسخة خاصة بهذا التطبيق. ', h('a', { href: '#/template' }, 'تعديل القالب للتطبيقات القادمة'))];
  }
  function templateView() {
    const list = stepsOf(null);
    const swap = (x, y) => e => act(e.target, async () => { const [p, o] = [x.position, y.position]; await put('steps', null, x, { position: o }); await put('steps', null, y, { position: p }); });
    return shell(h('a', { class: 'back', href: '#/' }, '→ كل التطبيقات'),
      h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'قالب التطبيق الجديد'), h('button', { class: 'btn pri', onclick: () => editStep(null, null, list.length ? list[list.length - 1].phase : '') }, 'إضافة خطوة')),
      h('p', { class: 'mut' }, 'تُنسخ هذه الخطوات إلى كل تطبيق جديد. التعديل هنا لا يغيّر التطبيقات الموجودة.'),
      list.length ? phasesOf(list).map(([p, xs]) => h('div', { class: 'phase' }, h('h3', {}, p), h('div', { class: 'list' }, xs.map((x, i) => h('div', { class: 'src' },
        h('div', { class: 'grow' }, h('div', { class: 't' }, x.title), x.details && h('p', { class: 'mut' }, x.details), x.auto && h('div', { class: 'mut' }, 'تكتمل تلقائيًا عند تسجيل البيان.')),
        h('div', { class: 'row' },
          i > 0 && h('button', { class: 'btn sm', 'aria-label': 'رفع: ' + x.title, onclick: swap(x, xs[i - 1]) }, '↑'),
          i < xs.length - 1 && h('button', { class: 'btn sm', 'aria-label': 'خفض: ' + x.title, onclick: swap(x, xs[i + 1]) }, '↓'),
          h('button', { class: 'btn sm', onclick: () => editStep(null, x) }, 'تعديل'),
          h('button', { class: 'btn sm bad', onclick: () => drop1('steps', x, `حذف «${x.title}» من القالب؟`) }, 'حذف'))))))) : h('div', { class: 'list' }, h('div', { class: 'empty' }, 'القالب فارغ.')));
  }

  /* ---------- الصور ---------- */
  let uploading = false;
  async function upload(app, files, category) {
    if (uploading) return toast('انتظر حتى ينتهي الرفع الحالي');
    uploading = true;
    let ok = 0; const bad = [];
    try {
      for (const f of files) {
        const ext = IMG_TYPES[f.type];
        if (!ext) { bad.push(`${f.name}: نوع غير مدعوم`); continue; }
        if (f.size > MAX_MB * 1048576) { bad.push(`${f.name}: أكبر من ${MAX_MB} م.ب`); continue; }
        toast(`جارٍ رفع ${f.name || 'الصورة'}…`);
        const path = `${app.id}/${crypto.randomUUID()}.${ext}`;
        try {
          await q(sb.storage.from(BUCKET).upload(path, f, { contentType: f.type }));
          try { state.shots.push(await q(sb.from('hub_shots').insert({ app_id: app.id, path, category }).select().single())); ok++; }
          catch (e) { await sb.storage.from(BUCKET).remove([path]); throw e; }
        } catch (e) { bad.push(errText(e)); }
      }
    } finally { uploading = false; }
    render();
    toast([ok && `تم رفع ${ok}`, ...bad].filter(Boolean).join(' · '));
  }
  async function sign(shots) {
    const need = shots.filter(s => !s.url || s.exp < Date.now());
    if (!need.length) return;
    const res = await q(sb.storage.from(BUCKET).createSignedUrls(need.map(s => s.path), 3600));
    res.forEach((r, i) => { need[i].url = r.signedUrl; need[i].exp = Date.now() + 3300e3; });
  }
  function viewShot(s) {
    const d = h('dialog', { class: 'view', 'aria-label': s.caption || 'لقطة شاشة' }, h('img', { src: s.url, alt: s.caption || '' }),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, s.caption || SHOT_CATS[s.category] || s.category), h('button', { class: 'btn', onclick: () => d.close() }, 'إغلاق')));
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  }
  function editShot(s) {
    dialog('تعديل الصورة', [field('الوصف', input('caption', s.caption, { maxlength: 300 })), field('التصنيف', select('category', s.category, SHOT_CATS))], async v => {
      Object.assign(s, await q(sb.from('hub_shots').update({ caption: blank(v.caption), category: v.category }).eq('id', s.id).select().single()));
      render(); toast('تم الحفظ');
    });
  }

  /* ---------- الشاشات ---------- */
  const brand = () => h('footer', { class: 'brand' }, h('img', { src: 'icons/mishkat.svg', alt: 'شعار مشكاة' }), h('div', {}, h('b', {}, 'مشكاة · ', h('bdi', {}, 'MISHKAT APPS')), h('div', {}, 'برمجيات نافعة للهاتف والحاسب')));
  const shell = (...kids) => [
    h('header', { class: 'top' }, h('div', {},
      h('a', { href: '#/' }, h('img', { src: 'icons/icon.svg', alt: '' }), 'مركز إدارة التطبيقات'),
      h('a', { class: 'nav', href: '#/tasks' }, 'الصيانة', state.tasks.some(isOpen) && h('b', {}, state.tasks.filter(isOpen).length)),
      h('span', { class: 'who' }, state.user.email), h('button', { onclick: () => sb.auth.signOut({ scope: 'local' }) }, 'خروج'))),
    h('main', {}, ...kids), brand()];

  function listView() {
    const list = h('div', {});
    const views = h('div', { class: 'views', role: 'group', 'aria-label': 'طريقة العرض' });
    const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'تصفية حسب الحالة' });
    const fill = () => {
      const words = norm(state.q).split(/\s+/).filter(Boolean);
      const hit = state.apps.filter(a => {
        const hay = norm([a.name, a.subtitle, a.use_when, a.name_en, a.description, a.category, a.notes, ...srcOf(a.id).flatMap(s => [s.title, s.url, s.account, kindLabel(s.kind)])].join(' '));
        return words.every(w => hay.includes(w));
      });
      const need = hit.filter(a => missing(a).length);
      const opts = [['', 'الكل', hit.length], ...Object.entries(STATUS).map(([k, l]) => [k, l, hit.filter(a => a.status === k).length]).filter(o => o[2] || o[0] === state.status), ['!', 'بيانات ناقصة', need.length],
        ...[['g', 'دخول بجوجل', hit.filter(usesGoogle).length]].filter(o => o[2] || state.status === 'g'),
        ...[['?app', 'رابط التحميل للمراجعة'], ['?video', 'بلا فيديو']].map(([k, l]) => [k, l, hit.filter(a => review(a, k.slice(1))).length]).filter(o => o[2] || o[0] === state.status)];
      filters.replaceChildren(...opts.map(([k, l, n]) => h('button', { class: 'chip', 'aria-pressed': String(state.status === k), onclick: () => { state.status = k; fill(); } }, k === 'g' && h('span', { class: 'gi', 'aria-hidden': 'true' }, 'G'), l, h('b', {}, n))));
      const shown = state.status === '!' ? need : state.status === 'g' ? hit.filter(usesGoogle) : state.status[0] === '?' ? hit.filter(a => review(a, state.status.slice(1))) : hit.filter(a => !state.status || a.status === state.status);
      const cards = state.view === 'cards' && shown.length > 0;
      views.replaceChildren(...[['list', 'قائمة'], ['cards', 'كروت']].map(([k, l]) => h('button', { 'aria-pressed': String(state.view === k), onclick: () => { state.view = k; remember('view', k); fill(); } }, h('span', { class: 'vi v-' + k, 'aria-hidden': 'true' }), l)));
      list.className = cards ? 'cards' : 'list';
      list.replaceChildren(...(shown.length ? cards ? cardsOf(shown) : shown.map(appRow) : [h('div', { class: 'empty' }, state.apps.length ? 'لا توجد نتائج مطابقة.' : 'لا توجد تطبيقات بعد. ابدأ بإضافة أول تطبيق.')]));
    };
    fill();
    const appName = id => { const a = state.apps.find(x => x.id === id); return a && fullName(a); };
    const down = state.sources.filter(s => isDown(s) && (state.apps.find(a => a.id === s.app_id) || {}).status !== 'stopped');
    const alerts = state.tasks.filter(hot).sort(byUrgency), checked = state.checks.map(c => c.checked_at).filter(Boolean).sort().pop();
    return shell(
      alerts.length + down.length > 0 && h('div', { class: 'warn first' }, h('h2', {}, `يحتاج انتباهك (${alerts.length + down.length})`), h('ul', {}, down.map(s => h('li', {}, h('a', { href: `#/app/${s.app_id}` }, kindLabel(s.kind) + ' لا يفتح'), h('span', { class: 'mut' }, [appName(s.app_id), 'منذ ' + fmtDate(checkOf(s).down_since)].join(' · ')))), alerts.slice(0, 4).map(t => h('li', {}, h('a', { href: `#/app/${t.app_id}/work` }, t.title),
        h('span', { class: 'mut' }, [appName(t.app_id), TKIND[t.kind], late(t) ? 'متأخرة' : t.priority === 'urgent' && 'عاجلة'].filter(Boolean).join(' · '))))), alerts.length > 4 && h('a', { href: '#/tasks' }, 'عرض الكل')),
      h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'التطبيقات'), h('a', { class: 'btn', href: '#/order' }, 'ترتيب البطاقات'), h('a', { class: 'btn', href: '#/template' }, 'قالب الخطوات'), h('button', { class: 'btn pri', onclick: () => editApp() }, 'إضافة تطبيق')),
      h('div', { class: 'filters' }, h('input', { type: 'search', value: state.q, placeholder: 'ابحث بالاسم أو المستودع أو الحساب', 'aria-label': 'بحث', oninput: e => { state.q = e.target.value; fill(); } })),
      h('div', { class: 'viewbar' }, filters, views), list,
      h('div', { class: 'row checks' }, h('span', { class: 'mut' }, checked ? 'آخر فحص للروابط: ' + new Date(checked).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'long', timeStyle: 'short' }) : 'لم تُفحص الروابط بعد.'),
        h('button', { class: 'btn sm', disabled: state.checking, onclick: runChecks }, state.checking ? 'جارٍ الفحص…' : 'افحص الآن')));
  }
  function appFacts(a) {
    const miss = missing(a), src = srcOf(a.id), open = of('tasks', a.id).filter(isOpen), bugs = open.filter(t => t.kind === 'bug').length, edit = lastEdit(a.id), plan = stepsOf(a.id), todo = plan.filter(x => stepOpen(a, x)).length;
    return h('div', { class: 'row' }, googleMark(a), status(a), a.category && h('span', { class: 'mut' }, a.category), a.version && h('span', { class: 'mut' }, h('bdi', {}, a.version)), src.some(isDown) && h('span', { class: 'over' }, 'الرابط متعطل'), edit && h('span', { class: 'mut' }, 'آخر تعديل: ' + fmtDate(edit)), bugs > 0 && h('span', { class: 'over' }, `أعطال: ${bugs}`), open.length > bugs && h('span', { class: 'mut' }, `مهام: ${open.length - bugs}`), todo > 0 && h('span', { class: 'mut' }, `الخطوات: ${plan.length - todo} من ${plan.length}`), miss.length > 0 && h('span', { class: 'miss' }, 'ينقصه: ' + miss.map(k => CHECKS[k].short).join('، ')));
  }
  /* ---------- الدخول بحساب جوجل ---------- */
  // نتيجة مراجعة كود التطبيقات: [اسم التطبيق، رابط أو مستودع مسجل له، الدرجة، توضيح]. الاختيار المسجل من «تعديل» له الأولوية
  const LOGIN = 'طريقة الدخول';
  const GOOGLE = { must: 'الدخول بحساب جوجل', part: 'حساب جوجل اختياري', none: 'بلا حساب جوجل' };
  const LOGINS = [
    [/مركز (إ|ا)دارة التطبيقات/, /\/app-hub\b/i, 'must'],
    [/لوحة (ال)?مدير/, /mishkatapps\.github\.io\/admin\b/i, 'must'],
    [/ميزانية البيت/, /\/home-budget\b/i, 'must', 'للمدير فقط، وأفراد الأسرة ينضمون برمز دعوة.'],
    [/دفتر البناء/, /mishkatapps(\.github\.io)?\/building\b/i, 'must'],
    [/دفتر (ال)?(أ|ا)يام/, /mishkatapps(\.github\.io)?\/diary\b/i, 'must'],
    [/كنترول/, /postgraduate-control\b/i, 'must'],
    [/حساباتي|حسابات البنك|الحسابات البنكية/, /\/(mishkat-bank-accounts|hesabaty-visa-launcher)\b/i, 'must'],
    [/بوابة الترفيه/, /mishkatapps\.github\.io\/fun\b/i, 'must', 'ثم موافقة الإدارة على طلب الدخول.'],
    [/فرحة|(^|\s)وادي(\s|$)/, /vga-games(\.github\.io)?\/animals\b/i, 'part', 'لفتح كل الحيوانات والاشتراك.'],
    [/VGA/i, /vga-games\.github\.io\/?$/i, 'must', 'مرة واحدة، والدخول مشترك مع «وادي».'],
    [/شبكتي|شبكة بيتي/, /\/shabakaty\b/i, 'must', 'مرة واحدة على كل هاتف، من الإصدار 1.2.0.'],
    [/(^|\s)هدف(\s|$)/, /\/hadaf-app\b/i, 'part', 'لحفظ الفرق والإعدادات بين الأجهزة.'],
    [/(ا|أ)?ستوديو مشكاة/, /\/mishkat-studio\b/i, 'part'],
  ];
  const loginRec = a => srcOf(a.id).find(s => s.kind === LOGIN);
  const loginAuto = a => LOGINS.find(([n, u]) => n.test(a.name) || srcOf(a.id).some(s => ['live', 'github'].includes(s.kind) && u.test(s.url || '')));
  function googleOf(a) {
    const rec = loginRec(a), own = rec && Object.keys(GOOGLE).find(k => GOOGLE[k] === rec.title), auto = loginAuto(a);
    return own ? { level: own, note: auto && auto[2] === own ? auto[3] : '' } : auto ? { level: auto[2], note: auto[3] } : { level: 'none' };
  }
  const usesGoogle = a => googleOf(a).level !== 'none';
  function googleMark(a, full) {
    const { level, note } = googleOf(a);
    if (level === 'none') return null;
    return h('span', { class: 'goog ' + level, title: GOOGLE[level] + (note ? ' — ' + note : '') }, h('b', { 'aria-hidden': 'true' }, 'G'), full ? GOOGLE[level] : h('span', {}, level === 'must' ? 'دخول بجوجل' : 'جوجل اختياري'));
  }

  /* ---------- مشاركة رابط التطبيق وفيديو الشرح ---------- */
  // فيديوهات منشورة على موقع مشكاة [الاسم، العربي، الإنجليزي]: تُستخدم تلقائيًا ما لم يُسجَّل للتطبيق رابط فيديو آخر
  const VIDEOS = [[/المصحف/, '8Di4xLEJswI'], [/روض الذكر/, 'hcKHRWntXLY'], [/ميزانية البيت/, 'YIo37Ic28cc', 'WapESAHdOtY'], [/كنترول/, 'tj_3VNG7Rus'], [/بوابة الترفيه/, 'JO7nAQO7o0A', 'O962w-iPggI'],
    [/فرحة|(^|\s)وادي(\s|$)/, '9wGJ-tc7K1Y', '_Wxr_TL5VYk']];
  // صفحات التحميل المنشورة (على موقع مشكاة ما لم يُكتب الرابط كاملًا): [اسم التطبيق، مصدر مسجل له، الصفحة]. رابط التحميل المسجل في المركز له الأولوية
  const PAGES = [[/المصحف/, /\/Quran-app\b/i, 'quran.html'], [/روض الذكر/, /\/rawd-azkar\b/i, 'rawd.html'], [/ثيمات/, /\/mishkat-live-themes\b/i, 'themes.html'],
    [/ملصقات/, /\/mishkat-stickers\b/i, 'stickers.html'], [/شبكتي|شبكة بيتي/, /\/shabakaty\b/i, 'shabakaty.html'],
    [/الريسيفر/, /\/receiver-hub\b/i, 'https://receiver-hub.mohammad-elshennawy.workers.dev/']];
  // تطبيقات ويب تُثبَّت من رابط التشغيل نفسه، فلا تحتاج إلى صفحة تحميل
  const WEB_APPS = /^https:\/\/(mishkatapps\.github\.io\/(home-budget|building|diary|mishkat-studio|hadaf-app|fun|programs|control)|vga-games\.github\.io|studyplanmang2026-star\.github\.io\/Postgraduate-Control|aqar-platform\.pages\.dev|esri-usc\.github\.io|mohammadelshennawy-bit\.github\.io\/(surveys-portal|programs-portal)|script\.google\.com\/macros)(\/|$)/i;
  const SHARE = {
    app: { name: 'التطبيق', icon: '📲', head: 'مشاركة رابط التطبيق', add: 'رابط التطبيق', text: a => (/استبيان/.test(a.name) ? '' : 'تطبيق ') + `«${fullName(a)}»` },
    video: { name: 'الفيديو', icon: '▶', head: 'مشاركة فيديو الشرح', add: 'فيديو', text: a => `فيديو شرح ${/استبيان/.test(a.name) ? '' : 'تطبيق '}«${fullName(a)}»` },
  };
  // رابط التحميل أولًا، ثم المتجر، ثم رابط التشغيل
  function shareOf(a, what) {
    const src = srcOf(a.id);
    const pick = (...kinds) => { for (const k of kinds) { const s = src.find(x => x.kind === k && isWeb(x.url)); if (s) return { url: s.url, src: s }; } };
    if (what === 'app') {
      const page = PAGES.find(([n, u]) => n.test(a.name) || src.some(x => ['live', 'github'].includes(x.kind) && u.test(x.url || '')));
      return pick('download', 'store') || (page ? { url: new URL(page[2], 'https://mishkatapps.github.io/').href } : pick('live')) || null;
    }
    const own = pick('video'); if (own) return own;
    const known = VIDEOS.find(([n]) => n.test(a.name));
    return known ? { url: 'https://youtu.be/' + known[1], en: known[2] && 'https://youtu.be/' + known[2] } : null;
  }
  // يحتاج مراجعة: لا رابط، أو رابط تشغيل لم يُؤكَّد أنه رابط التحميل. الأفكار والتطبيقات المتوقفة لا تُحسب
  const unsure = it => !!(it && it.src && it.src.kind === 'live' && !WEB_APPS.test(it.url));
  const review = (a, what) => { const it = shareOf(a, what); return !['idea', 'stopped'].includes(a.status) && (!it || (what === 'app' && unsure(it))); };
  function youtube(url) {
    let u; try { u = new URL(url); } catch { return null; }
    const host = u.hostname.replace(/^(www|m)\./, '');
    if (host !== 'youtu.be' && host !== 'youtube.com') return null;
    const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/) || [])[1];
    if (/^[\w-]{11}$/.test(id || '')) return 'https://youtu.be/' + id;
    return u.pathname === '/playlist' && u.searchParams.get('list') ? 'https://www.youtube.com/playlist?list=' + encodeURIComponent(u.searchParams.get('list')) : null;
  }
  function editShare(a, what) {
    const cur = shareOf(a, what), video = what === 'video';
    // رابط التشغيل يبقى كما هو: تعديل رابط المشاركة يُسجَّل كرابط تحميل مستقل
    const rec = cur && cur.src && cur.src.kind !== 'live' ? cur.src : null;
    dialog(video ? 'رابط فيديو الشرح' : 'رابط تحميل التطبيق', [
      h('p', { class: 'mut' }, fullName(a)),
      field('الرابط', input('url', cur && cur.url, { type: 'url', required: true, pattern: 'https?://.*', class: 'ltr', placeholder: video ? 'https://youtu.be/…' : 'https://' }), video ? 'من يوتيوب: افتح الفيديو، ثم «مشاركة»، ثم «نسخ الرابط»، والصقه هنا.' : 'الصفحة أو الملف الذي يحمّل منه المستخدم التطبيق.'),
    ], async v => {
      const url = video ? youtube(v.url.trim()) : blank(v.url);
      if (!url) throw { userText: video ? 'هذا ليس رابط فيديو من يوتيوب. انسخه من زر «مشاركة» في يوتيوب.' : 'اكتب الرابط.' };
      await put('sources', a, rec, rec ? { url } : { kind: video ? 'video' : 'download', title: KINDS[video ? 'video' : 'download'].label, url });
      render(); toast('تم الحفظ'); setTimeout(() => shareBox(a, what), 0);
    });
  }
  function shareBox(a, what, english) {
    const base = shareOf(a, what), w = SHARE[what];
    if (!base) return editShare(a, what);
    const it = english && base.en ? { ...base, url: base.en } : base;
    const text = w.text(a), close = () => d.close();
    const copy = () => navigator.clipboard.writeText(it.url).then(() => { close(); toast('تم نسخ الرابط'); }, () => toast('تعذر النسخ'));
    const send = () => navigator.share({ title: fullName(a), text, url: it.url }).then(close, e => { if (e.name !== 'AbortError') toast('تعذرت المشاركة. استخدم «نسخ الرابط».'); });
    const d = h('dialog', { 'aria-label': w.head }, h('div', { class: 'sharebox' }, h('h2', {}, w.head), h('p', {}, fullName(a)), whenUse(a),
      h('a', { class: 'url', href: it.url, target: '_blank', rel: 'noopener noreferrer' }, it.url),
      base.en && h('div', { class: 'row', role: 'group', 'aria-label': 'لغة الفيديو' }, [['العربي', false], ['English', true]].map(([l, e]) => h('button', { class: 'chip', 'aria-pressed': String(!!english === e), onclick: () => { close(); shareBox(a, what, e); } }, l))),
      what === 'app' && unsure(it) && h('div', { class: 'warn' }, h('p', {}, 'هذا رابط التشغيل، ورابط التحميل غير مسجل. هل يحمّل المستخدم التطبيق من هذا الرابط؟'),
        h('button', { class: 'btn sm', onclick: e => act(e.target, async () => { await put('sources', a, null, { kind: 'download', title: KINDS.download.label, url: it.url }); close(); }, 'تم اعتماد الرابط') }, 'نعم، اعتمده')),
      h('div', { class: 'row' },
        navigator.share ? h('button', { class: 'btn pri', onclick: send }, 'مشاركة') : h('a', { class: 'btn pri', href: 'https://wa.me/?text=' + encodeURIComponent(text + '\n' + it.url), target: '_blank', rel: 'noopener noreferrer' }, 'إرسال بواتساب'),
        h('button', { class: 'btn', onclick: copy }, 'نسخ الرابط'),
        h('button', { class: 'btn', onclick: () => { close(); editShare(a, what); } }, 'تعديل الرابط'),
        h('button', { class: 'btn', onclick: close }, 'إغلاق'))));
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  }
  const shareRow = a => h('div', { class: 'share', role: 'group', 'aria-label': 'مشاركة' }, h('span', { class: 'mut' }, 'مشاركة:'),
    Object.entries(SHARE).map(([k, w]) => { const has = shareOf(a, k); return h('button', { class: 'btn sm' + (has ? '' : ' none'), 'aria-label': (has ? w.head : 'إضافة ' + w.add) + ': ' + fullName(a), onclick: () => shareBox(a, k) }, has ? `${w.icon} ${w.name}` : `+ ${w.add}`); }));

  // صفحة التطبيق في لوحة مدير مشكاة؛ اللوحة تختار التبويب الخاص إن وُجد. اسم النافذة ثابت حتى يُعاد استخدامها
  // الاستبيانات وبوابة البرامج وتقييم المقررات لها صفحات مدير مستقلة: يفتحها الزر مباشرة من المصدر «لوحة الإدارة»
  const ownAdmin = a => srcOf(a.id).find(s => s.kind === 'admin' && /^https:\/\/(mohammadelshennawy-bit\.github\.io\/[\w-]+\/(sema\/)?admin\/?|esri-usc\.github\.io\/admin\/?|script\.google\.com\/macros\/s\/[\w-]+\/exec\?page=admin)$/i.test(s.url || ''));
  const adminLink = (a, cls) => h('a', { class: cls, href: ownAdmin(a) ? ownAdmin(a).url : `../admin/#app=${a.id}`, target: ownAdmin(a) ? '_blank' : 'mishkat-admin', rel: ownAdmin(a) ? 'noopener noreferrer' : null, 'aria-label': ownAdmin(a) ? `صفحة مدير «${fullName(a)}» (نافذة جديدة)` : `صفحة «${fullName(a)}» في لوحة مدير مشكاة` }, h('img', { src: 'icons/mishkat.svg', alt: '' }), 'صفحة المدير');
  const quickLinks = a => h('div', { class: 'quick' }, Object.entries(KINDS).filter(([, v]) => v.short).map(([k, v]) => { const s = srcOf(a.id).find(x => x.kind === k && isWeb(x.url)); return s && link(s, v.short, 'btn sm'); }), adminLink(a, 'btn sm mk'), shareRow(a));
  const appRow = a => h('div', { class: 'app' }, icon(a), h('div', {}, h('a', { class: 'nm', href: '#/app/' + a.id }, a.name), a.subtitle && h('div', { class: 'sub' }, a.subtitle), appFacts(a), whenUse(a)), quickLinks(a));
  // صفحات التطبيق الواحد تُجمع في صف واحد، والبطاقات التالية تملأ الفراغ قبلها
  const cardsOf = list => list.reduce((out, a) => { const g = out[out.length - 1]; if (a.subtitle && g && g[0].subtitle && g[0].name === a.name) g.push(a); else out.push([a]); return out; }, [])
    .map(g => (g.length > 1 ? h('div', { class: 'grp' }, g.map(a => appCard(a))) : appCard(g[0])));
  const appCard = a => h('article', { class: 'card' },
    h('a', { class: 'face', href: '#/app/' + a.id }, icon(a), nameLines(a)), appFacts(a), whenUse(a), quickLinks(a));

  function appView(a, tab) {
    const order = Object.keys(KINDS), rank = k => (order.includes(k) ? order.indexOf(k) : 99);
    const src = srcOf(a.id).sort((x, y) => rank(x.kind) - rank(y.kind)), shots = shotsOf(a.id), miss = missing(a);
    const file = h('input', { type: 'file', accept: Object.keys(IMG_TYPES).join(','), multiple: true, hidden: true, onchange: e => upload(a, [...e.target.files], cat.value) });
    const cat = select('cat', 'app', SHOT_CATS); cat.setAttribute('aria-label', 'تصنيف الصور الجديدة'); cat.className = 'cat';
    const drop = h('div', { class: 'drop',
      ondragover: e => { e.preventDefault(); drop.classList.add('on'); }, ondragleave: () => drop.classList.remove('on'),
      ondrop: e => { e.preventDefault(); drop.classList.remove('on'); upload(a, [...e.dataTransfer.files], cat.value); } }, 'اسحب الصور هنا، أو انسخ لقطة الشاشة والصقها بـ Ctrl+V');
    const grid = h('div', { class: 'shots' });
    const fillShots = () => grid.replaceChildren(...shots.map(s => h('figure', { class: 'shot' },
      h('button', { onclick: () => s.url && viewShot(s), 'aria-label': 'تكبير: ' + (s.caption || 'لقطة شاشة') }, s.url && h('img', { src: s.url, alt: '', loading: 'lazy' })),
      h('figcaption', {}, h('div', {}, s.caption || 'بدون وصف'), h('div', { class: 'mut' }, SHOT_CATS[s.category] || s.category),
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: () => editShot(s) }, 'تعديل'),
          h('button', { class: 'btn sm bad', onclick: () => confirmDelete('حذف الصورة؟', 'لا يمكن استرجاع الصورة بعد حذفها.', async () => { await removeFiles([s.path]); await q(sb.from('hub_shots').delete().eq('id', s.id)); state.shots = state.shots.filter(x => x !== s); }) }, 'حذف'))))));
    fillShots();
    if (tab === 'shots') sign(shots).then(fillShots).catch(e => toast(errText(e)));
    // اللصق يعمل من أي تبويب ثم ينتقل إلى الصور
    pasteTarget = async files => { await upload(a, files, tab === 'shots' ? cat.value : 'app'); if (tab !== 'shots' && location.hash.startsWith('#/app/' + a.id)) go(`#/app/${a.id}/shots`); };
    const count = { sources: src.length, plan: stepsOf(a.id).filter(x => stepOpen(a, x)).length, work: of('tasks', a.id).filter(isOpen).length, log: of('changes', a.id).length, guide: of('guides', a.id).length, shots: shots.length };

    return shell(
      h('a', { class: 'back', href: '#/' }, '→ كل التطبيقات'),
      h('div', { class: 'hero' }, icon(a),
        h('div', { class: 'grow' }, h('h1', {}, a.name), a.subtitle && h('div', { class: 'sub' }, a.subtitle), a.name_en && h('div', { class: 'mut' }, h('bdi', {}, a.name_en)),
          h('div', { class: 'row' }, status(a), a.category && h('span', { class: 'mut' }, a.category), a.version && h('span', { class: 'mut' }, 'الإصدار ', h('bdi', {}, a.version))),
          a.description && h('p', {}, a.description), whenUse(a), usesGoogle(a) && h('div', { class: 'row' }, googleMark(a, true), googleOf(a).note && h('span', { class: 'mut' }, googleOf(a).note)), shareRow(a)),
        h('div', { class: 'row' }, adminLink(a, 'btn mk'), h('button', { class: 'btn', onclick: () => editApp(a) }, 'تعديل'), h('button', { class: 'btn bad', onclick: () => deleteApp(a) }, 'حذف'))),
      miss.length > 0 && !(tab === 'plan' && stepsOf(a.id).length) && h('div', { class: 'warn' }, h('h2', {}, 'بيانات ناقصة'), h('ul', {}, miss.map(k => h('li', {}, CHECKS[k].text,
        h('span', { class: 'row' }, CHECKS[k].add && h('button', { class: 'btn sm', onclick: () => editSource(a, null, CHECKS[k].add) }, 'إضافة'),
          CHECKS[k].tab && CHECKS[k].tab !== tab && h('a', { class: 'btn sm', href: `#/app/${a.id}/${CHECKS[k].tab}` }, 'إضافة'),
          h('button', { class: 'btn sm', onclick: async e => { e.target.disabled = true; try { Object.assign(a, await q(sb.from('hub_apps').update({ not_needed: [...a.not_needed, k] }).eq('id', a.id).select().single())); render(); } catch (x) { toast(errText(x)); e.target.disabled = false; } } }, 'لا ينطبق')))))),
      h('nav', { class: 'tabs', 'aria-label': 'أقسام التطبيق' }, Object.entries(TABS).map(([k, l]) => h('a', { href: `#/app/${a.id}/${k}`, 'aria-current': k === tab ? 'page' : null }, l, count[k] > 0 && h('b', {}, count[k])))),
      tab === 'plan' && h('section', {}, planTab(a)), tab === 'work' && h('section', {}, workTab(a)), tab === 'log' && h('section', {}, logTab(a)), tab === 'guide' && h('section', {}, guideTab(a)),
      tab === 'sources' && h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'المصادر'), h('button', { class: 'btn', onclick: () => editSource(a) }, 'إضافة مصدر')),
        h('div', { class: 'list' }, src.length ? src.map(s => h('div', { class: 'src' },
          h('div', { class: 'grow' }, h('div', { class: 'k' }, kindLabel(s.kind)), h('div', { class: 't' }, h('bdi', {}, s.title)),
            s.url && h('div', { class: 'u' }, s.url), s.account && h('div', { class: 'mut' }, 'الحساب: ', h('bdi', {}, s.account)), checkLine(s), s.notes && h('p', { class: 'mut' }, s.notes)),
          h('div', { class: 'row' }, isWeb(s.url) && link(s, 'فتح', 'btn sm pri'),
            s.url && h('button', { class: 'btn sm', onclick: () => navigator.clipboard.writeText(s.url).then(() => toast('تم نسخ الرابط'), () => toast('تعذر النسخ')) }, 'نسخ'),
            h('button', { class: 'btn sm', onclick: () => editSource(a, s) }, 'تعديل'),
            h('button', { class: 'btn sm bad', onclick: () => confirmDelete(`حذف «${s.title}»؟`, 'سيُحذف السجل من هنا فقط، والمصدر الأصلي لن يتأثر.', async () => { await q(sb.from('hub_sources').delete().eq('id', s.id)); state.sources = state.sources.filter(x => x !== s); }) }, 'حذف'))))
          : h('div', { class: 'empty' }, 'لا توجد مصادر مسجلة.'))),
      tab === 'shots' && h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'لقطات الشاشة'), h('div', { class: 'row' }, h('div', {}, cat), h('button', { class: 'btn', onclick: () => file.click() }, 'رفع صور'), file)), drop, grid),
      tab === 'sources' && a.notes && h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'ملاحظات')), h('div', { class: 'note' }, a.notes)));
  }

  let pasteTarget = null;
  document.addEventListener('paste', e => {
    if (!pasteTarget || document.querySelector('dialog[open]')) return;
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].filter(x => x.type.startsWith('image/'));
    if (f.length) { e.preventDefault(); pasteTarget(f); }
  });

  function render() {
    if (!state.user) return;
    pasteTarget = null;
    const m = location.hash.match(/^#\/app\/([\w-]+)(?:\/(\w+))?$/), a = m && state.apps.find(x => x.id === m[1]);
    document.title = (a ? fullName(a) + ' — ' : '') + 'مركز إدارة التطبيقات';
    const tab = m && m[2] && Object.hasOwn(TABS, m[2]) ? m[2] : 'sources';
    root.replaceChildren(...(a ? appView(a, tab) : location.hash === '#/tasks' ? tasksView() : location.hash === '#/template' ? templateView() : location.hash === '#/order' ? orderView() : m ? shell(h('div', { class: 'empty' }, 'هذا التطبيق غير موجود. ', h('a', { href: '#/' }, 'كل التطبيقات'))) : listView()));
  }
  async function google(btn, queryParams) {
    btn.disabled = true;
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams } });
    if (error) login(errText(error));
  }
  function login(msg) {
    const mail = recall('mail');   // آخر حساب مالك دخل من هذا الجهاز
    root.replaceChildren(h('div', { class: 'login' }, h('img', { src: 'icons/icon.svg', alt: '' }), h('h1', {}, 'مركز إدارة التطبيقات'),
      h('p', { class: 'mut' }, 'الدخول متاح لصاحب التطبيقات فقط.'),
      mail && h('button', { class: 'btn pri', onclick: e => google(e.target, { login_hint: mail }) }, 'الدخول بحساب ', h('bdi', {}, mail)),
      h('button', { class: 'btn' + (mail ? '' : ' pri'), onclick: e => google(e.target, { prompt: 'select_account' }) }, mail ? 'الدخول بحساب جوجل آخر' : 'الدخول بحساب جوجل'), msg && h('p', { class: 'err', role: 'alert' }, msg)), brand());
  }
  /* ---------- ترتيب البطاقات ---------- */
  // الترتيب محفوظ في العمود position. قبل تشغيل 006_position.sql يُحفظ على هذا الجهاز فقط
  const hasPos = () => state.apps.some(a => 'position' in a);
  const localOrder = () => { try { const o = JSON.parse(recall('order')); return Array.isArray(o) ? o : []; } catch { return []; } };
  function sortApps() {
    const db = state.apps.some(a => a.position != null), loc = localOrder();
    const rank = a => { const i = db ? a.position : loc.indexOf(a.id); return i == null || i < 0 ? 1e9 : i; };
    state.apps.sort((a, b) => rank(a) - rank(b) || fullName(a).localeCompare(fullName(b), 'ar'));
    state.apps = units().flat();
  }
  // صفحات التطبيق الواحد تبقى معًا عند موضع أولاها
  function units() {
    const out = [], by = new Map();
    for (const a of state.apps) { const g = a.subtitle && by.get(a.name); if (g) g.push(a); else { const n = [a]; out.push(n); if (a.subtitle) by.set(a.name, n); } }
    return out;
  }
  let saving = Promise.resolve(), saveTimer;
  const wait = t => { const el = document.getElementById('ordState'); if (el) el.textContent = t; };
  function saveOrder(reset) {
    wait('جارٍ الحفظ…'); clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saving = saving.then(async () => {
      try {
        const ids = state.apps.map(a => a.id);
        if (!hasPos()) { remember('order', JSON.stringify(reset ? [] : ids)); return wait('حُفظ الترتيب على هذا الجهاز'); }
        const ch = state.apps.map((a, i) => [a, reset ? null : i + 1]).filter(([a, n]) => a.position !== n);
        const done = await Promise.allSettled(ch.map(async ([a, n]) => { await q(sb.from('hub_apps').update({ position: n }).eq('id', a.id).select('id').single()); a.position = n; }));
        const bad = done.find(d => d.status === 'rejected'); if (bad) throw bad.reason;
        wait('حُفظ الترتيب');
      } catch (e) { wait('لم يُحفظ الترتيب'); toast(errText(e)); }
    }); }, 500);
  }
  function orderView() {
    let U = units();
    const list = h('div', { class: 'list ord' });
    const keep = () => { state.apps = U.flat(); saveOrder(); };
    const fill = focus => { list.replaceChildren(...U.map(row)); if (focus) { const b = list.querySelector(`[data-b="${focus}"]`); if (b) b.focus(); } };
    const move = (i, j, key) => { j = Math.max(0, Math.min(U.length - 1, j)); if (i === j) return; U.splice(j, 0, ...U.splice(i, 1)); keep(); fill(key); };
    const btn = (key, label, text, off, on) => h('button', { class: 'btn sm', 'data-b': key, 'aria-label': label, title: label, disabled: off, onclick: on }, text);
    function row(g, i) {
      const a = g[0], n = g.length > 1 ? a.name : fullName(a), id = a.id;
      const grip = h('span', { class: 'grip', 'aria-hidden': 'true', title: 'اسحب لتغيير المكان' }, '⠿');
      const el = h('div', { class: 'ordrow' }, grip, h('span', { class: 'no' }, i + 1), icon(a),
        h('div', { class: 'grow' }, h('div', { class: 'nm' }, n), g.length > 1 && h('div', { class: 'mut' }, `${g.length} صفحات تظهر معًا`)),
        h('div', { class: 'row' }, btn('t' + id, 'إلى الأول: ' + n, '⤒', !i, () => move(i, 0, 'd' + id)), btn('u' + id, 'رفع: ' + n, '↑', !i, () => move(i, i - 1, (i === 1 ? 'd' : 'u') + id)), btn('d' + id, 'خفض: ' + n, '↓', i === U.length - 1, () => move(i, i + 1, (i === U.length - 2 ? 'u' : 'd') + id))),
        g.length > 1 && h('div', { class: 'subs' }, g.map((x, k) => h('div', {}, h('span', { class: 'grow' }, x.subtitle),
          btn('su' + x.id, 'رفع: ' + x.subtitle, '↑', !k, () => swap(g, k, k - 1, x)), btn('sd' + x.id, 'خفض: ' + x.subtitle, '↓', k === g.length - 1, () => swap(g, k, k + 1, x))))));
      grip.addEventListener('pointerdown', e => drag(e, el, grip));
      return el;
    }
    function swap(g, k, j, x) { [g[k], g[j]] = [g[j], g[k]]; keep(); fill((j < k ? (j ? 'su' : 'sd') : (j < g.length - 1 ? 'sd' : 'su')) + x.id); }
    function drag(e, el, grip) {
      if (e.button) return; e.preventDefault();
      const from = [...list.children].indexOf(el); let y = e.clientY, on = true;
      grip.setPointerCapture(e.pointerId); el.classList.add('drag');
      // نحرّك الصفوف الأخرى حول الصف الممسوك، لأن نقله هو يُفقد المتصفح الإمساك به
      const place = () => {
        const mid = o => { const r = o.getBoundingClientRect(); return r.top + r.height / 2; };
        while (el.nextElementSibling && y > mid(el.nextElementSibling)) el.before(el.nextElementSibling);
        while (el.previousElementSibling && y < mid(el.previousElementSibling)) el.after(el.previousElementSibling);
      };
      const step = () => { if (!on) return; const d = y < 90 ? -12 : y > innerHeight - 90 ? 12 : 0; if (d) { scrollBy(0, d); place(); } requestAnimationFrame(step); };
      const mv = v => { y = v.clientY; place(); };
      const end = v => { on = false; grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end);
        const to = [...list.children].indexOf(el); if (v.type === 'pointerup' && to !== from) { U.splice(to, 0, ...U.splice(from, 1)); keep(); } fill(); };
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end); step();
    }
    fill();
    return shell(h('a', { class: 'back', href: '#/' }, '→ كل التطبيقات'),
      h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'ترتيب التطبيقات'), h('button', { class: 'btn', onclick: () => { state.apps.sort((a, b) => fullName(a).localeCompare(fullName(b), 'ar')); U = units(); state.apps = U.flat(); saveOrder(true); fill(); } }, 'ترتيب أبجدي')),
      h('p', { class: 'mut' }, 'اسحب ⠿ أو استخدم الأسهم. الترتيب نفسه يظهر في القائمة والكروت، ويُحفظ تلقائيًا.'),
      h('p', { class: 'up', id: 'ordState', role: 'status' }), list);
  }

  async function load(user) {
    root.replaceChildren(h('p', { class: 'boot' }, 'جارٍ التحميل…'));
    try {
      if (!(await q(sb.rpc('is_app_owner')))) { await sb.auth.signOut({ scope: 'local' }); return login(`الحساب ${user.email || ''} غير مصرح له بالدخول.`); }
      const [apps, sources, shots, tasks, changes, guides, steps, checks] = await Promise.all(['hub_apps', 'hub_sources', 'hub_shots', 'hub_tasks', 'hub_changes', 'hub_guides', 'hub_steps'].map(t => q(sb.from(t).select('*').order('created_at'))).concat(q(sb.from('hub_checks').select('*'))));
      Object.assign(state, { user, apps, sources, shots, tasks, changes, guides, steps, checks }); sortApps(); remember('mail', user.email || ''); startNav(); render();
    } catch (e) {
      root.replaceChildren(h('div', { class: 'empty' }, h('p', {}, errText(e)), h('button', { class: 'btn', onclick: () => load(user) }, 'إعادة المحاولة')));
    }
  }

  sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { storageKey: 'app-hub', flowType: 'pkce', detectSessionInUrl: true } });
  /* ---------- التنقل وزر الرجوع ---------- */
  // السجل ثلاث درجات فقط: حارس ← الرئيسية ← شاشة داخلية. لذلك يعيد زر الرجوع إلى الرئيسية من أي شاشة، ولا يخرج من التطبيق.
  const GUARD = 0, HOME = 1, INNER = 2;
  const isHome = x => !/^#\/./.test(x);
  const appOf = x => x.split('/').slice(0, 3).join('/');
  const depth = () => (history.state || {}).hub;
  let here = location.hash, homeY = 0;
  history.scrollRestoration = 'manual';
  function startNav() {
    if (depth() == null) {
      const target = location.hash;
      history.replaceState({ hub: GUARD }, '', '#/');
      history.pushState({ hub: HOME }, '', '#/');
      if (!isHome(target)) history.pushState({ hub: INNER }, '', target);
    }
    here = location.hash;
  }
  function show() {
    const from = here, y = scrollY;
    here = location.hash;
    if (isHome(from) && !isHome(here)) homeY = y;
    render();
    // تبويبات التطبيق نفسه تبقي مكان الصفحة، والرئيسية تعود إلى آخر موضع
    scrollTo(0, isHome(here) ? homeY : appOf(from) === appOf(here) ? y : 0);
  }
  function go(to) {
    if (to === location.hash) return;
    if (isHome(to)) { if (depth() === INNER) history.back(); return; }
    if (depth() === INNER) history.replaceState({ hub: INNER }, '', to); else history.pushState({ hub: INNER }, '', to);
    show();
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="#/"]');
    if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); go(a.getAttribute('href'));
  });
  addEventListener('popstate', () => {
    if (!state.user) return;
    if (depth() == null) history.replaceState({ hub: isHome(location.hash) ? HOME : INNER }, '');   // عنوان كُتب يدويًا
    const open = [...document.querySelectorAll('dialog[open]')];
    if (open.length && location.hash !== here) { open.forEach(d => d.close()); history.pushState({ hub: INNER }, '', here); return; }
    if (depth() === GUARD) { history.pushState({ hub: HOME }, '', '#/'); if (open.length) open.forEach(d => d.close()); else toast('أنت في الشاشة الرئيسية'); return; }
    show();
  });

  /* ---------- التحديث التلقائي ---------- */
  // عند العودة إلى التطبيق: إن نُشر إصدار أحدث تُعاد الصفحة، ما لم تكن هناك نافذة مفتوحة أو رفع جارٍ
  const verOf = t => (t.match(/js\/app\.js\?v=(\d+)/) || [])[1];
  const mine = verOf(document.documentElement.innerHTML);
  let lastLook = Date.now();
  async function lookForUpdate() {
    if (document.hidden || Date.now() - lastLook < 60e3) return;
    lastLook = Date.now();
    try {
      const v = verOf(await (await fetch('./index.html', { cache: 'no-store' })).text());
      if (Number(v) > Number(mine) && recall('tried') !== v && !uploading && !document.querySelector('dialog[open]')) { remember('tried', v); location.reload(); }
    } catch { /* بلا إنترنت */ }
  }
  document.addEventListener('visibilitychange', lookForUpdate);
  setInterval(lookForUpdate, 15 * 60e3);

  let current;
  sb.auth.onAuthStateChange((ev, session) => {
    const id = session ? session.user.id : null;
    if (id === current) return;      // تجديد الجلسة لا يعيد التحميل
    current = id;
    // خارج رد النداء: استدعاء Supabase من داخله يعلّق المكتبة
    setTimeout(() => { if (session) load(session.user); else { const denied = !state.user && document.querySelector('.login .err'); state.user = null; if (!denied) login(); } }, 0);
  });
})();
