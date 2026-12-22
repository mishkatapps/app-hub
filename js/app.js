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
    store: { label: 'متجر التطبيقات' },
    hosting: { label: 'الاستضافة والنشر' },
    docs: { label: 'توثيق' },
  };
  const SHOT_CATS = { app: 'شاشات التطبيق', files: 'أماكن الملفات', settings: 'إعدادات وحسابات', error: 'أعطال', other: 'أخرى' };
  const CHECKS = {
    github: { text: 'مستودع الكود غير مسجل', add: 'github', ok: s => s.some(x => x.kind === 'github') },
    live: { text: 'رابط التشغيل أو التحميل غير مسجل', add: 'live', ok: s => s.some(x => ['live', 'download', 'store'].includes(x.kind)) },
    database: { text: 'مكان قاعدة البيانات غير مسجل', add: 'database', ok: s => s.some(x => ['database', 'sheet'].includes(x.kind)) },
    account: { text: 'الحساب المرتبط غير مسجل', ok: s => s.some(x => x.account) },
    shots: { text: 'لا توجد لقطات شاشة', ok: (s, shots) => shots.length > 0 },
  };

  const root = document.getElementById('root');
  const state = { user: null, apps: [], sources: [], shots: [], q: '', status: '' };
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
    el.append(...kids.flat().filter(x => x != null && x !== false));
    return el;
  }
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
  const missing = a => Object.keys(CHECKS).filter(k => !a.not_needed.includes(k) && !CHECKS[k].ok(srcOf(a.id), shotsOf(a.id)));
  const norm = s => String(s || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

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
    const box = h('span', { class: 'ico', 'aria-hidden': 'true' });
    if (a.icon_url) box.append(h('img', { src: a.icon_url, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: () => box.replaceChildren(letter) }));
    else box.append(letter);
    return box;
  }
  const status = a => h('span', { class: 'st ' + a.status }, STATUS[a.status]);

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

  function editApp(a) {
    dialog(a ? 'تعديل بيانات التطبيق' : 'إضافة تطبيق', [
      field('اسم التطبيق', input('name', a && a.name, { required: true, maxlength: 120 })),
      h('div', { class: 'two' },
        field('الحالة', select('status', a ? a.status : 'dev', STATUS)),
        field('الإصدار', input('version', a && a.version, { maxlength: 40, class: 'ltr', placeholder: '1.0.0' }))),
      h('div', { class: 'two' },
        field('الاسم بالإنجليزية', input('name_en', a && a.name_en, { maxlength: 120, class: 'ltr' })),
        field('التصنيف', input('category', a && a.category, { maxlength: 60, list: 'cats' }))),
      h('datalist', { id: 'cats' }, [...new Set(state.apps.map(x => x.category).filter(Boolean))].map(c => h('option', { value: c }))),
      field('الوصف', area('description', a && a.description, { maxlength: 2000 })),
      field('رابط الأيقونة', input('icon_url', a && a.icon_url, { type: 'url', pattern: 'https://.*', class: 'ltr', placeholder: 'https://' }), 'اختياري. رابط صورة يبدأ بـ https'),
      field('ملاحظات', area('notes', a && a.notes, { maxlength: 10000 }), 'لا تكتب كلمات مرور أو مفاتيح سرية. اكتب مكان حفظها فقط.'),
    ], async v => {
      const rec = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, blank(x)]));
      if (!rec.name) throw { userText: 'اكتب اسم التطبيق.' };
      if (a) Object.assign(a, await q(sb.from('hub_apps').update(rec).eq('id', a.id).select().single()));
      else { const n = await q(sb.from('hub_apps').insert(rec).select().single()); state.apps.push(n); location.hash = '#/app/' + n.id; }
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
    const n = srcOf(a.id).length, m = shotsOf(a.id).length;
    confirmDelete(`حذف «${a.name}»؟`, `سيُحذف سجل التطبيق هنا مع ${n} من المصادر و${m} من الصور. المستودعات والملفات الأصلية لن تتأثر.`, async () => {
      await removeFiles(shotsOf(a.id).map(s => s.path));
      await q(sb.from('hub_apps').delete().eq('id', a.id));
      state.apps = state.apps.filter(x => x !== a);
      state.sources = state.sources.filter(x => x.app_id !== a.id);
      state.shots = state.shots.filter(x => x.app_id !== a.id);
      location.hash = '#/';
    });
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
  const shell = (...kids) => [
    h('header', { class: 'top' }, h('div', {},
      h('a', { href: '#/' }, h('img', { src: 'icons/icon.svg', alt: '' }), 'مركز إدارة التطبيقات'),
      h('span', { class: 'who' }, state.user.email), h('button', { onclick: () => sb.auth.signOut({ scope: 'local' }) }, 'خروج'))),
    h('main', {}, ...kids)];

  function listView() {
    const list = h('div', { class: 'list' });
    const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'تصفية حسب الحالة' });
    const fill = () => {
      const words = norm(state.q).split(/\s+/).filter(Boolean);
      const hit = state.apps.filter(a => {
        const hay = norm([a.name, a.name_en, a.description, a.category, a.notes, ...srcOf(a.id).flatMap(s => [s.title, s.url, s.account, kindLabel(s.kind)])].join(' '));
        return words.every(w => hay.includes(w));
      });
      const need = hit.filter(a => missing(a).length);
      const opts = [['', 'الكل', hit.length], ...Object.entries(STATUS).map(([k, l]) => [k, l, hit.filter(a => a.status === k).length]).filter(o => o[2] || o[0] === state.status), ['!', 'بيانات ناقصة', need.length]];
      filters.replaceChildren(...opts.map(([k, l, n]) => h('button', { class: 'chip', 'aria-pressed': String(state.status === k), onclick: () => { state.status = k; fill(); } }, l, h('b', {}, n))));
      const shown = state.status === '!' ? need : hit.filter(a => !state.status || a.status === state.status);
      list.replaceChildren(...(shown.length ? shown.map(appRow) : [h('div', { class: 'empty' }, state.apps.length ? 'لا توجد نتائج مطابقة.' : 'لا توجد تطبيقات بعد. ابدأ بإضافة أول تطبيق.')]));
    };
    fill();
    return shell(
      h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'التطبيقات'), h('button', { class: 'btn pri', onclick: () => editApp() }, 'إضافة تطبيق')),
      h('div', { class: 'filters' }, h('input', { type: 'search', value: state.q, placeholder: 'ابحث بالاسم أو المستودع أو الحساب', 'aria-label': 'بحث', oninput: e => { state.q = e.target.value; fill(); } })),
      filters, list);
  }
  function appRow(a) {
    const m = missing(a).length, src = srcOf(a.id);
    return h('div', { class: 'app' }, icon(a),
      h('div', {}, h('a', { class: 'nm', href: '#/app/' + a.id }, a.name),
        h('div', { class: 'row' }, status(a), a.category && h('span', { class: 'mut' }, a.category), a.version && h('span', { class: 'mut' }, h('bdi', {}, a.version)), m > 0 && h('span', { class: 'miss' }, `ناقص: ${m}`))),
      h('div', { class: 'quick' }, Object.entries(KINDS).filter(([, v]) => v.short).map(([k, v]) => { const s = src.find(x => x.kind === k && isWeb(x.url)); return s && link(s, v.short, 'btn sm'); })));
  }

  function appView(a) {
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
    sign(shots).then(fillShots).catch(e => toast(errText(e)));
    pasteTarget = files => upload(a, files, cat.value);

    return shell(
      h('a', { class: 'back', href: '#/' }, '→ كل التطبيقات'),
      h('div', { class: 'hero' }, icon(a),
        h('div', { class: 'grow' }, h('h1', {}, a.name), a.name_en && h('div', { class: 'mut' }, h('bdi', {}, a.name_en)),
          h('div', { class: 'row' }, status(a), a.category && h('span', { class: 'mut' }, a.category), a.version && h('span', { class: 'mut' }, 'الإصدار ', h('bdi', {}, a.version))),
          a.description && h('p', {}, a.description)),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => editApp(a) }, 'تعديل'), h('button', { class: 'btn bad', onclick: () => deleteApp(a) }, 'حذف'))),
      miss.length > 0 && h('div', { class: 'warn' }, h('h2', {}, 'بيانات ناقصة'), h('ul', {}, miss.map(k => h('li', {}, CHECKS[k].text,
        h('span', { class: 'row' }, CHECKS[k].add && h('button', { class: 'btn sm', onclick: () => editSource(a, null, CHECKS[k].add) }, 'إضافة'),
          h('button', { class: 'btn sm', onclick: async e => { e.target.disabled = true; try { Object.assign(a, await q(sb.from('hub_apps').update({ not_needed: [...a.not_needed, k] }).eq('id', a.id).select().single())); render(); } catch (x) { toast(errText(x)); e.target.disabled = false; } } }, 'لا ينطبق')))))),
      h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'المصادر'), h('button', { class: 'btn', onclick: () => editSource(a) }, 'إضافة مصدر')),
        h('div', { class: 'list' }, src.length ? src.map(s => h('div', { class: 'src' },
          h('div', { class: 'grow' }, h('div', { class: 'k' }, kindLabel(s.kind)), h('div', { class: 't' }, h('bdi', {}, s.title)),
            s.url && h('div', { class: 'u' }, s.url), s.account && h('div', { class: 'mut' }, 'الحساب: ', h('bdi', {}, s.account)), s.notes && h('p', { class: 'mut' }, s.notes)),
          h('div', { class: 'row' }, isWeb(s.url) && link(s, 'فتح', 'btn sm pri'),
            s.url && h('button', { class: 'btn sm', onclick: () => navigator.clipboard.writeText(s.url).then(() => toast('تم نسخ الرابط'), () => toast('تعذر النسخ')) }, 'نسخ'),
            h('button', { class: 'btn sm', onclick: () => editSource(a, s) }, 'تعديل'),
            h('button', { class: 'btn sm bad', onclick: () => confirmDelete(`حذف «${s.title}»؟`, 'سيُحذف السجل من هنا فقط، والمصدر الأصلي لن يتأثر.', async () => { await q(sb.from('hub_sources').delete().eq('id', s.id)); state.sources = state.sources.filter(x => x !== s); }) }, 'حذف'))))
          : h('div', { class: 'empty' }, 'لا توجد مصادر مسجلة.'))),
      h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'لقطات الشاشة'), h('div', { class: 'row' }, h('div', {}, cat), h('button', { class: 'btn', onclick: () => file.click() }, 'رفع صور'), file)), drop, grid),
      a.notes && h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'ملاحظات')), h('div', { class: 'note' }, a.notes)));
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
    const m = location.hash.match(/^#\/app\/([\w-]+)$/), a = m && state.apps.find(x => x.id === m[1]);
    document.title = (a ? a.name + ' — ' : '') + 'مركز إدارة التطبيقات';
    root.replaceChildren(...(a ? appView(a) : m ? shell(h('div', { class: 'empty' }, 'هذا التطبيق غير موجود. ', h('a', { href: '#/' }, 'كل التطبيقات'))) : listView()));
  }
  function login(msg) {
    root.replaceChildren(h('div', { class: 'login' }, h('img', { src: 'icons/icon.svg', alt: '' }), h('h1', {}, 'مركز إدارة التطبيقات'),
      h('p', { class: 'mut' }, 'الدخول متاح لصاحب التطبيقات فقط.'),
      h('button', { class: 'btn pri', onclick: async e => {
        e.target.disabled = true;
        const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
        if (error) login(errText(error));
      } }, 'الدخول بحساب جوجل'), msg && h('p', { class: 'err', role: 'alert' }, msg)));
  }
  const sortApps = () => state.apps.sort((a, b) => a.name.localeCompare(b.name, 'ar'));

  async function load(user) {
    root.replaceChildren(h('p', { class: 'boot' }, 'جارٍ التحميل…'));
    try {
      if (!(await q(sb.rpc('is_app_owner')))) { await sb.auth.signOut({ scope: 'local' }); return login(`الحساب ${user.email || ''} غير مصرح له بالدخول.`); }
      const [apps, sources, shots] = await Promise.all(['hub_apps', 'hub_sources', 'hub_shots'].map(t => q(sb.from(t).select('*').order('created_at'))));
      Object.assign(state, { user, apps, sources, shots }); sortApps(); render();
    } catch (e) {
      root.replaceChildren(h('div', { class: 'empty' }, h('p', {}, errText(e)), h('button', { class: 'btn', onclick: () => load(user) }, 'إعادة المحاولة')));
    }
  }

  sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { storageKey: 'app-hub', flowType: 'pkce', detectSessionInUrl: true } });
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  let current;
  sb.auth.onAuthStateChange((ev, session) => {
    const id = session ? session.user.id : null;
    if (id === current) return;      // تجديد الجلسة لا يعيد التحميل
    current = id;
    // خارج رد النداء: استدعاء Supabase من داخله يعلّق المكتبة
    setTimeout(() => { if (session) load(session.user); else { const denied = !state.user && document.querySelector('.login .err'); state.user = null; if (!denied) login(); } }, 0);
  });
})();
