/* بداية — البيانات والحفظ والترحيل */
window.Store = (() => {
  const LS = 'shoghl_mgr_v1', SES = 'shoghl_mgr_session', VCACHE = 'shoghl_mgr_worker_view', LOOK = 'shoghl_mgr_look';
  const REQS = 'shoghl_mgr_requests', AUTOBK = 'shoghl_mgr_auto_backups', UNDO = 'shoghl_mgr_undo', NREAD = 'shoghl_mgr_notif_read', PHOTOS = 'shoghl_mgr_photos', REQSEEN = 'shoghl_mgr_req_seen';
  const num = v => Math.max(0, Number(v) || 0);
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
  const normName = s => String(s || '').trim().replace(/\s+/g, ' ');

  function normSettings(s, fallback) {
    s = obj(s); fallback = fallback || {};
    return {
      mode: s.mode === 'daily' ? 'daily' : 'monthly',
      rate: num(s.rate != null ? s.rate : fallback.rate != null ? fallback.rate : 150),
      stRate: num(s.stRate != null ? s.stRate : fallback.stRate != null ? fallback.stRate : 75),
      otRate: num(s.otRate)
    };
  }
  function blankData(rate, stRate) {
    return { days: {}, settings: {}, adv: {}, ot: {}, adj: {}, paid: {}, notifications: [],
      last: normSettings({ mode: 'monthly', rate: rate != null ? rate : 150, stRate: stRate != null ? stRate : 75 }) };
  }
  function normData(o) {
    o = obj(o);
    const d = blankData();
    d.days = obj(o.days); d.ot = obj(o.ot); d.adv = obj(o.adv); d.adj = obj(o.adj); d.paid = obj(o.paid);
    d.notifications = (Array.isArray(o.notifications) ? o.notifications : [])
      .filter(n => n && n.text).slice(-60)
      .map(n => ({ id: String(n.id || Date.now() + Math.random()), text: String(n.text), t: Number(n.t) || 0, key: String(n.key || '') }));
    d.last = normSettings(o.last);
    d.settings = {};
    for (const k in obj(o.settings)) d.settings[k] = normSettings(o.settings[k], d.last);
    for (const k in d.days) if (!'whsal'.includes(d.days[k])) delete d.days[k];
    for (const k in d.adj) {
      d.adj[k] = (Array.isArray(d.adj[k]) ? d.adj[k] : [])
        .filter(a => a && Number(a.amt) > 0 && (a.kind === 'bonus' || a.kind === 'deduct'))
        .map(a => ({ id: a.id || Date.now() + Math.random(), kind: a.kind, amt: Number(a.amt), note: String(a.note || ''), date: String(a.date || '') }));
      if (!d.adj[k].length) delete d.adj[k];
    }
    for (const k in d.paid) { if (!d.paid[k]) delete d.paid[k]; else d.paid[k] = { t: Number(d.paid[k].t) || 0 }; }
    for (const k in d.ot) { d.ot[k] = Math.min(24, num(d.ot[k])); if (!d.ot[k]) delete d.ot[k]; }
    for (const k in d.adv) {
      d.adv[k] = (Array.isArray(d.adv[k]) ? d.adv[k] : [])
        .filter(a => a && Number(a.amt) > 0)
        .map(a => ({ id: a.id || Date.now() + Math.random(), amt: Number(a.amt), note: String(a.note || ''), date: String(a.date || '') }));
      if (!d.adv[k].length) delete d.adv[k];
    }
    return d;
  }
  let uidSeq = 0;
  const newId = () => 'w' + Date.now().toString(36) + (uidSeq++).toString(36) + Math.random().toString(36).slice(2, 6);
  function genCode() {
    const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let c = ''; const buf = new Uint32Array(8);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(buf) : buf.forEach((_, i) => buf[i] = Math.random() * 1e9);
    for (let i = 0; i < 8; i++) c += chars[buf[i] % chars.length];
    return c;
  }
  function normWorker(w) {
    w = obj(w);
    return { id: String(w.id || newId()), name: normName(w.name) || 'عامل',
      code: String(w.code || genCode()).trim().toUpperCase(),
      shift: ['morning','evening','night','supervisor'].includes(w.shift) ? w.shift : '',
      data: normData(w.data) };
  }
  /* يقبل الشكل الحالي، وشكل النسخ القديمة (عامل واحد أو قايمة عمال) */
  function normRoot(o) {
    o = obj(o);
    let workers = [];
    if (Array.isArray(o.workers) && o.workers.length) workers = o.workers.map(normWorker);
    else if (o.days || o.last) workers = [{ id: newId(), name: 'عامل ١', code: genCode(), data: normData(o) }];
    else workers = [{ id: newId(), name: 'عامل ١', code: genCode(), data: blankData() }];
    const activeId = workers.some(w => w.id === o.activeId) ? o.activeId : workers[0].id;
    return { workers, activeId, _t: Number(o._t) || 0 };
  }
  /* فحص ملف نسخة احتياطية قبل الاسترجاع */
  function validBackup(o) {
    if (!o || typeof o !== 'object') return null;
    if (Array.isArray(o.workers)) {
      if (!o.workers.length) return null;
      const ok = o.workers.every(w => w && typeof w === 'object' && w.data && typeof w.data === 'object'
        && w.data.days && typeof w.data.days === 'object' && w.data.last && typeof w.data.last === 'object'
        && isFinite(Number(w.data.last.rate)));
      return ok ? normRoot(o) : null;
    }
    if (o.days && typeof o.days === 'object' && o.last && isFinite(Number(o.last.rate))) return normRoot(o);
    return null;
  }

  try { localStorage.removeItem('shoghl_mgr_pin'); } catch (e) {}
  let root = normRoot(null);
  try { const r = localStorage.getItem(LS); if (r) root = normRoot(JSON.parse(r)); } catch (e) {}
  let saveHook = null;
  const stripT = o => { const c = JSON.parse(JSON.stringify(o)); delete c._t; return JSON.stringify(c); };
  let lastSaved = stripT(root);
  const readJSON = (k, fb) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? fb : v; } catch (e) { return fb; } };
  const writeJSON = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  function pushUndo(prev) {
    const stack = readJSON(UNDO, []);
    stack.push(prev); while (stack.length > 10) stack.shift();
    writeJSON(UNDO, stack);
  }

  const Store = {
    get root() { return root; },
    workers: () => root.workers,
    worker: id => root.workers.find(w => w.id === id) || root.workers[0],
    active: () => Store.worker(root.activeId),
    setActive(id) { root.activeId = id; },
    onSave(fn) { saveHook = fn; },
    save() {
      const cur = stripT(root);
      if (cur !== lastSaved) { pushUndo(lastSaved); lastSaved = cur; }
      root._t = Date.now();
      try { localStorage.setItem(LS, JSON.stringify(root)); } catch (e) {}
      if (saveHook) saveHook(root);
    },
    canUndo: () => readJSON(UNDO, []).length > 0,
    undo() {
      const stack = readJSON(UNDO, []);
      if (!stack.length) return false;
      const prev = stack.pop(); writeJSON(UNDO, stack);
      root = normRoot(JSON.parse(prev)); lastSaved = stripT(root);
      root._t = Date.now();
      try { localStorage.setItem(LS, JSON.stringify(root)); } catch (e) {}
      if (saveHook) saveHook(root);
      return true;
    },
    replace(o, persist) {
      root = normRoot(o); lastSaved = stripT(root);
      if (persist !== false) try { localStorage.setItem(LS, JSON.stringify(root)); } catch (e) {}
      return root;
    },
    clear() { root = normRoot(null); lastSaved = stripT(root); writeJSON(UNDO, []); try { localStorage.removeItem(LS); } catch (e) {} },
    addWorker(name, rate, shift) {
      let code = genCode();
      while (root.workers.some(x => normName(x.name) === normName(name) && x.code === code)) code = genCode();
      const w = { id: newId(), name: normName(name), code, shift: ['morning','evening','night','supervisor'].includes(shift) ? shift : '', data: blankData(num(rate), Math.round(num(rate) / 2)) };
      root.workers.push(w); root.activeId = w.id; Store.save();
      return w;
    },
    moveWorker(id, dir) {
      const i = root.workers.findIndex(w => w.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= root.workers.length) return false;
      [root.workers[i], root.workers[j]] = [root.workers[j], root.workers[i]];
      Store.save();
      return true;
    },
    deleteWorker(id) {
      root.workers = root.workers.filter(w => w.id !== id);
      if (!root.workers.length) root.workers = normRoot(null).workers;
      if (!root.workers.some(w => w.id === root.activeId)) root.activeId = root.workers[0].id;
      Store.save();
    },
    findByLogin(name, code) {
      const n = normName(name), c = String(code || '').trim().toUpperCase();
      return root.workers.find(w => normName(w.name) === n && String(w.code).trim().toUpperCase() === c) || null;
    },
    session: {
      get() { try { return JSON.parse(localStorage.getItem(SES) || 'null'); } catch (e) { return null; } },
      set(o) { try { o ? localStorage.setItem(SES, JSON.stringify(o)) : localStorage.removeItem(SES); } catch (e) {} }
    },
    workerCache: {
      get() { try { return JSON.parse(localStorage.getItem(VCACHE) || 'null'); } catch (e) { return null; } },
      set(v) { try { v ? localStorage.setItem(VCACHE, JSON.stringify(v)) : localStorage.removeItem(VCACHE); } catch (e) {} }
    },
    look: {
      get() { try { return JSON.parse(localStorage.getItem(LOOK) || '{}'); } catch (e) { return {}; } },
      set(v) { try { localStorage.setItem(LOOK, JSON.stringify(v)); } catch (e) {} }
    },
    requests: { get: () => readJSON(REQS, []), set: v => writeJSON(REQS, v) },
    /* طلبات المدير شاف إشعارها، عشان الإشعار ما يتكررش */
    reqSeen: { get: () => readJSON(REQSEEN, []), set: v => writeJSON(REQSEEN, v.slice(-300)) },
    autoBackups: {
      list: () => readJSON(AUTOBK, []),
      daily() {
        const today = new Date().toISOString().slice(0, 10);
        const list = readJSON(AUTOBK, []);
        if (list.some(b => b.date === today)) return list;
        list.push({ date: today, root: JSON.parse(JSON.stringify(root)) });
        while (list.length > 7) list.shift();
        writeJSON(AUTOBK, list); return list;
      }
    },
    notifRead: { get: () => readJSON(NREAD, []), set: v => writeJSON(NREAD, v.slice(-200)) },
    /* صور العمال: كاش على الجهاز، الأصل في Firestore workerPhotos */
    photos: {
      key: (name, code) => normName(name) + '|' + String(code || '').trim().toUpperCase(),
      valid: p => typeof p === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p) && p.length <= 210000,
      get(name, code) { const p = readJSON(PHOTOS, {})[Store.photos.key(name, code)]; return Store.photos.valid(p) ? p : ''; },
      set(name, code, photo) {
        const all = readJSON(PHOTOS, {}), k = Store.photos.key(name, code);
        if (photo && Store.photos.valid(photo)) all[k] = photo; else delete all[k];
        writeJSON(PHOTOS, all);
      }
    },
    normRoot, normData, validBackup, genCode, normName, num
  };
  return Store;
})();
