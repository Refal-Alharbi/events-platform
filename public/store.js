// طبقة البيانات: Firebase عند ضبط الإعدادات، وإلا وضع تجربة محلي (localStorage).
import { firebaseConfig, isConfigured } from "./firebase-config.js";

export const demoMode = !isConfigured;
const V = "10.12.2";
const rid = (n = 10) => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(n));
  return [...r].map((x) => a[x % a.length]).join("");
};
// بيانات مناسبة جديدة قبل أن يعبّئها العميل
// الانتهاء: بعد المناسبة بـ 7 أيام، وبحد أقصى 365 يومًا من أول فتح (القواعد تتحقق من نفس الأرقام)
const GRACE = 7, MAXD = 365;
export const expiryFor = (eventDate, activatedAt, now = Date.now()) => {
  const t = new Date(eventDate).getTime();
  const base = Number.isFinite(t) ? Math.max(t + GRACE * 864e5, now + GRACE * 864e5) : now + GRACE * 864e5;
  return Math.min(base, activatedAt + MAXD * 864e5);
};
const BLANK = { title: "", subtitle: "", eventDate: "", venue: "", guests: 0, budgetTotal: 0, setupDone: false, templateId: "", cards: [], checklist: [] };
export const genPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");

/* ───────────────────────── وضع التجربة المحلي ───────────────────────── */
function localStore() {
  const mem = {};
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return k in mem ? JSON.parse(mem[k]) : d; } };
  const set = (k, v) => { mem[k] = JSON.stringify(v); try { localStorage.setItem(k, mem[k]); } catch {} };
  const events = () => get("tm_events", {});
  const subs = new Map();
  const emit = (id) => (subs.get(id) || []).forEach((f) => f(events()[id]?.data || null));

  // مناسبة تجريبية فارغة (يبدأ منها العميل بالفورم)
  const sp = new URLSearchParams(location.search), wantReset = sp.has("reset") || (!sp.get("id") && !location.hash.slice(1));
  if (wantReset) { const u = new URL(location.href); u.searchParams.delete("reset"); history.replaceState(null, "", u.pathname + u.search + (u.hash || "#ev_demo")); }
  if (wantReset || !events().ev_demo || !events().ev_demo.data.setupDone) {
    const e = events();
    e.ev_demo = { data: { ...BLANK, label: "تجريبي", expiresAt: Date.now() + 90 * 864e5 }, pin: "123456" };
    set("tm_events", e);
  }

  return {
    async getEvent(id) {
      const e = events()[id];
      if (!e) throw Object.assign(new Error("not-found"), { code: "not-found" });
      if (e.data.expiresAt < Date.now()) throw Object.assign(new Error("expired"), { code: "expired" });
      return { id, ...e.data };
    },
    subscribe(id, cb) {
      if (!subs.has(id)) subs.set(id, []);
      subs.get(id).push(cb);
      return () => subs.set(id, subs.get(id).filter((f) => f !== cb));
    },
    async isEditor(id) { return get("tm_ed", {})[id] === true; },
    async unlock(id, pin) {
      const e = events()[id];
      if (!e || e.pin !== String(pin)) return false;
      const m = get("tm_ed", {}); m[id] = true; set("tm_ed", m);
      return true;
    },
    async saveEvent(id, patch) {
      const all = events(); Object.assign(all[id].data, patch); set("tm_events", all); emit(id);
    },
    async uploadImage(id, cardId, blob) {
      return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    },
    // الإدارة
    onAdmin(cb) { cb(get("tm_admin", false) ? { email: "demo@local" } : null); this._cb = cb; },
    async adminLogin() { set("tm_admin", true); this._cb?.({ email: "demo@local" }); },
    async adminLogout() { set("tm_admin", false); this._cb?.(null); },
    async listEvents() {
      return Object.entries(events()).map(([id, e]) => ({ id, ...e.data, pin: e.pin }));
    },
    async createEvent({ label, expiresAt, pin, days, batch }) {
      const id = "ev_" + rid(10);
      const all = events();
      all[id] = { data: { ...BLANK, label, expiresAt, ...(days ? { days, activatedAt: null, batch: batch || "" } : {}) }, pin };
      set("tm_events", all);
      return { id, pin };
    },
    // أول استخدام: تبدأ مدة الاشتراك من الآن (مرة واحدة فقط)
    async activate(id) {
      const all = events(), d = all[id]?.data;
      if (!d || !d.days || d.activatedAt) return;
      d.activatedAt = Date.now(); d.expiresAt = Date.now() + d.days * 864e5; set("tm_events", all);
    },
    // ربط الانتهاء بموعد المناسبة (للروابط التي بدأت مدتها فقط)
    async scheduleExpiry(id, eventDate) {
      const all = events(), d = all[id]?.data;
      if (!d || !d.activatedAt || !eventDate) return;
      d.eventAt = new Date(eventDate).getTime(); d.expiresAt = expiryFor(eventDate, d.activatedAt); set("tm_events", all);
    },
    async updateMeta(id, patch) { const all = events(); Object.assign(all[id].data, patch); set("tm_events", all); },
    async deleteEvent(id) { const all = events(); delete all[id]; set("tm_events", all); },
  };
}

