/* حساب الشغل — البيانات والحفظ والترحيل */
window.Store = (() => {
  const LS = 'shoghl_mgr_v1', SES = 'shoghl_mgr_session', VCACHE = 'shoghl_mgr_worker_view', LOOK = 'shoghl_mgr_look';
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
    return { days: {}, settings: {}, adv: {}, ot: {},
      last: normSettings({ mode: 'monthly', rate: rate != null ? rate : 150, stRate: stRate != null ? stRate : 75 }) };
  }
  function normData(o) {
    o = obj(o);
    const d = blankData();
    d.days = obj(o.days); d.ot = obj(o.ot); d.adv = obj(o.adv);
    d.last = normSettings(o.last);
    d.settings = {};
    for (const k in obj(o.settings)) d.settings[k] = normSettings(o.settings[k], d.last);
    for (const k in d.days) if (!'whsa'.includes(d.days[k])) delete d.days[k];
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
      code: String(w.code || genCode()).trim().toUpperCase(), data: normData(w.data) };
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

  let root = normRoot(null);
  try { const r = localStorage.getItem(LS); if (r) root = normRoot(JSON.parse(r)); } catch (e) {}
  let saveHook = null;

  const Store = {
    get root() { return root; },
    workers: () => root.workers,
    worker: id => root.workers.find(w => w.id === id) || root.workers[0],
    active: () => Store.worker(root.activeId),
    setActive(id) { root.activeId = id; },
    onSave(fn) { saveHook = fn; },
    save() {
      root._t = Date.now();
      try { localStorage.setItem(LS, JSON.stringify(root)); } catch (e) {}
      if (saveHook) saveHook(root);
    },
    replace(o, persist) {
      root = normRoot(o);
      if (persist !== false) try { localStorage.setItem(LS, JSON.stringify(root)); } catch (e) {}
      return root;
    },
    clear() { root = normRoot(null); try { localStorage.removeItem(LS); } catch (e) {} },
    addWorker(name, rate) {
      const w = { id: newId(), name: normName(name), code: genCode(), data: blankData(num(rate), Math.round(num(rate) / 2)) };
      root.workers.push(w); root.activeId = w.id; Store.save();
      return w;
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
    normRoot, normData, validBackup, genCode, normName, num
  };
  return Store;
})();
