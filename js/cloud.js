/* بداية — المزامنة ونشر نسخ العمال */
import { firebaseConfig as C } from '../firebase-config.js';
const M = () => window.__mgr || {};
const ui = s => M().ui && M().ui(s);
const MANAGER_EMAIL = 'bedaya@shoghl.local';
const isManager = () => !M().role || M().role() !== 'worker';
const isManagerUser = u => !!u && String(u.email || '').toLowerCase() === MANAGER_EMAIL;
const viewId = (name, code) => window.sha256hex(window.normName(name) + '|' + String(code).trim().toUpperCase());

if (!C || !C.apiKey || C.apiKey.startsWith('PASTE')) {
  ui({ ok: false, user: null, msg: 'السحابة لسه ما اتربطتش.' });
} else try {
  const B = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const [{ initializeApp },
    { getAuth, onAuthStateChanged, signInWithEmailAndPassword, setPersistence, browserLocalPersistence, signOut },
    { getFirestore, doc, setDoc, getDoc, deleteDoc, onSnapshot, collection, addDoc, query, where, updateDoc }] =
    await Promise.all([import(B + 'firebase-app.js'), import(B + 'firebase-auth.js'), import(B + 'firebase-firestore.js')]);
  const app = initializeApp(C), auth = getAuth(app), fs = getFirestore(app);
  try { await setPersistence(auth, browserLocalPersistence); } catch (e) {}
  let ref = null, unsub = null, t = null, pt = null, flow = false;
  const ok = (u, msg) => ui({ ok: true, user: u, msg });
  /* إشعارات الخلفية في تطبيق الأندرويد: نبلّغ الجسر بحالة دخول المدير */
  const bridgeManager = u => {
    try {
      if (window.AndroidBridge && u) window.AndroidBridge.setNotifyState(JSON.stringify({
        mode: 'manager', refreshToken: u.refreshToken || '',
        apiKey: C.apiKey, projectId: C.projectId
      }));
    } catch (e) {}
  };
  const bridgeClear = () => {
    try { if (window.AndroidBridge) window.AndroidBridge.setNotifyState('{"mode":""}'); } catch (e) {}
  };


  window.cloudProjectId = C.projectId;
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
    if (!isManagerUser(auth.currentUser) || !isManager()) return;
    clearTimeout(pt);
    pt = setTimeout(async () => {
      try {
        await Promise.all((root.workers || []).map(async w => {
          const id = await viewId(w.name, w.code);
          await setDoc(doc(fs, 'workerViews', id), { name: w.name, json: JSON.stringify(w.data), t: Date.now() });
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
  window.cloudDeleteWorkerView = async (name, code, keepPhoto) => {
    if (!isManagerUser(auth.currentUser)) return;
    const id = await viewId(name, code);
    try { await deleteDoc(doc(fs, 'workerViews', id)); } catch (e) {}
    /* keepPhoto عند تغيير الكود: الصورة بتتنقل للكود الجديد مش بتتحذف */
    if (!keepPhoto) try { await deleteDoc(doc(fs, 'workerPhotos', id)); } catch (e) {}
  };
  /* نقل صورة العامل لما اسمه أو كوده يتغير، عشان ما تضيعش */
  window.cloudMoveWorkerPhoto = async (oldName, oldCode, newName, newCode, knownPhoto) => {
    const oldId = await viewId(oldName, oldCode), newId = await viewId(newName, newCode);
    if (oldId === newId) return knownPhoto || '';
    let photo = knownPhoto || '';
    if (!photo) {
      try {
        const s = await getDoc(doc(fs, 'workerPhotos', oldId));
        if (s.exists()) photo = s.data().photo || '';
      } catch (e) {}
    }
    if (!photo) return '';
    await setDoc(doc(fs, 'workerPhotos', newId), { photo, t: Date.now() });
    try { await deleteDoc(doc(fs, 'workerPhotos', oldId)); } catch (e) {}
    return photo;
  };
  /* صورة العامل: العامل يحطها من موبايله والمدير يشوفها */
  window.cloudFetchPhoto = async (name, code) => {
    const s = await getDoc(doc(fs, 'workerPhotos', await viewId(name, code)));
    return s.exists() ? (s.data().photo || '') : '';
  };
  window.cloudSavePhoto = async (name, code, photo) => {
    await setDoc(doc(fs, 'workerPhotos', await viewId(name, code)), { photo, t: Date.now() });
  };
  window.cloudDeletePhoto = async (name, code) => {
    try { await deleteDoc(doc(fs, 'workerPhotos', await viewId(name, code))); } catch (e) {}
  };

  const save1 = d => setDoc(ref, { json: JSON.stringify(d), t: d._t });
  window.cloudPush = () => {
    if (!ref || !isManager()) return;
    clearTimeout(t);
    t = setTimeout(async () => {
      try {
        const d = M().getRoot(); d._t = d._t || Date.now();
        await save1(d); window.cloudPublish(d);
        ok(auth.currentUser, 'مسجل بـ bedaya' + '. البيانات متزامنة ✓');
      } catch (e) {
        ok(auth.currentUser, 'مقدرش يحفظ على السحابة دلوقتي. هيحاول تاني لما النت يرجع.');
      }
    }, 1200);
  };
  window.cloudManagerSignIn = async (email, password) => {
    const cred = await signInWithEmailAndPassword(auth, String(email || '').trim().toLowerCase(), password);
    if (!isManagerUser(cred.user)) {
      try { await signOut(auth); } catch (e) {}
      const err = new Error('not manager'); err.code = 'manager/not-allowed'; throw err;
    }
    return cred.user;
  };
  window.cloudSignOut = async () => {
    clearTimeout(t); clearTimeout(pt);
    if (ref && navigator.onLine && isManagerUser(auth.currentUser)) try {
      const d = M().getRoot(); d._t = d._t || Date.now();
      await Promise.race([save1(d), new Promise((_, j) => setTimeout(j, 4000))]);
    } catch (e) {}
    ref = null;
    bridgeClear();
    try { await signOut(auth); } catch (e) {}
    ok(null, 'مش مسجل دخول.');
  };

  onAuthStateChanged(auth, async u => {
    if (unsub) unsub(); unsub = null; ref = null;
    if (!u) { ok(null, 'مش مسجل دخول.'); return; }
    if (!isManagerUser(u)) {
      try { await signOut(auth); } catch (e) {}
      ok(null, 'الحساب ده مش حساب المدير.');
      return;
    }
    bridgeManager(u);
    if (M().onManagerAuth) M().onManagerAuth(u);
    if (!isManager()) return;
    /* مستند ثابت: تغيير كلمة السر (حذف المستخدم وإعادة إضافته) ما يضيّعش البيانات */
    ref = doc(fs, 'managerData', 'bedaya');
    if (M().onCloudRequests) window.cloudWatchRequests(list => M().onCloudRequests(list));
    ok(u, 'مسجل بـ bedaya' + '. بيتزامن…');
    unsub = onSnapshot(ref, s => {
      if (s.metadata.hasPendingWrites || !isManager()) return;
      if (!s.exists()) { window.cloudPush(); return; }
      const d = JSON.parse(s.data().json), r = d._t || 0, mine = M().getRoot()._t || 0;
      if (r > mine) {
        M().setRoot(d); window.cloudPublish(M().getRoot());
        ok(u, 'مسجل بـ bedaya' + '. اتحدثت بيانات من السحابة ✓');
      } else if (r < mine) window.cloudPush();
      else { window.cloudPublish(M().getRoot()); ok(u, 'مسجل بـ bedaya' + '. البيانات متزامنة ✓'); }
    }, () => { ok(u, 'مشكلة في الاتصال بالسحابة. اتأكد من قواعد Firestore ومن النطاق المسموح.'); });
  });
} catch (e) {
  ui({ ok: false, user: null, msg: 'السحابة مش متاحة دلوقتي. التطبيق شغال على الجهاز.' });
}