/* ───────────────────────── Firebase ───────────────────────── */
async function firebaseStore() {
  const base = `https://www.gstatic.com/firebasejs/${V}/`;
  const [{ initializeApp }, fs, au, st] = await Promise.all([
    import(base + "firebase-app.js"),
    import(base + "firebase-firestore.js"),
    import(base + "firebase-auth.js"),
    import(base + "firebase-storage.js"),
  ]);
  const app = initializeApp(firebaseConfig);
  const db = fs.getFirestore(app);
  const auth = au.getAuth(app);
  const storage = st.getStorage(app);
  const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, onSnapshot, writeBatch, Timestamp, query, orderBy } = fs;

  const ms = (t) => (t && t.toMillis ? t.toMillis() : t);
  const norm = (id, d) => ({ id, ...d, expiresAt: ms(d.expiresAt), createdAt: ms(d.createdAt) });
  const ensureUser = async () => auth.currentUser || (await au.signInAnonymously(auth)).user;

  return {
    async getEvent(id) {
      try {
        const s = await getDoc(doc(db, "events", id));
        if (!s.exists()) throw Object.assign(new Error("not-found"), { code: "not-found" });
        return norm(id, s.data());
      } catch (e) {
        // القواعد ترفض القراءة عند الانتهاء أو عند عدم وجود المعرّف
        if (e.code === "permission-denied") throw Object.assign(new Error("denied"), { code: "expired" });
        throw e;
      }
    },
    subscribe(id, cb) {
      return onSnapshot(doc(db, "events", id), (s) => s.exists() && cb(norm(id, s.data())), () => {});
    },
    async isEditor(id) {
      const u = await ensureUser();
      const s = await getDoc(doc(db, "events", id, "editors", u.uid));
      return s.exists();
    },
    async unlock(id, pin) {
      const u = await ensureUser();
      try {
        await setDoc(doc(db, "events", id, "editors", u.uid), { pin: String(pin) });
        return true;
      } catch (e) {
        if (e.code === "permission-denied") return false;
        throw e;
      }
    },
    async saveEvent(id, patch) { await updateDoc(doc(db, "events", id), patch); },
    async uploadImage(id, cardId, blob) {
      await ensureUser();
      const r = st.ref(storage, `events/${id}/cards/${cardId}.jpg`);
      await st.uploadBytes(r, blob, { contentType: "image/jpeg" });
      return (await st.getDownloadURL(r)) + "&v=" + Date.now();
    },
    // الإدارة
    onAdmin(cb) { au.onAuthStateChanged(auth, (u) => cb(u && !u.isAnonymous ? u : null)); },
    async adminLogin(email, pass) { await au.signInWithEmailAndPassword(auth, email, pass); },
    async adminLogout() { await au.signOut(auth); },
    async listEvents() {
      const s = await getDocs(query(collection(db, "events"), orderBy("createdAt", "desc")));
      const out = [];
      for (const d of s.docs) {
        const sec = await getDoc(doc(db, "events", d.id, "private", "secret"));
        out.push({ ...norm(d.id, d.data()), pin: sec.exists() ? sec.data().pin : "" });
      }
      return out;
    },
    async createEvent({ label, expiresAt, pin, days, batch }) {
      const id = "ev_" + rid(12);
      const b = writeBatch(db);
      b.set(doc(db, "events", id), { ...BLANK, label, expiresAt: Timestamp.fromMillis(expiresAt), createdAt: Timestamp.now(), ...(days ? { days, activatedAt: null, batch: batch || "" } : {}) });
      b.set(doc(db, "events", id, "private", "secret"), { pin });
      await b.commit();
      return { id, pin };
    },
    // أول استخدام: تبدأ مدة الاشتراك من الآن (مرة واحدة فقط، والقواعد تتحقق من المدة)
    async activate(id) {
      const s = await getDoc(doc(db, "events", id));
      const d = s.data();
      if (!d || !d.days || d.activatedAt) return;
      await updateDoc(doc(db, "events", id), { activatedAt: fs.serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + d.days * 864e5) });
    },
    // ربط الانتهاء بموعد المناسبة (للروابط التي بدأت مدتها فقط)
    async scheduleExpiry(id, eventDate) {
      const d = (await getDoc(doc(db, "events", id))).data();
      if (!d || !d.activatedAt || !eventDate) return;
      const act = ms(d.activatedAt), t = new Date(eventDate).getTime();
      if (!Number.isFinite(t)) return;
      await updateDoc(doc(db, "events", id), { eventAt: Timestamp.fromMillis(t), expiresAt: Timestamp.fromMillis(expiryFor(eventDate, act)) });
    },
    async updateMeta(id, patch) {
      const p = { ...patch };
      if (p.expiresAt) p.expiresAt = Timestamp.fromMillis(p.expiresAt);
      await updateDoc(doc(db, "events", id), p);
    },
    async deleteEvent(id) {
      const eds = await getDocs(collection(db, "events", id, "editors"));
      const b = writeBatch(db);
      eds.docs.forEach((d) => b.delete(d.ref));
      b.delete(doc(db, "events", id, "private", "secret"));
      b.delete(doc(db, "events", id));
      await b.commit();
    },
  };
}

export const store = demoMode ? localStore() : await firebaseStore();
