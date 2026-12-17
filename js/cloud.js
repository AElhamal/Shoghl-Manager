/* حساب الشغل — المزامنة ونشر نسخ العمال */
import { firebaseConfig as C } from '../firebase-config.js';
const M = () => window.__mgr || {};
const ui = s => M().ui && M().ui(s);
const isManager = () => !M().role || M().role() !== 'worker';
const viewId = (name, code) => window.sha256hex(window.normName(name) + '|' + String(code).trim().toUpperCase());

if (!C || !C.apiKey || C.apiKey.startsWith('PASTE')) {
  ui({ ok: false, user: null, msg: 'السحابة لسه ما اتربطتش.' });
} else try {
  const B = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [{ initializeApp },
    { getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, GoogleAuthProvider, signOut },
    { getFirestore, doc, setDoc, getDoc, deleteDoc, onSnapshot, collection, addDoc, query, where, updateDoc }] =
    await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
  const app = initializeApp(C), auth = getAuth(app), fs = getFirestore(app);
  let ref = null, unsub = null, t = null, pt = null, flow = false;
  const ok = (u, msg) => ui({ ok: true, user: u, msg });

  /* العامل يجيب نسخته المنشورة بالاسم والكود بس */
  window.cloudFetchWorker = async (name, code) => {
    const id = await viewId(name, code);
    const s = await getDoc(doc(fs, 'workerViews', id));
    if (!s.exists()) return null;
    const d = s.data();
    return { name: d.name, data: JSON.parse(d.json) };
  };
  /* المدير ينشر نسخة كل عامل عند كل حفظ */
  window.cloudPublish = root => {
    if (!auth.currentUser || !isManager()) return;
    clearTimeout(pt);
    pt = setTimeout(async () => {
      try {
        const uid = auth.currentUser.uid;
        await Promise.all((root.workers || []).map(async w => {
          const id = await viewId(w.name, w.code);
          await setDoc(doc(fs, 'workerViews', id), { owner: uid, name: w.name, json: JSON.stringify(w.data), t: Date.now() });
        }));
      } catch (e) {}
    }, 1500);
  };
  /* طلبات العمال: العامل يكتب طلب، والمدير يقرأ الطلبات المعلقة */
  window.cloudSubmitRequest = async req => {
    const hash = await viewId(req.name, req.code);
    await addDoc(collection(fs, 'requests'), {
      hash, name: req.name, kind: req.kind, amt: Number(req.amt) || 0,
      note: String(req.note || ''), date: String(req.date || ''),
      status: 'pending', t: Date.now()
    });
  };
  let reqUnsub = null;
  window.cloudWatchRequests = cb => {
    if (reqUnsub) reqUnsub();
    const q = query(collection(fs, 'requests'), where('status', '==', 'pending'));
    reqUnsub = onSnapshot(q, snap => {
      cb(snap.docs.map(d => ({ id: d.id, cloud: true, ...d.data() })));
    }, () => {});
  };
  window.cloudResolveRequest = async (id, status) => {
    try { await updateDoc(doc(fs, 'requests', id), { status, resolvedAt: Date.now() }); } catch (e) {}
  };
  window.cloudDeleteWorkerView = async (name, code) => {
    if (!auth.currentUser) return;
    try { await deleteDoc(doc(fs, 'workerViews', await viewId(name, code))); } catch (e) {}
  };

  const save1 = d => setDoc(ref, { json: JSON.stringify(d), t: d._t });
  window.cloudPush = () => {
    if (!ref || !isManager()) return;
    clearTimeout(t);
    t = setTimeout(async () => {
      try {
        const d = M().getRoot(); d._t = d._t || Date.now();
        await save1(d); window.cloudPublish(d);
        ok(auth.currentUser, 'مسجل بـ ' + auth.currentUser.email + '. البيانات متزامنة ✓');
      } catch (e) {
        ok(auth.currentUser, 'مقدرش يحفظ على السحابة دلوقتي. هيحاول تاني لما النت يرجع.');
      }
    }, 1200);
  };
  const fin = () => { if (!flow) return; flow = false; M().busy && M().busy('تم تسجيل الدخول ✓', true); };
  const abort = () => { if (!flow) return; flow = false; M().busyOff && M().busyOff(); };

  window.cloudSignIn = async () => {
    const p = new GoogleAuthProvider();
    flow = true; M().busy && M().busy('جاري تسجيل الدخول…'); setTimeout(abort, 20000);
    try { await signInWithPopup(auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
        signInWithRedirect(auth, p); return;
      }
      abort();
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request')
        ok(null, 'تسجيل الدخول ما تمش، جرب تاني.');
    }
  };
  window.cloudSignOut = async () => {
    const on = navigator.onLine;
    if (!on && !confirm('مفيش نت دلوقتي! التعديلات اللي ما اتزامنتش هتضيع. تسجل خروج وتصفّر التطبيق؟')) return;
    M().busy && M().busy('جاري تسجيل الخروج…');
    clearTimeout(t); clearTimeout(pt);
    if (ref && on) try {
      const d = M().getRoot(); d._t = d._t || Date.now();
      await Promise.race([save1(d), new Promise((_, j) => setTimeout(j, 4000))]);
    } catch (e) {}
    ref = null;
    if (M().reset) M().reset();
    try { await signOut(auth); } catch (e) {}
    M().busy && M().busy('تم تسجيل الخروج ✓', true);
    setTimeout(() => location.reload(), 1200);
  };

  onAuthStateChanged(auth, u => {
    if (unsub) unsub(); unsub = null; ref = null;
    if (!u) { ok(null, 'مش مسجل دخول.'); return; }
    if (!isManager()) return;
    ref = doc(fs, 'users', u.uid);
    if (M().onCloudRequests) window.cloudWatchRequests(list => M().onCloudRequests(list));
    ok(u, 'مسجل بـ ' + u.email + '. بيتزامن…');
    unsub = onSnapshot(ref, s => {
      if (s.metadata.hasPendingWrites || !isManager()) return;
      if (!s.exists()) { window.cloudPush(); fin(); return; }
      const d = JSON.parse(s.data().json), r = d._t || 0, mine = M().getRoot()._t || 0;
      if (r > mine) {
        M().setRoot(d); window.cloudPublish(M().getRoot());
        ok(u, 'مسجل بـ ' + u.email + '. اتحدثت بيانات من السحابة ✓');
      } else if (r < mine) window.cloudPush();
      else { window.cloudPublish(M().getRoot()); ok(u, 'مسجل بـ ' + u.email + '. البيانات متزامنة ✓'); }
      fin();
    }, () => { abort(); ok(u, 'مشكلة في الاتصال بالسحابة. اتأكد من قواعد Firestore ومن النطاق المسموح.'); });
  });
} catch (e) {
  ui({ ok: false, user: null, msg: 'السحابة مش متاحة دلوقتي. التطبيق شغال على الجهاز.' });
}
