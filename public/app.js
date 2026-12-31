import { store, demoMode } from "./store.js?v=20261216f";
import { $, esc, uid, toast, fmtDate } from "./util.js";
import { TYPES, TEMPLATES, instantiate, MELKA_SECTIONS, MELKA_SEC, LIGHT_IDS } from "./templates.js";
import { applyTheme, themeHtml, bindTheme, detailsHtml, readDetails, readTheme, BRAND_THEME } from "./fields.js";

const app = $("#app");
const dlg = $("#dlg");
const id = new URLSearchParams(location.search).get("id") || location.hash.slice(1) || (demoMode ? "ev_demo" : null);
let justDone = null, justAt = 0;
let ev = null, editor = false, filter = "all", timer = null, saveT = null;

/* ───────── شاشات الحالة ───────── */
const banner = ""; // شريط وضع التجربة مخفي عمدًا
const LOGO = `<img class="logo" src="logo.png" alt="RefMade" width="220" height="220">`;
function screen(title, text, extra = "") {
  applyTheme();
  app.innerHTML = `${banner}<main class="center entry"><div>${LOGO}<h1>${title}</h1><p class="muted">${text}</p>${extra}</div></main>`;
}

function lockScreen() {
  screen("هذه الصفحة خاصة", "افتحيها من رابطك الخاص اللي وصلك، أو الصقيه هنا.",
    `<form id="lk" class="panel"><label class="f">رابطك الخاص<input type="text" name="k" dir="ltr" autocomplete="off" required></label>
    <p id="err" role="alert" style="color:var(--danger);margin:8px 0 0"></p><div class="actions"><button class="btn">دخول</button></div></form>`);
  $("#lk").addEventListener("submit", async (e) => {
    e.preventDefault();
    let k = String(new FormData(e.target).get("k") || "").trim();
    try { k = new URL(k).searchParams.get("k") || k; } catch {}
    if (await store.unlock(id, k).catch(() => false)) location.reload();
    else $("#err").textContent = "الرابط غير صحيح";
  });
}

async function boot() {
  if (!id) {
    const demo = demoMode ? `<a class="demo" href="#ev_demo" onclick="setTimeout(()=>location.reload(),0)">افتحي المناسبة التجريبية (رمز التعديل 123456)</a>` : "";
    return screen("وصيفتكِ الرقمية", "كل ترتيبات مناسبتك في مكان واحد. افتحي الرابط الخاص الذي وصلك من المنظّمة.", demo);
  }
  // الصفحة خاصة بصاحبتها: ما يُقرأ أي شي قبل التحقق من الرابط الخاص
  try { editor = await store.isEditor(id); } catch { editor = false; }
  const key = new URLSearchParams(location.search).get("k");
  if (demoMode && id === "ev_demo" && !editor) editor = await store.unlock(id, "123456"); // التجربة: بدون رمز
  if (key) { // الرابط الخاص: يفتح الصفحة تلقائيًا ويبقى المفتاح في العنوان عشان المفضلة تشتغل
    if (!editor) editor = await store.unlock(id, key).catch(() => false);
  }
  if (!editor) return lockScreen();
  try {
    ev = await store.getEvent(id);
  } catch (e) {
    if (e.code === "expired" || e.code === "not-found") return screen("الرابط غير متاح", "هذا الرابط غير صحيح أو انتهت مدة الاشتراك. تواصلي مع المنظّمة للتجديد.");
    return screen("تعذر التحميل", "تحققي من الاتصال وأعيدي المحاولة.");
  }
  if (ev.days && !ev.activatedAt) { try { await store.activate(id); ev = await store.getEvent(id); } catch {} }
  store.subscribe(id, (d) => { ev = d; if (!dlg.open) render(); });
  render();
  timer = setInterval(updateCount, 1000);
}



/* ───────── العملات ───────── */
const CODES = "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW".split(" ");
const POP = ["SAR", "AED", "KWD", "BHD", "QAR", "OMR", "USD", "EUR", "GBP", "JOD", "EGP", "TRY"];
const STATIC = { SAR: 1, USD: 3.75, EUR: 4.3, GBP: 5, AED: 1.021, KWD: 12.2, BHD: 9.95, QAR: 1.03, OMR: 9.74, JOD: 5.29, EGP: 0.075, TRY: 0.09 };
const dn = (() => { try { return new Intl.DisplayNames(["ar"], { type: "currency" }); } catch { return null; } })();
const cname = (c) => { try { return (dn && dn.of(c)) || c; } catch { return c; } };
const CURS = [...POP, ...CODES.filter((c) => !POP.includes(c)).sort((x, y) => cname(x).localeCompare(cname(y), "ar"))].map((c) => [c, cname(c), STATIC[c]]);
const FLAGX = { EUR: "EU", ANG: "CW", XAF: "", XOF: "", XPF: "", XCD: "" };
const cflag = (c) => { const k = c in FLAGX ? FLAGX[c] : c.slice(0, 2); return k ? String.fromCodePoint(...[...k].map((ch) => 127397 + ch.charCodeAt(0))) : ""; };
const curLabel = (k) => `\u200E${cflag(k)} ${k}`.trim();
async function loadRates() {
  const fb = { ...STATIC };
  try {
    const cached = JSON.parse(localStorage.getItem("tm_fx2") || "null");
    if (cached && Date.now() - cached.t < 6 * 36e5) return { ...fb, ...cached.r, live: true };
    const j = await (await fetch("https://open.er-api.com/v6/latest/SAR")).json();
    if (j.result !== "success") throw 0;
    const r = {}; CODES.concat(["SAR"]).forEach((c) => { if (j.rates[c]) r[c] = 1 / j.rates[c]; });
    localStorage.setItem("tm_fx2", JSON.stringify({ t: Date.now(), r }));
    return { ...fb, ...r, live: true };
  } catch { return { ...fb, live: false }; }
}
const CSYM = { SAR: "ر.س", USD: "$", EUR: "€", GBP: "£", AED: "د.إ", KWD: "د.ك", BHD: "د.ب", QAR: "ر.ق", OMR: "ر.ع", JOD: "د.أ", EGP: "ج.م", TRY: "₺" };
const baseCur = () => ev.currency || "SAR";
const symOf = (c) => { if (CSYM[c]) return CSYM[c]; try { const p = new Intl.NumberFormat("en", { style: "currency", currency: c, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((x) => x.type === "currency"); return p ? p.value : c; } catch { return c; } };
const cs = () => symOf(baseCur());
const hasRate = (cu, r) => !!((r && r[cu]) || FALLBACK[cu]);
const FALLBACK = { ...STATIC };
const rateTo = (from, to, r) => ((r || FALLBACK)[from] || FALLBACK[from] || 1) / ((r || FALLBACK)[to] || FALLBACK[to] || 1);
const curName = (c) => (CURS.find((x) => x[0] === c) || [c, c])[1];

/* ───────── منتقي التاريخ ───────── */
const DP_DAYS = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];
// التقويم: ميلادي أو هجري (أم القرى). التاريخ ينحفظ ميلادي دائمًا، والاختيار للعرض فقط
const HIJRI = "ar-SA-u-ca-islamic-umalqura-nu-latn";
const calMode = () => { try { return localStorage.getItem("rm_cal") === "h" ? "h" : "g"; } catch { return "g"; } };
const HDAY = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric" });
const hDay = (d) => parseInt(HDAY.format(d), 10);
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fmtPick = (v) => (calMode() === "h" ? new Date(v + "T00:00").toLocaleDateString(HIJRI, { weekday: "long", year: "numeric", month: "long", day: "numeric" }) : fmtDate(v + "T00:00"));
const eqText = (v) => (v && calMode() === "h" ? `يوافق ${new Date(v + "T00:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { year: "numeric", month: "long", day: "numeric" })}` : "");
// [رمز، اسم، مفتاح، أقل طول، أكثر طول، أول رقم المسموح] بدون الصفر. السعودية أول وهي المختارة
const DIALS = [["SA", "السعودية", "966", 9, 9, "5"], ["AE", "الإمارات", "971", 9, 9, "5"], ["KW", "الكويت", "965", 8, 8, "4569"], ["QA", "قطر", "974", 8, 8, "3567"], ["BH", "البحرين", "973", 8, 8, "36"], ["OM", "عُمان", "968", 8, 8, "79"], ["EG", "مصر", "20", 10, 10, "1"], ["JO", "الأردن", "962", 9, 9, "7"], ["YE", "اليمن", "967", 9, 9, "7"], ["IQ", "العراق", "964", 10, 10, "7"], ["SY", "سوريا", "963", 9, 9, "9"], ["LB", "لبنان", "961", 7, 8, "378"], ["PS", "فلسطين", "970", 9, 9, "5"], ["SD", "السودان", "249", 9, 9, "19"], ["LY", "ليبيا", "218", 9, 9, "9"], ["TN", "تونس", "216", 8, 8, "2459"], ["DZ", "الجزائر", "213", 9, 9, "567"], ["MA", "المغرب", "212", 9, 9, "67"], ["TR", "تركيا", "90", 10, 10, "5"], ["GB", "بريطانيا", "44", 10, 10, "7"], ["US", "أمريكا / كندا", "1", 10, 10, "23456789"]];
const flagOf = (cc) => String.fromCodePoint(...[...cc].map((c) => 127397 + c.charCodeAt(0)));
const dialOf = (v) => DIALS.find((d) => String(v || "").startsWith("+" + d[2]));
const byCode = (c) => DIALS.find((d) => d[2] === c);
const startsText = (d) => (d[5].length > 5 ? "" : `تبدأ بـ ${[...d[5]].join(" أو ")}`);
const phoneRule = (d) => `${d[3] === d[4] ? d[3] : `${d[3]} أو ${d[4]}`} أرقام ${startsText(d)}`.trim();
const phoneMask = (d) => (d[5].length > 5 ? "x" : d[5][0]) + "x".repeat(d[4] - 1);
// يرتب اللي تكتبه: أرقام إنجليزية فقط، بدون الصفر ولا مفتاح الدولة
function cleanPhone(code, raw) {
  let v = toLatin(raw).replace(/[^\d+]/g, "");
  const intl = /^(\+|00)/.test(v) && DIALS.find((x) => v.replace(/^(\+|00)/, "").startsWith(x[2]));
  if (intl) { code = intl[2]; v = v.replace(/^(\+|00)/, "").slice(code.length); }
  v = v.replace(/\D/g, "").replace(/^0+/, "");
  const max = byCode(code)[4];
  if (v.startsWith(code) && (v.length > max || !byCode(code)[5].includes(code[0]))) v = v.slice(code.length).replace(/^0+/, "");
  return { code, v: v.slice(0, max) };
}
const phoneOk = (d, v) => v.length >= d[3] && v.length <= d[4] && d[5].includes(v[0]);
function phoneHint(code, v) {
  const d = byCode(code);
  if (!v) return ["", phoneRule(d)];
  if (!d[5].includes(v[0])) return ["bad", `الرقم لازم ${startsText(d) || "يكون صحيح"}`.replace("لازم تبدأ", "لازم يبدأ")];
  if (phoneOk(d, v)) return ["good", "✓ الرقم مكتمل"];
  const n = d[3] - v.length;
  return ["", n === 1 ? "باقي رقم واحد" : n === 2 ? "باقي رقمين" : n > 10 || n < 3 ? phoneRule(d) : `باقي ${n} أرقام`];
}
function phoneField(val) {
  const d = dialOf(val) || DIALS[0], num = dialOf(val) ? val.slice(d[2].length + 1) : "";
  const [cls, text] = phoneHint(d[2], num);
  return `<div class="f">رقم جوالك<div class="phf" dir="ltr"><span class="phcc"><b>${flagOf(d[0])} +${d[2]}</b> ▾<select name="dial" aria-label="مفتاح الدولة">${DIALS.map(([cc, n, c]) => `<option value="${c}" ${c === d[2] ? "selected" : ""}>${flagOf(cc)} ${n} +${c}</option>`).join("")}</select></span><input type="tel" name="phone" inputmode="tel" autocomplete="tel-national" placeholder="${phoneMask(d)}" aria-label="رقم جوالك" aria-describedby="phint" value="${esc(num)}"></div><small id="phint" class="phint ${cls}">${text}</small></div>`;
}
function bindPhone(form) {
  const update = () => {
    const { code, v } = cleanPhone(form.dial.value, form.phone.value), d = byCode(code);
    form.dial.value = code;
    if (form.phone.value !== v) form.phone.value = v;
    form.querySelector(".phcc b").textContent = `${flagOf(d[0])} +${code}`;
    form.phone.placeholder = phoneMask(d);
    const [cls, text] = phoneHint(code, v), hint = form.querySelector(".phint");
    hint.className = `phint ${cls}`; hint.textContent = text;
  };
  form.phone.addEventListener("input", update);
  form.phone.addEventListener("change", update);
  form.dial.addEventListener("change", update);
}
// يرجع الرقم بصيغة دولية +966…، أو فارغ لو غير صحيح
function fullPhone(code, raw) {
  const c = cleanPhone(code, raw);
  return phoneOk(byCode(c.code), c.v) ? `+${c.code}${c.v}` : "";
}
function dateField(name, val, label = "تاريخ المناسبة", past = false) {
  return `<div class="f dpf" ${past ? "data-past" : ""}>${label}<button type="button" class="dpbtn" data-dp aria-haspopup="dialog"><span class="${val ? "" : "ph"}">${val ? esc(fmtPick(val)) : "اختاري التاريخ"}</span><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg></button><input type="hidden" name="${name}" value="${esc(val || "")}"><div class="dppop" hidden></div></div>`;
}
function bindDate(root) {
  const wrap = root.querySelector(".dpf"), btn = wrap.querySelector(".dpbtn"), inp = wrap.querySelector("input"), pop = wrap.querySelector(".dppop");
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const monthStart = (d) => (calMode() === "h" ? addDays(d, 1 - hDay(d)) : new Date(d.getFullYear(), d.getMonth(), 1));
  const step = (n) => (calMode() === "h" ? monthStart(addDays(cur, n > 0 ? 31 : -1)) : new Date(cur.getFullYear(), cur.getMonth() + n, 1));
  let cur = monthStart(inp.value ? new Date(inp.value + "T00:00") : today);
  const eq = document.createElement("small");
  eq.className = "phint dpeq"; eq.textContent = eqText(inp.value); btn.after(eq);
  const draw = () => {
    const hj = calMode() === "h", first = cur.getDay();
    let days = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate();
    if (hj) { days = 28; while (hDay(addDays(cur, days)) !== 1) days++; }
    const title = cur.toLocaleDateString(hj ? HIJRI : "ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric" });
    let cells = "";
    for (let i = 0; i < first; i++) cells += "<span></span>";
    for (let d = 1; d <= days; d++) {
      const dt = addDays(cur, d - 1), v = iso(dt);
      cells += `<button type="button" class="dpd${v === inp.value ? " sel" : ""}${dt.getTime() === today.getTime() ? " now" : ""}" data-d="${v}" ${dt < today && !wrap.hasAttribute("data-past") ? "disabled" : ""}>${d}</button>`;
    }
    const seg = [["g", "ميلادي"], ["h", "هجري"]].map(([k, l]) => `<button type="button" data-cal="${k}" aria-pressed="${calMode() === k}">${l}</button>`).join("");
    pop.innerHTML = `<div class="dpseg">${seg}</div><div class="dph"><button type="button" class="dpn" data-n="-1" aria-label="الشهر السابق">‹</button><b>${title}</b><button type="button" class="dpn" data-n="1" aria-label="الشهر التالي">›</button></div><div class="dpg dpw">${DP_DAYS.map((x) => `<span>${x}</span>`).join("")}</div><div class="dpg">${cells}</div>`;
  };
  // تقليب الشهور: سحب بالإصبع أو الماوس، وعجلة الماوس. السحب لليمين = الشهر التالي
  const shift = (n) => {
    cur = step(n); draw();
    pop.querySelector(":scope > :last-child")?.animate([{ transform: `translateX(${-n * 40}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "ease-out" });
  };
  let sx = null, sy = 0, swiped = false, wheelAt = 0;
  pop.addEventListener("pointerdown", (e) => { sx = e.clientX; sy = e.clientY; swiped = false; });
  pop.addEventListener("pointermove", (e) => {
    if (sx === null) return;
    const mx = e.clientX - sx;
    if (Math.abs(mx) > 40 && Math.abs(mx) > Math.abs(e.clientY - sy)) { sx = null; swiped = true; shift(mx > 0 ? 1 : -1); }
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((t) => pop.addEventListener(t, () => (sx = null)));
  pop.addEventListener("click", (e) => { if (swiped) { swiped = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  pop.addEventListener("wheel", (e) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY;
    e.preventDefault();
    const now = Date.now(), fresh = now - wheelAt > 250;
    if (Math.abs(d) < 8) return;
    wheelAt = now; // سحبة اللمس الطويلة تقلب شهرًا واحدًا
    if (fresh) shift(d > 0 ? 1 : -1);
  }, { passive: false });
  wrap.addEventListener("click", (e) => { if (e.target === wrap) pop.hidden = true; }); // ضغطة على التعتيم تقفله
  btn.addEventListener("click", () => { pop.hidden = !pop.hidden; if (!pop.hidden) { draw(); pop.scrollIntoView({ block: "nearest", behavior: "smooth" }); } });
  pop.addEventListener("click", (e) => {
    const c = e.target.closest("[data-cal]");
    if (c) {
      const ref = inp.value ? new Date(inp.value + "T00:00") : addDays(cur, 14);
      try { localStorage.setItem("rm_cal", c.dataset.cal); } catch {}
      cur = monthStart(ref); draw();
      if (inp.value) btn.querySelector("span").textContent = fmtPick(inp.value);
      eq.textContent = eqText(inp.value);
      return;
    }
    const n = e.target.closest("[data-n]"), d = e.target.closest("[data-d]");
    if (n) { cur = step(Number(n.dataset.n)); draw(); }
    if (d && !d.disabled) { inp.value = d.dataset.d; const s = btn.querySelector("span"); s.textContent = fmtPick(inp.value); s.className = ""; eq.textContent = eqText(inp.value); pop.hidden = true; }
  });
  document.addEventListener("click", (e) => { if (!e.composedPath().includes(wrap)) pop.hidden = true; });
}

/* ───────── العرض ───────── */
function setupScreen() {
  const startType = "melka"; // الزواج مخفي حاليًا حتى تجهز أقسامه
  applyTheme();
  app.innerHTML = `${banner}<main class="center entry arched">${LOGO}<form id="s0" class="panel setup" novalidate>
    <svg class="bow" viewBox="70 -20 60 40" width="62" height="40" aria-hidden="true"><path d="M100 0C84-18 66-12 71-1C76 9 91 4 100 0C109 4 124 9 129-1C134-12 116-18 100 0M100 0Q93 9 83 14M100 0Q107 9 117 14"/></svg>
    <h1 class="wel">أهلًا بكِ</h1>
    <p class="welsub">مبروك، من هنا تبدأ تجهيزات ملكتك</p>
    ${editor ? "" : `<label class="f">رمز التعديل (من رسالة المنظّمة)<input type="password" name="pin" inputmode="numeric" autocomplete="off" required></label>`}
    <input type="hidden" name="type" value="${esc(startType)}">
    <label class="f">اسمك<input type="text" name="bride" maxlength="30" autocomplete="off" placeholder="مثال: سارة"></label>
    ${phoneField(ev.bridePhone || "")}
    <div class="when">${dateField("date", (ev.eventDate || "").slice(0, 10))}${timeField(evTime(), "الوقت", true)}</div>
    <p id="err" role="alert" style="color:var(--danger);margin:8px 0 0"></p>
    <div class="actions"><button class="btn">توليد مساحتي</button></div></form></main>`;
  const form = $("#s0");
  bindDate(form);
  bindTime(form);
  bindPhone(form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    if (!String(f.get("bride") || "").trim()) { form.bride.focus(); return ($("#err").textContent = "اكتبي اسمك"); }
    const phone = fullPhone(String(f.get("dial")), String(f.get("phone") || ""));
    if (!phone) { form.phone.focus(); return ($("#err").textContent = `رقم الجوال: ${phoneRule(byCode(form.dial.value))}`); }
    if (!f.get("date")) return ($("#err").textContent = "اختاري تاريخ المناسبة");
    if (!f.get("time")) return ($("#err").textContent = "اختاري وقت المناسبة");
    if (!editor) {
      const ok = await store.unlock(id, String(f.get("pin") || "").trim()).catch(() => false);
      if (!ok) return ($("#err").textContent = "رمز التعديل غير صحيح");
      editor = true;
    }
    const t = TYPES.find((x) => x.id === f.get("type")), tpl = TEMPLATES.find((x) => x.id === t.id);
    const bride = String(f.get("bride") || "").trim();
    Object.assign(ev, { title: bride ? (t.id === "melka" ? `ملكة ${bride}` : `زواج ${bride}`) : t.label, subtitle: tpl.subtitle, bridePhone: phone, templateId: t.id, eventDate: atTime(f.get("date"), f.get("time")), theme: { ...BRAND_THEME }, setupDone: true, ...instantiate(tpl) });
    try { await store.saveEvent(id, pickSaved()); } catch { return ($("#err").textContent = "تعذر الحفظ، حاولي مرة أخرى"); }
    syncExpiry();
    render();
  });
}
// يربط انتهاء الرابط بموعد المناسبة كلما تغيّر التاريخ
let lastSched = "";
const syncExpiry = () => { if (!ev.eventDate || ev.eventDate === lastSched) return; lastSched = ev.eventDate; store.scheduleExpiry(id, ev.eventDate).catch(() => { lastSched = ""; }); };
const pickSaved = () => ({ templateId: ev.templateId || "",
  title: ev.title, subtitle: ev.subtitle || "", eventDate: ev.eventDate, venue: ev.venue || "", guests: ev.guests || 0, budgetTotal: ev.budgetTotal || 0, currency: ev.currency || "SAR",
  address: ev.address || "", mapUrl: ev.mapUrl || "", contactName: ev.contactName || "", contactPhone: ev.contactPhone || "", bridePhone: ev.bridePhone || "", dressCode: ev.dressCode || "",
  notes: ev.notes || "", officiant: ev.officiant || "", officiantPhone: ev.officiantPhone || "", schedule: ev.schedule || [], theme: ev.theme || { ...BRAND_THEME },
  setupDone: !!ev.setupDone, cards: ev.cards, checklist: ev.checklist, catsCustom: ev.catsCustom || [], secCustom: ev.secCustom || [], secEdit: ev.secEdit || {}, vendors: ev.vendors || [],
});

let view = "items";
const openGroups = new Set(), openItems = new Set(); let groupsInit = false, itemsBy = null, openSec = null;
const svg = (d) => `<svg class="ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = { dress: "M12 6a2 2 0 1 0-2-2M12 6v2l8 6a1.5 1.5 0 0 1-.9 2.7H4.9A1.5 1.5 0 0 1 4 14l8-6", venue: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 10h.01M15 10h.01", cup: "M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M7 3v2M11 3v2M15 3v2", camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7", bag: "M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2", user: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1", pen: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4", back: "M9 6l6 6-6 6" };
const SEC_ICON = { "الإطلالة والجمال": svg(IC.dress), "المكان والتنظيم": svg(IC.venue), "الضيافة والمدعوون": svg(IC.cup), "التوثيق": svg(IC.camera), "شنطة الملكة": svg(IC.bag), "متابعة تجهيزات العريس": svg(IC.user) };
IC.note = "M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2M8 8h6M8 12h3M20 7a1.8 1.8 0 0 1 2 3l-7 7-3 1 1-3z"; IC.trash = "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5";
const LIB = { dress: IC.dress, venue: IC.venue, cup: IC.cup, camera: IC.camera, bag: IC.bag, user: IC.user,
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  gift: "M4 11h16v9H4zM3 8h18v3H3zM12 8v12M12 8c-2 0-4-1-4-3a2 2 0 0 1 4 1 2 2 0 0 1 4-1c0 2-2 3-4 3",
  music: "M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3M19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3",
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  cake: "M4 20h16v-7H4zM6 13V9h12v4M12 9V6M12 4v.01",
  car: "M3 15l2-6h14l2 6v4h-3v-2H6v2H3zM7 15h.01M17 15h.01",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 17v4M17 19h4",
  ring: "M12 20a6 6 0 1 0 0-12 6 6 0 0 0 0 12M9 5l3 3 3-3-1.5-2h-3z",
  mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3M6 11a6 6 0 0 0 12 0M12 17v4",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  flower: "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4M12 10a3.2 3.2 0 1 1 0-6 3.2 3.2 0 0 1 0 6M14 12a3.2 3.2 0 1 1 6 0 3.2 3.2 0 0 1-6 0M12 14a3.2 3.2 0 1 1 0 6 3.2 3.2 0 0 1 0-6M10 12a3.2 3.2 0 1 1-6 0 3.2 3.2 0 0 1 6 0",
  scissors: "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8.2 8.2 20 20M8.2 15.8 20 4",
  lipstick: "M8 21h8v-8H8zM9 13V9h6v4M10 9V5l4-2v6",
  shoe: "M3 6c3 5 7 8 12 9l5 2c1 .5 1 2-.5 2H13c-2-1-3-3-5-3H5v4H3zM5 16c-1-3-2-6-2-10",
  diamond: "M6 3h12l4 6-10 12L2 9zM2 9h20M9 3 7 9l5 12 5-12-2-6",
  perfume: "M7 10h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M10 10V6h4v4M9 3h6v3H9M12 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
  envelope: "M3 6h18v13H3zM3 7l9 7 9-7",
  food: "M5 3v6a3 3 0 0 0 6 0V3M8 3v18M19 21V3c-3 1-4 5-4 10h4",
  wallet: "M4 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11M16 13h4",
  plane: "M10.5 13.5 3 11l1.5-1.5 8 .5 5-5.5c1-1 3-1.500 3.500-1s0 2.5-1 3.500L14.500 12l.5 8-1.500 1.500-2.500-7.500L7.500 17.500V20L6 21l-1-3-3-1 1-1.500h2.500z",
  suitcase: "M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1M9 8V5h6v3M8 8v12M16 8v12",
  leaf: "M5 19C4 10 10 4 20 4c0 10-6 16-15 15zM5 19c3-5 6-8 10-10",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2 20c0-4 3-6 7-6s7 2 7 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.500c2.500.8 4 2.700 4 5.500" };
// الأقسام الأساسية يقدر يتغير اسمها وأيقونتها أو تنحذف (التعديلات في secEdit)
const BASE_IC = ["dress", "venue", "cup", "camera", "bag", "user"];
const baseSecs = () => MELKA_SECTIONS.map((b, i) => ({ base: b, n: ev.secEdit?.[b]?.n || b, ic: ev.secEdit?.[b]?.ic || BASE_IC[i], off: !!ev.secEdit?.[b]?.off })).filter((x) => !x.off);
const findSec = (n) => (ev.secCustom || []).find((x) => x.n === n) || baseSecs().find((x) => x.n === n);
const secIcon = (g) => { const x = findSec(g); return x ? svg(LIB[x.ic] || LIB.list) : SEC_ICON[g] || svg(LIB.list); };
const allSecs = () => [...baseSecs().map((x) => x.n), ...(ev.secCustom || []).map((x) => x.n)];
const picOf = () => true;
const secOf = (c) => c.sec || MELKA_SEC[c.id] || (c.id.startsWith("b_") ? "شنطة الملكة" : "") || c.cat || (c.group === LEGACY_GROUP ? GROUP_DEFAULT : c.group) || GROUP_DEFAULT;
const keyOf = (c) => (itemsBy === "sec" ? secOf(c) : (c.group === LEGACY_GROUP ? GROUP_DEFAULT : c.group) || GROUP_DEFAULT);
const nf = (n) => Number(n || 0).toLocaleString("ar-SA-u-nu-latn");
const GROUP_DEFAULT = "إضافات", LEGACY_GROUP = "عناصر إضافية";

const costOf = (c) => Number(c.cost || c.budget) || 0;
const paidOf = (c) => Math.min(Number(c.paid) || 0, costOf(c));
const payState = (c) => (paidOf(c) >= costOf(c) ? "full" : paidOf(c) > 0 ? "part" : "none");
const payText = (c) => ({ full: "✓ مدفوع", part: `باقي ${nf(costOf(c) - paidOf(c))}`, none: "ما اندفع" })[payState(c)];
const HINT_KEY = "rm_edithint";
const HINT_ICONS = [
  ["التكلفة", "M3 7c0-1.7 2.7-3 6-3s6 1.3 6 3s-2.7 3-6 3s-6-1.3-6-3zM3 7v4c0 1.7 2.7 3 6 3M3 11v4c0 1.7 2.7 3 6 3M9 14c0-1.7 2.7-3 6-3s6 1.3 6 3s-2.7 3-6 3s-6-1.3-6-3zM9 14v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-4"],
  ["الموعد", "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"],
  ["ملاحظات", "M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2M8 8h6M8 12h3M20 7a1.8 1.8 0 0 1 2 3l-7 7-3 1 1-3z"],
];
const hintSeen = () => { try { return !!localStorage.getItem(HINT_KEY); } catch { return false; } };
function itemHtml(c) {
  const isDone = c.status === "done";
  const subs = (c.subs?.length ? `<ul class="subs">${c.subs.map((x) => `<li data-s="${x.id}">${editor ? `<button type="button" class="grip" aria-label="اسحبي لإعادة الترتيب" title="اسحبي لإعادة الترتيب">⠿</button>` : ""}<label><input type="checkbox" ${x.done ? "checked" : ""} ${editor ? "" : "disabled"} data-act="sub" data-c="${c.id}" data-s="${x.id}">${esc(x.t)}</label>${editor ? `<button class="x" data-act="subdel" data-c="${c.id}" data-s="${x.id}" aria-label="حذف الخطوة">×</button>` : ""}</li>`).join("")}</ul>` : "") + (editor ? `<form class="subadd" data-act="subadd" data-c="${c.id}"><input type="text" name="t" placeholder="إضافة خطوة" aria-label="إضافة خطوة" enterkeyhint="done"></form>` : "");
  const subDone = c.subs?.length ? `${c.subs.filter((s) => s.done).length}/${c.subs.length}` : "";
  const rows = [
    c.date && ["📅", esc(c.date)],
        c.link && ["🔗", `<a class="btnlink" href="${esc(c.link)}" target="_blank" rel="noopener">فتح الحساب / الرابط</a>`],
    (c.supplier || c.phone) && ["🏪", `${esc(c.supplier || "")} ${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" dir="ltr">${esc(c.phone)}</a>` : ""}`],
    c.note && ["📝", esc(c.note)],
  ].filter(Boolean);
  return `<details class="item ${c.status}" data-i="${c.id}" ${openItems.has(c.id) ? "open" : ""}>
    <summary>
      ${editor ? `<button class="tick ${isDone ? "" : "off"}${c.id === justDone ? " pop" : ""}"${c.id === justDone ? ` style="animation-delay:-${Date.now() - justAt}ms"` : ""} data-act="toggle" data-c="${c.id}" aria-label="تبديل الحالة" aria-pressed="${isDone}">✓</button>` : `<span class="tick ${isDone ? "" : "off"}" aria-hidden="true">✓</span>`}
      <span class="it"><b>${esc(c.title)}</b><span class="badges">${c.when ? `<em class="bdg">${esc(c.when)}</em>` : ""}${costOf(c) ? `<em class="bdg pay-${payState(c)}">${nf(costOf(c))} ${cs()} · ${payText(c)}${c.fx ? ` <small>(${nf(c.fx.amt)} ${esc(c.fx.cur)})</small>` : ""}</em>` : ""}${itemsBy === "time" ? `<em class="bdg sec">${esc(secOf(c))}</em>` : ""}</span></span>
      ${subDone ? `<span class="chip">${subDone}</span>` : ""}
      <span class="chev" aria-hidden="true">‹</span>
    </summary>
    <div class="idet">
      ${subs}
      ${rows.map(([i, v]) => `<div class="meta">${i} ${v}</div>`).join("")}
      ${c.tip ? `<div class="tip">💡 ${esc(c.tip)}</div>` : ""}
      ${editor && !hintSeen() ? `<div class="edbubble">${HINT_ICONS.map(([t, d]) => `<span>${svg(d)}<small>${t}</small></span>`).join("")}</div>` : ""}
      ${editor ? `<div class="iact"><button class="ibtn icon" data-act="edit" data-c="${c.id}" aria-label="تعديل وإضافة التفاصيل" title="تعديل وإضافة التفاصيل">${svg(IC.note)}</button><button class="ibtn icon del" data-act="delcard" data-c="${c.id}" aria-label="حذف" title="حذف">${svg(IC.trash)}</button></div>` : ""}
    </div></details>`;
}

function itemsView(cards) {
  itemsBy = isMelka() ? "sec" : "time";
  const shown = cards;
  const groups = [];
  cards.forEach((c) => { const g = keyOf(c); if (!groups.find((x) => x.g === g)) groups.push({ g, all: [], list: [] }); });
  if (itemsBy === "sec" && isMelka()) [...baseSecs().filter((x) => ev.secEdit?.[x.base]), ...(ev.secCustom || [])].forEach((s) => { if (!groups.find((x) => x.g === s.n)) groups.push({ g: s.n, all: [], list: [] }); });
  if (itemsBy === "sec" && isMelka()) groups.sort((a, b) => { const i = allSecs().indexOf(a.g), j = allSecs().indexOf(b.g); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
  cards.forEach((c) => { const o = groups.find((x) => x.g === keyOf(c)); o.all.push(c); if (shown.includes(c)) o.list.push(c); });
  if (!groupsInit) { // أول مرة: نفتح أول قسم فيه عناصر باقية
    const first = groups.find((x) => x.all.some((c) => c.status !== "done")) || groups[0];
    if (first) openGroups.add(first.g); groupsInit = true;
  }
  const by0 = "";
  if (itemsBy === "sec" && isMelka()) {
    const cur = groups.find((x) => x.g === openSec);
    if (!cur) {
      const anyDone = cards.some((c) => c.status === "done");
      return `${by0}${anyDone ? "" : `<p class="starthint">خذيها خطوة خطوة. افتحي أي قسم وابدئي ترتيبك.</p>`}<div class="seccards">${groups.map(({ g, all }) => {
        const d = all.filter((c) => c.status === "done").length, p = all.length ? Math.round((d / all.length) * 100) : 0;
        const full = all.length > 0 && d === all.length;
        return `<button class="seccard" data-act="opensec" data-g="${esc(g)}">${full ? `<span class="sdone" aria-label="القسم مكتمل">✓</span>` : ""}<span class="sico">${secIcon(g)}</span><b>${esc(g)}</b><span class="mini"><i style="width:${p}%"></i></span><small>${d} من ${all.length}</small></button>`;
      }).join("")}</div>${editor ? `<div class="addrow"><button class="btn" data-act="addsec">+ إضافة قسم</button></div>` : ""}`;
    }
    const d = cur.all.filter((c) => c.status === "done").length;
    const pc = cur.all.length ? Math.round((d / cur.all.length) * 100) : 0;
    return `<div class="sechead secnav"><button class="secbtn" data-act="opensec" data-g="" aria-label="رجوع للأقسام" title="رجوع للأقسام">${svg("M5 12h14M13 6l6 6-6 6")}</button>${editor && findSec(cur.g) ? `<button class="secbtn" data-act="editsec" data-g="${esc(cur.g)}" aria-label="تعديل القسم" title="تعديل القسم">${svg("M4 20h4L19 9l-4-4L4 16zM13 7l4 4")}</button>` : ""}</div>
      <div class="sechead2"><h2>${secIcon(cur.g)}${esc(cur.g)}</h2><span class="gcount">${d} من ${cur.all.length} منجز</span></div>
      <div class="bar" aria-label="تقدم القسم"><i style="width:${pc}%"></i></div>
      
      <div class="list" style="margin-top:10px">${[...cur.list].sort((a, b) => (a.status === "done") - (b.status === "done")).map(itemHtml).join("") || `<p class="muted" style="text-align:center;margin:24px 0">القسم فاضي، أضيفي أول شي هنا.</p>`}</div>
      ${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ أضيفي للقسم</button></div>` : ""}`;
  }
  const only = groups.length === 1;
  const body = groups.filter((x) => x.list.length).map(({ g, all, list }) => {
    const d = all.filter((c) => c.status === "done").length, p = Math.round((d / all.length) * 100);
    return `<details class="grp" data-g="${esc(g)}" ${only || openGroups.has(g) || filter !== "all" ? "open" : ""}>
      <summary><span class="gname">${esc(g)}</span><span class="mini"><i style="width:${p}%"></i></span><span class="gcount">${d}/${all.length}</span><span class="chev" aria-hidden="true">‹</span></summary>
      <div class="list">${list.map(itemHtml).join("")}</div></details>`;
  }).join("");
  const by = isMelka() ? by0 : "";
  return `${by}
    ${body || `<p class="muted" style="text-align:center;margin:30px 0">القسم فاضي، أضيفي أول شي هنا.</p>`}
    ${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ أضيفي للقسم</button></div>` : ""}`;
}

/* ───────── المهام: أجندة وتقويم ───────── */
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDay = (s) => new Date(s + "T00:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long" });
const fmtTime = (t) => (t ? new Date("2000-01-01T" + t).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit" }) : "");
let taskMode = "agenda", calMonth = new Date(), selDay = null;
const DAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

const CATS = [
  { id: "care", ph: "جلسة تنظيف بشرة", n: "عناية وجمال", c: "#8450ad", ex: "ليزر، حمام مغربي، منكير وبدكير، تنظيف البشرة" },
  { id: "fit", ph: "بروفة الفستان", n: "بروفات وتعديل", c: "#d33f49", ex: "قياس الفستان، تجربة الكعب، بروفة الميك أب" },
  { id: "pick", ph: "استلام المسكة", n: "استلام وتسليم", c: "#3a78c2", ex: "استلام الفستان، المسكة، التوزيعات" },
  { id: "book", ph: "تأكيد حجز المصورة", n: "حجوزات وتأكيدات", c: "#2f9461", ex: "حجز المصورة، الكوشة، الضيافة، تأكيد المواعيد" },
  { id: "pay", ph: "عربون الكوشة", n: "دفعات ومستحقات", c: "#b85c0e", ex: "عربون الفستان أو المصورة، تصفية الحساب" },
  { id: "rem", ph: "تجهيز شنطة الملكة", n: "تذكيرات وتحضيرات", c: "#6f6873", ex: "شنطة يوم الملكة، عدد الضيوف، الأغاني" },
];
let calFilter = "all";
const isMelka = () => ev.templateId === "melka";
const allCats = () => [...CATS, ...(ev.catsCustom || [])];
const catOf = (k) => allCats().find((x) => x.id === k.cat) || CATS[5];
const kcolor = (k) => (isMelka() ? catOf(k).c : k.kind === "appt" ? "var(--mauve)" : "var(--todo-soft)");

function taskRow(k) {
  if (k.pseudo) return `<li class="evrow"><span class="evi">${k.icon}</span><span>${esc(k.t)}<small class="muted"> · ${esc(fmtDay(k.date))}${k.time ? " · " + esc(fmtTime(k.time)) : ""}</small></span></li>`;
  const when = k.time ? fmtTime(k.time) : "";
  const tag = isMelka() ? `<i class="ctag" style="background:${kcolor(k)}">${esc(catOf(k).n)}</i>` : "";
  return `<li class="${k.done ? "d" : ""}" style="border-inline-start:5px solid ${kcolor(k)}"><input type="checkbox" ${k.done ? "checked" : ""} ${editor ? "" : "disabled"} data-act="chk" data-id="${k.id}" aria-label="${esc(k.t)}">
    <span class="tt" ${editor ? `data-act="edittask" data-id="${k.id}" role="button" tabindex="0"` : ""}>${esc(k.t)}<small class="muted">${tag}${esc(when)}</small></span>
    ${editor ? `<button class="x" data-act="delchk" data-id="${k.id}" aria-label="حذف">×</button>` : ""}</li>`;
}

function catFields(k = {}) {
  if (!isMelka()) return `<label class="f">اختيار التصنيف<select name="kind"><option value="task" ${k.kind !== "appt" ? "selected" : ""}>مهمة / تذكير</option><option value="appt" ${k.kind === "appt" ? "selected" : ""}>موعد</option></select></label>`;
  return `<label class="f">اختيار التصنيف<select name="cat">${allCats().map((c) => `<option value="${c.id}" ${(k.cat || "rem") === c.id ? "selected" : ""}>${esc(c.n)}</option>`).join("")}</select></label>`;
}
function readCat(f, k) {
  if (isMelka()) k.cat = f.get("cat") || "rem"; else k.kind = f.get("kind") || "task";
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const colorTaken = (h) => allCats().some((c) => { const a = rgb(c.c), b = rgb(h); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 40; });
const hex = (h, sat, l) => { const a = sat * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return "#" + f(0) + f(8) + f(4); };
const minDist = (h) => Math.min(...allCats().map((c) => { const a = rgb(c.c), b = rgb(h); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }));
const freeColor = () => { let best = "#444444", bd = -1; for (const l of [0.42, 0.55]) for (let h = 0; h < 360; h += 10) { const c = hex(h, 0.65, l), d = minDist(c); if (d > bd) { bd = d; best = c; } } return best; };

function tasksView() {
  const all = ev.checklist || [];
  const list = all.filter((k) => k.date && (!isMelka() || calFilter === "all" || (k.cat || "rem") === calFilter));
  const today = isoDay(new Date());
  const T = TYPES.find((x) => x.id === ev.templateId);
  const evDay = ev.eventDate ? ev.eventDate.slice(0, 10) : "";
  if (!selDay) selDay = today;
  const y = calMonth.getFullYear(), m = calMonth.getMonth();
  const first = new Date(y, m, 1), lead = first.getDay(), days = new Date(y, m + 1, 0).getDate();
  const byDay = {}; list.forEach((k) => (byDay[k.date] ||= []).push(k));
  Object.values(byDay).forEach((a) => a.sort((p, q) => (p.time || "99").localeCompare(q.time || "99")));
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(`<span class="day empty"></span>`);
  for (let d = 1; d <= days; d++) {
    const s = `${y}-${pad(m + 1)}-${pad(d)}`, a = byDay[s] || [];
    const chips = a.slice(0, 2).map((k) => `<em class="chip ${k.done ? "dn" : ""}" style="background:${kcolor(k)};color:${!isMelka() && k.kind !== "appt" ? "var(--ink)" : "#fff"}">${esc(k.t)}</em>`).join("");
    cells.push(`<button class="day ${s === today ? "today" : ""} ${s === selDay ? "sel" : ""} ${s === evDay ? "evd" : ""}" data-act="calday" data-d="${s}" aria-label="${esc(fmtDay(s))}${a.length ? ` — ${a.length} مهام` : ""}">
      <b>${d}</b>${chips}${a.length > 2 ? `<small>+${a.length - 2}</small>` : ""}</button>`);
  }
  const dayItems = [...(byDay[selDay] || [])];
  const bigDay = isMelka() && !!evDay && selDay === evDay;
  if (T && !bigDay && selDay === evDay) dayItems.unshift({ pseudo: true, icon: T.icon, t: `يوم ${T.label}`, date: evDay, time: evTime() });
  const filters = isMelka() ? `<div class="cfilter" role="group" aria-label="تصفية حسب التصنيف">
      <button data-act="cfilter" data-k="all" aria-pressed="${calFilter === "all"}">الكل</button>
      ${allCats().map((c) => `<button class="cdot" data-act="cfilter" data-k="${c.id}" aria-pressed="${calFilter === c.id}" aria-label="${esc(c.n)}" title="${esc(c.n)}"><span class="dot" style="background:${c.c}"></span><span class="cn">${esc(c.n)}</span></button>`).join("")}<button data-act="newcatopen" class="addcat" aria-label="تصنيف جديد" title="تصنيف جديد"><span aria-hidden="true">+</span><span class="cn">تصنيف جديد</span></button></div>` : "";
  const legend = isMelka() ? `<details class="legend"><summary>ما معنى الألوان؟</summary><div class="lgrid">${allCats().map((c) => `<p><span class="dot" style="background:${c.c}"></span><b>${esc(c.n)}</b>${c.ex ? ` — <span class="muted">${c.ex}</span>` : ""}</p>`).join("")}<p class="muted">لون خاص بك؟ اختاري «➕ تصنيف جديد».</p></div></details>` : "";
  const HRT = "M12 21C5.5 15.6 2 12.1 2 8a5 5 0 0 1 10-1.2A5 5 0 0 1 22 8c0 4.1-3.5 7.6-10 13z";
  const evSay = bigDay ? `<p class="evsay"><span>يوم ملكتك</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HRT}"/></svg></p>` : "";
  const evWish = `<div class="evwish"><svg viewBox="0 0 34 30" aria-hidden="true"><g transform="translate(3 5)"><path d="${HRT}"/></g><path d="M28 1l1.2 3.3L32.5 5.5l-3.3 1.2L28 10l-1.2-3.3L23.5 5.5l3.3-1.2zM6 17l.9 2.6 2.6.9-2.6.9L6 24l-.9-2.6-2.6-.9 2.6-.9z"/></svg><b>الله يتمم لك على خير</b></div>`;
  return `<div class="calpage">${filters}<div class="calmain">${legend}<div class="calhead"><button class="x" data-act="calnav" data-k="1" aria-label="الشهر التالي" style="color:var(--ink)">‹</button>
      <b>${esc(first.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric" }))}</b>
      <button class="x" data-act="calnav" data-k="-1" aria-label="الشهر السابق" style="color:var(--ink)">›</button></div>
    <div class="cal"><div class="cw">${DAYS.map((d) => `<span>${d}</span>`).join("")}</div><div class="cg">${cells.join("")}</div></div></div>
    <div class="calside">
    <h3 class="bk">${esc(fmtDay(selDay))}${selDay === today ? " · اليوم" : ""}${dayItems.length > 1 ? `<span class="dcount">${dayItems.length === 2 ? "موعدين" : `${dayItems.length} ${dayItems.length < 11 ? "مواعيد" : "موعد"}`}</span>` : ""}</h3>
    ${evSay}
    ${dayItems.length ? `<ul class="check daylist" data-day="${esc(selDay)}">${dayItems.map(taskRow).join("")}</ul>` : bigDay ? evWish : all.some((k) => k.date) ? `<p class="quietday">يوم رايق بدون مواعيد</p>` : emptyBox(EI.cal, "يوم هادئ بدون مواعيد", "ما عندك مهام مسجلة لهذا اليوم، تقدري تضيفين أي موعد أو مهمة من زر «أضيفي موعد».")}
    ${editor ? `<button type="button" class="btn caladd" data-act="addtask">+ أضيفي موعد</button>` : ""}</div></div>`;
}

function confirmDlg(title, text, okLabel, onOk) {
  openDlg(`<form method="dialog" id="cfm"><h3>${esc(title)}</h3><p>${esc(text)}</p>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn danger">${esc(okLabel)}</button></div></form>`);
  $("#cfm").addEventListener("submit", () => { onOk(); });
}

function delCatDialog(cid, back) {
  const c = (ev.catsCustom || []).find((x) => x.id === cid); if (!c) return;
  const n = (ev.checklist || []).filter((k) => k.cat === cid).length;
  openDlg(`<form method="dialog" id="dcf"><h3>حذف التصنيف</h3>
    <p>سيتم حذف تصنيف «${esc(c.n)}».${n ? ` ${n} مهمة فيه ستنتقل إلى «تذكيرات وتحضيرات» ولن تُحذف.` : ""}</p>
    <div class="actions"><button type="button" class="btn ghost" ${back ? "data-back" : "data-close"}>إلغاء</button><button class="btn danger">حذف التصنيف</button></div></form>`);
  if (back) $("#dcf [data-back]").onclick = back;
  $("#dcf").addEventListener("submit", (e) => {
    (ev.checklist || []).forEach((k) => { if (k.cat === cid) k.cat = "rem"; });
    ev.catsCustom = ev.catsCustom.filter((x) => x.id !== cid);
    if (calFilter === cid) calFilter = "all";
    persist(); toast("تم حذف التصنيف");
    if (back) { e.preventDefault(); back(); }
  });
}

function newSecDialog(editName) {
  const cur = editName ? findSec(editName) : null;
  if (editName && !cur) return;
  let ic = cur ? cur.ic : "heart";
  openDlg(`<form method="dialog" id="nsf"><h3>${cur ? "تعديل القسم" : "إضافة قسم"}</h3>
    <label class="f">اسم القسم<input type="text" id="nsname" value="${esc(cur ? cur.n : "")}" required></label>
    <div class="f">الأيقونة<div class="iconpick" role="radiogroup" aria-label="الأيقونة">${Object.entries(LIB).sort(([a], [b]) => (b === "heart") - (a === "heart")).map(([k, d]) => `<button type="button" class="ipk" role="radio" data-ic="${k}" aria-checked="${k === ic}">${svg(d)}</button>`).join("")}</div></div>
    <div class="actions">${cur ? `<button type="button" class="btn danger" id="delsec">حذف</button>` : ""}<button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">${cur ? "حفظ" : "إضافة"}</button></div></form>`);
  $("#nsf").querySelector(".iconpick").onclick = (e) => { const b = e.target.closest(".ipk"); if (!b) return; ic = b.dataset.ic; $("#nsf").querySelectorAll(".ipk").forEach((x) => x.setAttribute("aria-checked", String(x === b))); };
  $("#nsf").addEventListener("submit", (e) => {
    const n = $("#nsname").value.trim();
    if (!n) { e.preventDefault(); return toast("اكتبي اسم القسم"); }
    if (allSecs().includes(n) && (!cur || n !== cur.n)) { e.preventDefault(); return toast("هذا القسم موجود"); }
    if (cur) {
      if (n !== cur.n) { ev.cards.forEach((c) => { if (secOf(c) === cur.n) c.sec = n; }); if (openSec === cur.n) openSec = n; }
      if (cur.base) (ev.secEdit ||= {})[cur.base] = { n, ic };
      else { cur.n = n; cur.ic = ic; }
      persist(); toast("تم حفظ القسم ✓");
    } else { (ev.secCustom ||= []).push({ id: "s_" + uid(), n, ic }); persist(); toast("تمت إضافة القسم ✓"); }
  });
  if (cur) $("#delsec").onclick = () => {
    const k = ev.cards.filter((c) => secOf(c) === cur.n).length, rest = allSecs().filter((x) => x !== cur.n);
    if (!rest.length) return toast("لازم يبقى قسم واحد على الأقل");
    const venue = baseSecs().find((x) => x.base === MELKA_SECTIONS[1] && x.n !== cur.n), to = venue ? venue.n : rest[0];
    openDlg(`<form method="dialog" id="dsf"><h3>حذف القسم</h3>
      <p>سيتم حذف قسم «${esc(cur.n)}».${k ? ` ما فيه (${k}) سينتقل إلى «${to}» ولن يُحذف.` : ""}</p>
      <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn danger">حذف القسم</button></div></form>`);
    $("#dsf").addEventListener("submit", () => {
      ev.cards.forEach((c) => { if (secOf(c) === cur.n) c.sec = to; });
      if (cur.base) (ev.secEdit ||= {})[cur.base] = { off: true };
      else ev.secCustom = ev.secCustom.filter((x) => x !== cur);
      openSec = null;
      persist(); toast("تم حذف القسم");
    });
  };
  setTimeout(() => $("#nsname")?.focus(), 50);
}

const sheetHead = (title, sub) => `<div class="shd"><div><h3>${title}</h3>${sub ? `<small>${sub}</small>` : ""}</div><button type="button" class="x" data-close aria-label="إغلاق">×</button></div>`;

// القوائم تطفو فوق النافذة: ما تكبّرها ولا تحركها
function floatLists(form) {
  const all = [...form.querySelectorAll(".catdd")];
  all.forEach((d) => d.addEventListener("toggle", () => {
    if (!d.open) return;
    all.forEach((x) => x !== d && (x.open = false));
    const list = d.querySelector(".ddlist"), r = d.querySelector("summary").getBoundingClientRect();
    list.style.maxHeight = "";
    Object.assign(list.style, { left: r.left + "px", width: r.width + "px" });
    const h = Math.min(list.scrollHeight + 2, d.classList.contains("tsel") ? 240 : 1e4), below = innerHeight - r.bottom - 12, above = r.top - 12;
    const up = h > below && above > below, max = Math.min(h, up ? above : below);
    Object.assign(list.style, { maxHeight: max + "px", top: (up ? r.top - max - 6 : r.bottom + 6) + "px" });
  }));
  form.addEventListener("click", (e) => all.forEach((d) => !d.contains(e.target) && (d.open = false)));
  dlg.onscroll = () => all.forEach((d) => (d.open = false));
}

const CLOCK = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
// عجلة الوقت: ثلاثة أعمدة تنسحب فوق وتحت
const WH = 40; // ارتفاع السطر
const isPhone = () => innerWidth < 600;
const evTime = () => { const d = String(ev.eventDate || ""); return d.endsWith("T00:00") ? "" : d.slice(11, 16); };
const atTime = (date, time) => `${date}T${time}${time === "00:00" ? ":00" : ""}`;
function timeField(v, title, req) {
  return req ? timeGrid(v, title) : isPhone() ? timeWheel(v, title, req) : timeSelects(v, title, req);
}
// الكمبيوتر: ثلاث قوائم صغيرة (الساعة يمين، ثم الدقيقة، ثم صباحًا/مساءً)
function timeSelects(v, title = "الوقت (اختياري)", req = false) {
  const [H, M] = v ? v.split(":").map(Number) : [null, null];
  const sel = (name, label, val, cur, items) => `<details class="catdd tsel" data-k="${name}" data-val="${val ?? ""}"><summary aria-label="${label}"><b class="${val === null ? "none" : ""}">${cur}</b><em aria-hidden="true"></em></summary><div class="ddlist">${items.map(([x, t]) => `<button type="button" data-v="${x}" aria-pressed="${x === val}">${t}</button>`).join("")}</div></details>`;
  const mins = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  return `<div class="f"><span>${title}</span><input type="hidden" name="time" value="${esc(v)}"><div class="tsels">
    ${sel("h", "الساعة", H === null ? null : H % 12 || 12, H === null ? "ساعة" : H % 12 || 12, [...(req ? [] : [["", "بدون وقت"]]), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => [h, h])])}
    ${sel("m", "الدقيقة", M, M === null ? "دقيقة" : pad(M), mins.map((m) => [m, pad(m)]))}
    ${sel("p", "صباحًا أو مساءً", H === null || H >= 12 ? 12 : 0, H === null || H >= 12 ? "مساءً" : "صباحًا", [[0, "صباحًا"], [12, "مساءً"]])}
  </div></div>`;
}
function bindSelects(form) {
  const input = form.querySelector("[name=time]"), box = Object.fromEntries([...form.querySelectorAll(".tsel")].map((d) => [d.dataset.k, d]));
  const set = (k, val) => {
    const d = box[k], b = d.querySelector("summary b"), item = d.querySelector(`[data-v="${val}"]`);
    d.dataset.val = val ?? ""; b.classList.toggle("none", val === null);
    b.textContent = val === null ? (k === "h" ? "ساعة" : "دقيقة") : item ? item.textContent : pad(val);
    d.querySelectorAll("[data-v]").forEach((x) => x.setAttribute("aria-pressed", x === item && val !== null));
  };
  Object.entries(box).forEach(([k, d]) => d.querySelectorAll("[data-v]").forEach((btn) => (btn.onclick = () => {
    set(k, btn.dataset.v === "" ? null : +btn.dataset.v);
    if (k === "h" && btn.dataset.v === "") set("m", null);
    if (k === "h" && btn.dataset.v !== "" && box.m.dataset.val === "") set("m", 0);
    const h = box.h.dataset.val, m = box.m.dataset.val;
    input.value = h === "" ? "" : `${pad((+h % 12) + +box.p.dataset.val)}:${pad(+m || 0)}`;
    d.open = false;
  })));
}

// وقت المناسبة: أزرار للساعة والدقيقة (بالوسط في الكمبيوتر، ومن تحت في الجوال)
function timeGrid(v, title) {
  const btns = (k, items) => items.map(([x, t]) => `<button type="button" data-k="${k}" data-v="${x}" aria-pressed="false">${t}</button>`).join("");
  return `<div class="f"><span>${title}</span><input type="hidden" name="time" value="${esc(v)}"><button type="button" class="tgbtn" aria-haspopup="dialog"><b></b>${CLOCK}</button>
    <div class="tgov" hidden><div class="tgbox" role="dialog" aria-label="وقت المناسبة"><h3>وقت المناسبة</h3>
      <small>الساعة</small><div class="tgg h">${btns("h", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => [h, h]))}</div>
      <small>الدقيقة</small><div class="tgg m">${btns("m", [0, 15, 30, 45].map((m) => [m, pad(m)]))}</div>
      <div class="tgg p">${btns("p", [[12, "مساءً"], [0, "صباحًا"]])}</div>
      <button type="button" class="tgok"></button></div></div></div>`;
}
function bindGrid(form) {
  const input = form.querySelector("[name=time]"), btn = form.querySelector(".tgbtn"), ov = form.querySelector(".tgov"), ok = ov.querySelector(".tgok");
  let pick;
  const value = () => `${pad((pick.h % 12) + pick.p)}:${pad(pick.m)}`;
  const show = () => { const b = btn.querySelector("b"); b.textContent = input.value ? fmtTime(input.value) : "اختاري"; b.classList.toggle("none", !input.value); };
  const mark = () => {
    ov.querySelectorAll("[data-k]").forEach((x) => x.setAttribute("aria-pressed", String(pick[x.dataset.k] === +x.dataset.v)));
    ok.disabled = pick.h === null; ok.textContent = pick.h === null ? "اختاري الساعة" : `تم · ${fmtTime(value())}`;
  };
  const close = () => { ov.hidden = true; btn.focus(); };
  btn.onclick = () => {
    const [H, M] = input.value ? input.value.split(":").map(Number) : [null, 0];
    pick = { h: H === null ? null : H % 12 || 12, m: M, p: H === null || H >= 12 ? 12 : 0 };
    mark(); ov.hidden = false; ov.querySelector("[data-k=h]").focus();
  };
  ov.onclick = (e) => {
    const b = e.target.closest("[data-k]");
    if (b) { pick[b.dataset.k] = +b.dataset.v; mark(); }
    else if (e.target === ov) close();
  };
  ov.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
  ok.onclick = () => { input.value = value(); show(); close(); };
  show();
}

// الجوال: عجلة صغيرة تطلع من تحت
function timeWheel(v, title = "الوقت (اختياري)", req = false) {
  const none = req ? "اختاري" : "بدون وقت";
  const col = (name, label, items) => `<div class="wcol" data-col="${name}" tabindex="0" role="listbox" aria-label="${label}">${items.map(([val, t]) => `<span role="option" data-v="${val}">${t}</span>`).join("")}</div>`;
  return `<div class="f"><span>${title}</span><input type="hidden" name="time" value="${esc(v)}">
    <details class="catdd tmdd" data-none="${none}"><summary><b class="${v ? "" : "none"}">${v ? esc(fmtTime(v)) : none}</b>${CLOCK}</summary><div class="ddlist">
      <div class="wheel">${col("h", "الساعة", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => [h, h]))}${col("m", "الدقيقة", [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => [m, pad(m)]))}${col("p", "صباحًا أو مساءً", [[0, "صباحًا"], [12, "مساءً"]])}</div>
      <div class="tmfoot">${req ? "" : `<button type="button" class="tmclear">بدون وقت</button>`}<button type="button" class="tmdone">تم</button></div>
    </div></details></div>`;
}
function bindTime(form) {
  if (form.querySelector(".tgov")) return bindGrid(form);
  const d = form.querySelector(".tmdd");
  if (!d) return bindSelects(form);
  const input = form.querySelector("[name=time]"), out = d.querySelector("summary b");
  const cols = [...d.querySelectorAll(".wcol")];
  let touched = false;
  const picked = (c) => c.children[Math.max(0, Math.min(c.children.length - 1, Math.round(c.scrollTop / WH)))];
  const mark = () => cols.forEach((c) => [...c.children].forEach((x) => x.setAttribute("aria-selected", x === picked(c))));
  const show = () => { out.textContent = input.value ? fmtTime(input.value) : d.dataset.none; out.classList.toggle("none", !input.value); };
  const commit = () => {
    const v = Object.fromEntries(cols.map((c) => [c.dataset.col, +picked(c).dataset.v]));
    input.value = `${pad((v.h % 12) + v.p)}:${pad(v.m)}`; show();
  };
  cols.forEach((c) => {
    ["pointerdown", "touchstart", "wheel", "keydown"].forEach((t) => c.addEventListener(t, () => (touched = true), { passive: true }));
    c.addEventListener("scroll", () => { mark(); if (touched) commit(); }, { passive: true });
    c.addEventListener("click", (e) => {
      const i = [...c.children].indexOf(e.target); if (i < 0) return;
      touched = true; c.scrollTo({ top: i * WH, behavior: "smooth" });
      c.scrollTop === i * WH && commit();
    });
  });
  // لما تنفتح تقف العجلة على الوقت المختار (أو 4:00 م)
  d.addEventListener("toggle", () => {
    if (!d.open) return;
    touched = false;
    const [H, M] = (input.value || "16:00").split(":").map(Number);
    const at = { p: H >= 12 ? 12 : 0, h: H % 12 || 12, m: M - (M % 5) };
    cols.forEach((c) => (c.scrollTop = WH * [...c.children].findIndex((x) => +x.dataset.v === at[c.dataset.col])));
    mark();
  });
  const clr = d.querySelector(".tmclear");
  if (clr) clr.onclick = () => { touched = false; input.value = ""; show(); d.open = false; };
  d.querySelector(".tmdone").onclick = () => { commit(); d.open = false; };
  show();
}

// draft يحفظ اللي كتبته لو راحت تضيف تصنيف ورجعت
function addTaskDialog(draft = { t: "", time: "", cat: "rem", kind: "task" }) {
  const date = selDay;
  const cur = allCats().find((c) => c.id === draft.cat) || CATS[5];
  const cats = isMelka() ? `<div class="f"><span>التصنيف</span><details class="catdd catpk"><summary style="--c:${cur.c}"><i></i><b>${esc(cur.n)}</b><em aria-hidden="true"></em></summary><div class="ddlist">${allCats().map((c) => `<span class="cch" style="--c:${c.c}"><label><input type="radio" name="cat" value="${c.id}" ${draft.cat === c.id ? "checked" : ""}><i></i>${esc(c.n)}</label>${c.id.startsWith("c_") ? `<button type="button" data-del="${c.id}" aria-label="حذف التصنيف ${esc(c.n)}">×</button>` : ""}</span>`).join("")}<button type="button" class="cnew">➕ تصنيف جديد</button></div></details></div>` : catFields(draft);
  openDlg(`<form method="dialog" id="af" class="sheet">${sheetHead("موعد جديد", esc(fmtDay(date)))}
    <label class="f">وش الموعد؟<input type="text" name="t" value="${esc(draft.t)}" placeholder="مثال: ${cur.ph || CATS[1].ph}" required></label>
    ${cats}
    ${timeField(draft.time)}
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn main">إضافة الموعد</button></div></form>`);
  const form = $("#af");
  const read = () => { const f = new FormData(form); return { t: f.get("t"), time: f.get("time"), cat: f.get("cat") || "rem", kind: f.get("kind") || "task" }; };
  // اختيار تصنيف يحدّث الخانة ويقفل القائمة
  const dd = form.querySelector(".catpk");
  form.querySelectorAll(".catpk [name=cat]").forEach((r) => r.addEventListener("click", () => {
    const c = allCats().find((x) => x.id === r.value), sum = dd.querySelector("summary");
    sum.style.setProperty("--c", c.c); sum.querySelector("b").textContent = c.n; form.querySelector("[name=t]").placeholder = `مثال: ${c.ph || CATS[1].ph}`; dd.open = false;
  }));
  floatLists(form);
  bindTime(form);
  const cnew = form.querySelector(".cnew");
  if (cnew) cnew.onclick = () => { const d = read(); newCatDialog((cid) => addTaskDialog(cid ? { ...d, cat: cid } : d)); };
  form.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => { const d = read(); delCatDialog(b.dataset.del, () => addTaskDialog({ ...d, cat: d.cat === b.dataset.del && !allCats().some((c) => c.id === d.cat) ? "rem" : d.cat })); }));
  form.addEventListener("submit", () => {
    const f = new FormData(form), t = f.get("t").trim(); if (!t) return;
    const k = { id: "k_" + uid(), t, done: false, date, time: f.get("time") || "" };
    readCat(f, k); (ev.checklist ||= []).push(k); persist();
  });
}

function newCatDialog(back) {
  const presets = ["#c0518a", "#2c3e8f", "#14a3a3", "#5ec4e6", "#93b82f", "#e6b800", "#ef8fb1", "#b59be0", "#7e1f3a", "#7b4a2e", "#4a4a52"].filter((c) => !colorTaken(c));
  const first = presets[0] || freeColor();
  openDlg(`<form method="dialog" id="ncf" class="sheet">${sheetHead("تصنيف جديد", "")}
    <label class="f">اسم التصنيف<input type="text" id="ncname" required></label>
    <div class="f"><span>اختاري لونه</span><div class="swatches">${presets.map((c, i) => `<label style="--c:${c}"><input type="radio" name="sw" value="${c}" ${i ? "" : "checked"} aria-label="لون"></label>`).join("")}<label class="custom"><input type="radio" name="sw" value="custom" ${presets.length ? "" : "checked"} tabindex="-1"><input type="color" id="nccolor" value="${first}" aria-label="اختاري أي لون">+</label></div></div>
    <p id="ncerr" role="alert"></p>
    <div class="actions"><button type="button" class="btn ghost" ${back ? "data-back" : "data-close"}>إلغاء</button><button class="btn main">إنشاء التصنيف</button></div></form>`);
  const form = $("#ncf"), pick = $("#nccolor"), custom = form.querySelector(".custom"), fail = (m) => ($("#ncerr").textContent = m);
  const choose = () => { custom.querySelector("[type=radio]").checked = true; custom.style.setProperty("--c", pick.value); custom.classList.add("set"); fail(""); };
  pick.addEventListener("input", choose); pick.addEventListener("click", choose);
  if (back) form.querySelector("[data-back]").onclick = () => back();
  form.addEventListener("submit", (e) => {
    const sw = new FormData(form).get("sw"), n = $("#ncname").value.trim(), c = !sw || sw === "custom" ? pick.value : sw;
    const err = !n ? "اكتبي اسم التصنيف" : allCats().some((x) => x.n === n) ? "هذا الاسم موجود" : colorTaken(c) ? "هذا اللون قريب من لون تصنيف آخر، اختاري لونًا مختلفًا" : "";
    if (err) { e.preventDefault(); return fail(err); }
    const cat = { id: "c_" + uid(), n, c };
    (ev.catsCustom ||= []).push(cat); persist(); toast("تم إنشاء التصنيف ✓");
    if (back) { e.preventDefault(); back(cat.id); }
  });
  if (innerWidth >= 600) setTimeout(() => $("#ncname")?.focus(), 50);
}

function taskDialog(k) {
  openDlg(`<form method="dialog" id="tf"><h3>تعديل المهمة</h3>
    <label class="f">المهمة<input type="text" name="t" value="${esc(k.t)}" required></label>
    <div class="row2">${dateField("date", k.date || "", "التاريخ", true)}<label class="f">الوقت<input type="time" name="time" value="${esc(k.time || "")}"></label></div>
    <div class="row2">${catFields(k)}</div>
    <div class="actions"><button type="button" class="btn danger" id="deltask">حذف</button><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">حفظ</button></div></form>`);
  bindDate($("#tf"));
  $("#tf").addEventListener("submit", (e) => { const f = new FormData(e.target); k.t = f.get("t").trim() || k.t; k.date = f.get("date") || k.date; k.time = f.get("time"); readCat(f, k); persist(); });
  $("#deltask").onclick = () => confirmDlg("حذف المهمة", `سيتم حذف المهمة «${k.t}».`, "حذف المهمة", () => { ev.checklist = ev.checklist.filter((x) => x.id !== k.id); persist(); });
}

const LEN = { 966: [9, 9], 971: [9, 9], 965: [8, 8], 973: [8, 8], 974: [8, 8], 968: [8, 8], 20: [10, 10], 962: [9, 9], 961: [7, 8], 970: [9, 9], 964: [10, 10], 963: [9, 9], 967: [9, 9], 249: [9, 9], 212: [9, 9], 216: [8, 8], 213: [9, 9], 218: [9, 9], 90: [10, 10], 44: [10, 10], 1: [10, 10] };
const SVCS = ["قاعة", "كوشة وتنسيق", "ضيافة", "مصورة", "مصففة شعر", "فستان"];
const CCS = [["966", "السعودية"], ["971", "الإمارات"], ["965", "الكويت"], ["973", "البحرين"], ["974", "قطر"], ["968", "عُمان"], ["20", "مصر"], ["962", "الأردن"], ["961", "لبنان"], ["970", "فلسطين"], ["964", "العراق"], ["963", "سوريا"], ["967", "اليمن"], ["249", "السودان"], ["212", "المغرب"], ["216", "تونس"], ["213", "الجزائر"], ["218", "ليبيا"], ["90", "تركيا"], ["44", "بريطانيا"], ["1", "أمريكا وكندا"]];
const vLoc = (v) => String(v.p || "").replace(/\D/g, "").replace(/^0+/, "");
const vFull = (v) => (vLoc(v) ? (v.cc || "966") + vLoc(v) : "");
const vShow = (v) => (vLoc(v) ? `+${v.cc || "966"} ${vLoc(v)}` : "");
const ICO_WA = "M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3L3 21zM9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5";
const ICO_TEL = "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2";
const V_ST = [["booked", "محجوز"], ["contacted", "تواصلت معهم"], ["price", "بانتظار السعر"], ["other", "أخرى"]];
const V_PEN = "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3", V_X = "M6 6l12 12M18 6L6 18";
let vFilter = "all";
const vBooked = (v) => v.st === "booked";
const vStatus = (v) => (vBooked(v) ? "<b>محجوز ✓</b>" : v.st === "other" ? esc(v.stx || "") : esc(V_ST.find(([k]) => k === v.st)?.[1] || ""));
const vShown = (v) => vFilter === "all" || vBooked(v) === (vFilter === "booked");
function vendorsView() {
  const list = ev.vendors || [], nb = list.filter(vBooked).length;
  const tabs = [["all", "الكل", list.length], ["booked", "محجوز", nb], ["free", "غير محجوز", list.length - nb]];
  return `<div class="cwrap">${list.length ? `<div class="vfil" role="group" aria-label="تصفية حسب الحجز">${tabs.map(([k, t, n]) => `<button type="button" data-act="vfil" data-k="${k}" aria-pressed="${vFilter === k}">${t} ${n}</button>`).join("")}</div><input type="search" id="vq" class="vq" placeholder="ابحثي بالاسم أو الخدمة" aria-label="بحث في جهات التواصل" autocomplete="off">` : ""}
    <div class="vlist">${list.length ? `<div class="chead" aria-hidden="true"><div><span>الاسم</span><span>الخدمة</span><span>الحالة</span></div><i></i></div>` : ""}${list.map((v) => `<div class="crow" data-f="${vShown(v)}" data-q="${esc((v.n + " " + (v.s || "") + " " + (v.p || "")).toLowerCase())}" ${vShown(v) ? "" : "hidden"}>
      <div class="ct"><strong>${esc(v.n)}</strong><small><span class="csv">${esc(v.s || "")}</span>${v.s && vStatus(v) ? `<span class="csep"> · </span>` : ""}<span class="cst${vBooked(v) ? " on" : ""}">${vStatus(v)}</span></small></div>
      <div class="cacts">
      ${vLoc(v) ? `<a class="cbtn" href="https://wa.me/${esc(vFull(v))}" target="_blank" rel="noopener" aria-label="واتساب ${esc(v.n)}" title="واتساب">${svg(ICO_WA)}</a><a class="cbtn" href="tel:+${esc(vFull(v))}" aria-label="اتصال ${esc(v.n)}" title="اتصال">${svg(ICO_TEL)}</a>` : ""}
      ${editor ? `<span class="cedit"><button type="button" data-act="vedit" data-id="${v.id}" aria-label="تعديل ${esc(v.n)}" title="تعديل">${svg(V_PEN)}</button><button type="button" data-act="vdel" data-id="${v.id}" aria-label="حذف ${esc(v.n)}" title="حذف">${svg(V_X)}</button></span>` : ""}</div></div>`).join("") || emptyBox(EI.book, "أرقام جهاتك في مكان واحد", "أضيفي أرقام المصففة، التصوير، القاعة، وكل من تتعاملين معهم عشان توصليلهم بضغطة واتساب أو اتصال بدون بحث.")}</div>
    <p id="vnone" class="muted" style="text-align:center;margin:20px 0" ${list.length && !list.some(vShown) ? "" : "hidden"}>لا توجد نتيجة.</p>
    ${editor ? `<div class="addrow"><button class="btn ghost cadd" data-act="vadd">+ إضافة جهة تواصل</button></div>` : ""}</div>`;
}

// أندرويد (كروم) يسمح نفتح جهات الاتصال. الآيفون ما يسمح، فنعلّمها طريقة جواله
const canPickContact = () => "contacts" in navigator && "ContactsManager" in window;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// رقم من جهات الاتصال: يرجع {code, v} أو null لو من دولة ما ندعمها
function fromContact(raw) {
  const t = toLatin(raw).replace(/[^\d+]/g, "");
  if (/^(\+|00)/.test(t) && !DIALS.some((d) => t.replace(/^(\+|00)/, "").startsWith(d[2]))) return null;
  return cleanPhone("966", t);
}
// خطوات إضافة الرقم في الآيفون: مفتوحة لين ترفعها، وبعدها تبقى مرفوعة
function iosTip() {
  let open = true;
  try { open = localStorage.getItem("rm_tip") !== "0"; } catch {}
  const steps = ["اضغطي على الخانة", "اختاري «تعبئة تلقائية»", "اختاري جهة الاتصال", "اضغطي مرة على الخانة للصق"];
  return `<details class="iostip" ${open ? "open" : ""}><summary>💡 لتسهيل الإضافة</summary><div><small>انسخي الرقم مباشرة، أو:</small><ol>${steps.map((t) => `<li>${t}</li>`).join("")}</ol></div></details>`;
}
function bindContactPick(f, tidy) {
  const btn = f.querySelector(".cpick"); if (!btn) return;
  const note = f.querySelector("#cpnote"), many = f.querySelector(".cpnums");
  const say = (t, cls = "") => { note.textContent = t; note.className = "phint " + cls; };
  const use = (n) => { f.cc.value = n.code; f.p.value = n.v; tidy(); };
  btn.onclick = async () => {
    let list;
    try { list = await navigator.contacts.select(["name", "tel"], { multiple: false }); }
    catch { return say("تعذر فتح جهات الاتصال، اكتبي الرقم", "bad"); }
    const c = list && list[0]; if (!c) return;
    const name = (c.name || []).find((x) => x && x.trim());
    if (name) { f.n.value = name.trim(); f.n.dispatchEvent(new Event("input")); }
    const tels = (c.tel || []).filter(Boolean), nums = [];
    tels.map(fromContact).forEach((n) => n && n.v && !nums.some((x) => x.code === n.code && x.v === n.v) && nums.push(n));
    many.innerHTML = ""; many.hidden = nums.length < 2;
    f.p.value = ""; tidy();
    if (!nums.length) return say(tels.length ? "رقم هذه الجهة من دولة غير مدعومة" : "ما لها رقم محفوظ، اكتبيه", "bad");
    use(nums[0]);
    if (nums.length < 2) return say("تقدرين تعدلين الاسم", "good");
    say("عندها أكثر من رقم، اختاري الصحيح");
    nums.forEach((n, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "chipb"; b.dir = "ltr"; b.textContent = `+${n.code} ${n.v}`; b.setAttribute("aria-pressed", String(!i));
      b.onclick = () => { use(n); many.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); };
      many.appendChild(b);
    });
  };
}

function vendorDialog(v) {
  const isNew = !v;
  v = v || { id: "v_" + uid(), n: "", s: "", p: "", cc: "966" };
  const cc = v.cc || "966";
  openDlg(`<form method="dialog" id="vf"><h3>${isNew ? "إضافة جهة تواصل" : "تعديل الجهة"}</h3>
    ${canPickContact() ? `<button type="button" class="btn ghost cpick">👤 اختاري من جهات الاتصال</button><small class="phint" id="cpnote" role="status"></small><div class="vsts cpnums" hidden></div>` : ""}
    <label class="f">اسم الجهة<input type="text" name="n" value="${esc(v.n)}" autocomplete="off"><small class="phint bad" id="nerr" hidden>اكتبي اسم الجهة</small></label>
    <div class="f">نوع الخدمة<div class="svcchips" role="group" aria-label="نوع الخدمة">${SVCS.map((x) => `<button type="button" class="chipb" data-svc="${x}" aria-pressed="${v.s === x}">${x}</button>`).join("")}<button type="button" class="chipb" data-svc="" aria-pressed="${!!v.s && !SVCS.includes(v.s)}">+ أخرى</button></div><input type="text" name="s" value="${esc(v.s)}" maxlength="30" placeholder="اكتبي نوع الخدمة، وتقدرين تضيفين إيموجي" aria-label="اكتبي نوع الخدمة" autocomplete="off" ${v.s && !SVCS.includes(v.s) ? "" : "hidden"}><small class="phint bad" id="serr" hidden>اختاري نوع الخدمة أو اكتبيه</small></div>
    <div class="f">رقم التواصل<div class="phonerow"><input type="tel" name="p" value="${esc(v.p)}" dir="ltr" inputmode="numeric" autocomplete="off" aria-label="الرقم" aria-describedby="phint">
      <select name="cc" aria-label="مفتاح الدولة" dir="ltr">${CCS.map(([c]) => `<option value="${c}" ${c === cc ? "selected" : ""}>+${c}</option>`).join("")}</select></div><small id="phint" class="phint" role="alert"></small>${isIOS() ? iosTip() : ""}</div>
    <div class="f">الحالة<div class="vsts" role="group" aria-label="حالة الحجز">${V_ST.map(([k, t]) => `<button type="button" class="chipb" data-st="${k}" aria-pressed="${v.st === k}">${t}</button>`).join("")}</div><input type="text" name="stx" value="${esc(v.stx || "")}" maxlength="20" placeholder="اكتبي الحالة" aria-label="اكتبي الحالة" autocomplete="off" ${v.st === "other" ? "" : "hidden"}></div>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">${isNew ? "إضافة" : "حفظ"}</button></div></form>`);
  const f = $("#vf"), ph = $("#phint");
  f.querySelector(".svcchips").onclick = (e) => { const b = e.target.closest("[data-svc]"); if (!b) return; const other = !b.dataset.svc; f.s.value = other ? (SVCS.includes(f.s.value) ? "" : f.s.value) : b.dataset.svc; f.s.hidden = !other; f.querySelectorAll("[data-svc]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); if (other) f.s.focus(); };
  const loc = () => f.p.value.replace(/\D/g, "").replace(/^0+/, "");
  const check = (final) => {
    const p = loc(), cc = f.cc.value, [mn, mx] = LEN[cc] || [6, 12];
    const len = mn === mx ? `${mn}` : `${mn}–${mx}`;
    let msg = "", ok = true;
    if (!p) { if (final) { ph.textContent = "رقم الجوال مطلوب"; ph.className = "phint bad"; f.p.setAttribute("aria-invalid", "true"); return false; } msg = cc === "966" ? "9 أرقام تبدأ بـ 5، مثال: 5xxxxxxxx" : `${len} أرقام`; }
    else if (p.length < mn) { msg = `كمّلي الرقم: ${p.length} من ${len} أرقام`; ok = false; }
    else if (p.length > mx) { msg = `الرقم أكثر من ${len} أرقام، تأكدي منه`; ok = false; }
    else if (cc === "966" && !p.startsWith("5")) { msg = "رقم الجوال السعودي يبدأ بـ 5"; ok = false; }
    else msg = "✓ الرقم صحيح";
    ph.textContent = msg; ph.className = "phint " + (!ok ? "bad" : p ? "good" : "");
    f.p.setAttribute("aria-invalid", String(!ok && (final || p.length > 0)));
    return ok;
  };
  let st = v.st || "";
  f.querySelector(".vsts").onclick = (e) => { const b = e.target.closest("[data-st]"); if (!b) return; st = st === b.dataset.st ? "" : b.dataset.st; f.querySelectorAll("[data-st]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.st === st))); f.stx.hidden = st !== "other"; if (st === "other") f.stx.focus(); };
  check(); f.cc.onchange = () => check();
  f.n.addEventListener("input", () => { $("#nerr").hidden = !!f.n.value.trim(); });
  f.s.addEventListener("input", () => { $("#serr").hidden = !!f.s.value.trim(); });
  f.querySelector(".svcchips").addEventListener("click", () => { $("#serr").hidden = true; });
  // يقبل رقم جاي من جهة الاتصال بمفتاحه ومسافاته، ويبقي الرقم المحلي فقط
  const tidy = () => { const c = cleanPhone(f.cc.value, f.p.value); f.cc.value = c.code; if (f.p.value !== c.v) f.p.value = c.v; check(); };
  f.p.addEventListener("input", tidy);
  f.p.addEventListener("change", tidy);
  bindContactPick(f, tidy);
  const tip = f.querySelector(".iostip");
  if (tip) tip.addEventListener("toggle", () => { try { localStorage.setItem("rm_tip", tip.open ? "1" : "0"); } catch {} });
  f.addEventListener("submit", (e) => {
    const n = f.n.value.trim(), s = f.s.value.trim();
    $("#nerr").hidden = !!n; $("#serr").hidden = !!s;
    const pOk = check(true);
    if (!n || !s || !pOk) { e.preventDefault(); (!n ? f.n : !s ? (f.s.hidden ? f.querySelector("[data-svc]") : f.s) : f.p).focus(); return; }
    v.n = n; v.s = s; v.cc = f.cc.value; v.p = loc(); v.st = st; v.stx = st === "other" ? f.stx.value.trim() : "";
    if (isNew) (ev.vendors ||= []).push(v);
    persist();
  });
  setTimeout(() => f.n.focus(), 50);
}

function burst(el) { // احتفال بالإنجاز: حلقة + قصاصات تتساقط (طبقة مستقلة عن إعادة الرسم)
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try { navigator.vibrate?.(30); } catch {}
  const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const layer = document.createElement("div");
  layer.style.cssText = `position:fixed;left:${cx}px;top:${cy}px;width:0;height:0;pointer-events:none;z-index:120`;
  const cols = ["#c0607a", "#e8b04a", "#e8b49a", "#f08aa3", "#7fb3e6", "#b79be0"];
  const ring = document.createElement("i");
  ring.style.cssText = "position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;border:3px solid #c0607a;box-sizing:border-box";
  layer.appendChild(ring);
  ring.animate([{ transform: "scale(.6)", opacity: .9 }, { transform: "scale(3.2)", opacity: 0 }], { duration: 900, easing: "ease-out", fill: "forwards" });
  for (let i = 0; i < 26; i++) {
    const p = document.createElement("i"), ang = (i / 26) * Math.PI * 2 + Math.random() * 0.5, d = 38 + Math.random() * 44;
    const x = Math.cos(ang) * d, y = Math.sin(ang) * d, w = 5 + Math.random() * 5, drift = (Math.random() - 0.5) * 30;
    p.style.cssText = `position:absolute;left:${-w / 2}px;top:${-w / 2}px;width:${w}px;height:${w * (i % 2 ? 1 : 1.6)}px;background:${cols[i % cols.length]};border-radius:${i % 3 === 0 ? "50%" : "2px"}`;
    layer.appendChild(p);
    p.animate([
      { transform: "translate(0,0) rotate(0) scale(.4)", opacity: 1, offset: 0 },
      { transform: `translate(${x}px,${y}px) rotate(${i * 70}deg) scale(1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${x + drift}px,${y + 70 + Math.random() * 40}px) rotate(${i * 160}deg) scale(.7)`, opacity: 0, offset: 1 },
    ], { duration: 1500 + Math.random() * 400, easing: "cubic-bezier(.2,.6,.3,1)", fill: "forwards" });
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 2000);
}
function bigBurst() { // فرقعة كبيرة على الصفحة كلها عند إنجاز قسم كامل
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  try { navigator.vibrate?.([40, 60, 40]); } catch {}
  const layer = document.createElement("div");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;overflow:hidden;z-index:130";
  const cols = ["#c0607a", "#e8b04a", "#e8b49a", "#f08aa3", "#7fb3e6", "#b79be0", "#f2d16b"];
  const W = innerWidth, H = innerHeight;
  const shoot = (ox, oy, n, spread) => {
    for (let i = 0; i < n; i++) {
      const p = document.createElement("i"), w = 6 + Math.random() * 8, ang = -Math.PI / 2 + (Math.random() - 0.5) * spread, v = 160 + Math.random() * 360;
      const x = Math.cos(ang) * v, y = Math.sin(ang) * v;
      p.style.cssText = `position:absolute;left:${ox}px;top:${oy}px;width:${w}px;height:${w * (i % 2 ? 1 : 1.7)}px;background:${cols[i % cols.length]};border-radius:${i % 3 === 0 ? "50%" : "2px"}`;
      layer.appendChild(p);
      p.animate([
        { transform: "translate(0,0) rotate(0)", opacity: 1, offset: 0 },
        { transform: `translate(${x * 0.6}px,${y * 0.8}px) rotate(${i * 110}deg)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${x + (Math.random() - 0.5) * 120}px,${y + H * 0.55 + Math.random() * 160}px) rotate(${i * 260}deg)`, opacity: 0, offset: 1 },
      ], { duration: 2200 + Math.random() * 1200, easing: "cubic-bezier(.15,.6,.3,1)", fill: "forwards", delay: Math.random() * 250 });
    }
  };
  shoot(W * 0.5, H * 0.85, 60, 1.6); shoot(W * 0.12, H * 0.9, 34, 1.1); shoot(W * 0.88, H * 0.9, 34, 1.1);
  document.body.appendChild(layer); setTimeout(() => layer.remove(), 4000);
}
const emptyBox = (ico, title, text) => `<div class="vempty"><span class="eico">${ico}</span><b>${title}</b><p>${text}</p></div>`;
const EI = { cal: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`, book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3v-12z"/><circle cx="12" cy="10" r="2.2"/><path d="M8.5 15.5c.6-1.6 1.8-2.3 3.5-2.3s2.9.7 3.5 2.3"/></svg>`, coin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.5-.9-1.5-1.4-2.8-1.4-1.6 0-2.6.8-2.6 1.9 0 1.2 1 1.6 2.6 2s2.8.8 2.8 2.1c0 1.2-1.1 2-2.8 2-1.3 0-2.4-.5-2.9-1.5M12 6v1.8M12 16.2V18"/></svg>` };

const openBud = new Set();
function budgetView(cards) {
  const sum = (list, fn) => list.reduce((t, c) => t + fn(c), 0);
  const spent = sum(cards, costOf), paid = sum(cards, paidOf);
  const cap = Number(ev.budgetTotal) || 0, left = cap ? cap - spent : 0, over = left < 0;
  const pct = cap ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
  const share = (n) => (cap ? Math.min(100, (n / cap) * 100) : 0);
  const secName = (c) => (isMelka() ? secOf(c) : (c.group === LEGACY_GROUP ? GROUP_DEFAULT : c.group) || GROUP_DEFAULT);
  const order = isMelka() ? allSecs() : [];
  const names = [...new Set(cards.filter(costOf).map(secName))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const m = (n) => `${nf(n)}<small class="cur">${cs()}</small>`;
  const row = (c) => `<li><${editor ? `button type="button" data-act="edit" data-c="${c.id}"` : "div"} class="brow"><span><b>${esc(c.title)}</b><em class="bdg pay-${payState(c)}">${payText(c)}</em></span><strong>${nf(costOf(c))}${editor ? " ‹" : ""}</strong></${editor ? "button" : "div"}></li>`;
  const secList = names.map((n, i) => {
    const list = cards.filter((c) => secName(c) === n && costOf(c)).sort((a, b) => costOf(b) - costOf(a)), t = sum(list, costOf);
    return `<details class="bsec" style="order:${i}" data-g="${esc(n)}" ${openBud.has(n) ? "open" : ""}><summary><span class="bsh"><b>${esc(n)} <i>${list.length}</i></b><strong>${nf(t)}</strong></span><span class="bar"><i style="width:${spent ? Math.round((t / spent) * 100) : 0}%"></i></span></summary>
      <ul>${list.map(row).join("")}</ul></details>`;
  });
  // عمودين مستقلين على الكمبيوتر، عشان فتح قسم ما يترك فراغ في العمود الثاني
  const secs = `<div class="bsecs">${[0, 1].map((k) => `<div class="bcol">${secList.filter((_, i) => i % 2 === k).join("")}</div>`).join("")}</div>`;
  return `<div class="bpage">
    <div class="bside ${cap ? "" : "nocap"}">${cap ? "" : `<p class="bneed">حدّدي ميزانيتك، والحساب علينا</p>`}<label class="f">الميزانية الكلية<span class="cinp bcap"><input type="text" inputmode="numeric" autocomplete="off" value="${cap ? nf(cap) : ""}" placeholder="${cap ? "" : "اكتبي المبلغ"}" data-act="budgetcap" ${editor ? "" : "disabled"}><em>${cs()}${editor ? " ✎" : ""}</em></span></label>${cap ? "" : `<p class="bhere">حدّدي ميزانيتك، والحساب علينا</p>`}
    <div class="bleft ${over ? "over" : ""} ${cap ? "" : "nocap"}"><span>${over ? "⚠️ تجاوزتِ الميزانية بمقدار" : "المتبقي من الميزانية (متاح للصرف)"}</span>${cap ? `<b>${m(Math.abs(left))}</b>` : ""}<div class="bar bone"><i style="width:${pct}%"></i></div><div class="bar bsplit"><i class="d1" style="width:${share(paid)}%"></i><i class="d2" style="width:${share(spent - paid)}%"></i></div><div class="bin"><div><span>التزاماتك</span><strong>${nf(spent)}</strong></div><div><span><i class="d1"></i>المدفوع</span><strong>${nf(paid)}</strong></div><div><span><i class="d2"></i>محجوز وباقي تدفعينه</span><strong>${nf(spent - paid)}</strong></div></div></div></div>
    <div class="bmain">
    <h2 class="vh">تفاصيل المصاريف</h2>${names.length ? `${secs}
    <p class="bhint">الأسعار تنضاف من <button type="button" data-act="view" data-k="items">قائمة التجهيزات</button> وتنحسب هنا تلقائيًا</p>` : `<div class="bempty"><b>مصاريفك بتظهر هنا</b><p>أضيفي الأسعار من قائمة تجهيزاتك، ونرتبها لك تلقائياً</p><button type="button" class="btn" data-act="view" data-k="items">قائمة التجهيزات</button></div>`}</div>
</div>`;
}

const VIEWS = [["items", "قائمة التجهيزات"], ["tasks", "التقويم"], ["budget", "الميزانية"], ["vendors", "جهات التواصل"]];

/* ترقية بيانات قديمة: الاحتياطي ينتقل من الإطلالة إلى شنطة الملكة */
let migrated = false;
function migrateOld() {
  if (migrated || !ev.cards) return; migrated = true;
  const sub = (t) => ({ id: "s_" + uid(), t, done: false });
  const fix = { k_heels: [["كعب أساسي", "كعب احتياطي"], ["اختيار الكعب", "تجربة الكعب بالفستان"]], k_acc: [["أساسي", "احتياطي"], ["إكسسوار الفستان", "إكسسوار الشعر"]] };
  const old = { b_heels: ["كعب أساسي وكعب احتياطي", "كعب احتياطي"], b_acc: ["إكسسوار أساسي وإكسسوار احتياطي", "إكسسوار احتياطي"] };
  let changed = false;
  const lat = (s) => String(s || "").replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660).replace(/\u066A/g, "%");
  ev.cards.forEach((c) => { const g = lat(c.group), w = lat(c.when); if (g !== c.group || w !== c.when) { c.group = g; c.when = w; changed = true; } });
  if (!ev.whenCleared) { ev.whenCleared = true; ev.cards.forEach((c) => { if (c.core && c.when && !c.when.startsWith("قبل المناسبة")) c.when = ""; }); changed = true; }
  ev.cards.forEach((c) => {
    const f = fix[c.id];
    if (f && c.subs?.length === 2 && c.subs[0].t === f[0][0] && c.subs[1].t === f[0][1]) { c.subs = f[1].map(sub); changed = true; }
    if (c.id === "k_heels" && c.title === "الكعب") { c.title = "كعب"; changed = true; }
    const o = old[c.id];
    if (o && c.title === o[0]) { c.title = o[1]; changed = true; }
  });
  if (changed && editor) persist();
}

function render() {
  migrateOld();
  if (!ev.setupDone) { if (!$("#s0")) setupScreen(); return; }
  applyTheme(ev.theme);
  const cards = ev.cards || [];
  const done = cards.filter((c) => c.status === "done").length;
  const pct = cards.length ? Math.round((done / cards.length) * 100) : 0;
  const content = view === "items" ? itemsView(cards) : view === "tasks" ? tasksView() : view === "budget" ? budgetView(cards) : vendorsView();
  const scroll = window.scrollY;
  const dl = app.querySelector("main.vmain .daylist"), dlDay = dl?.dataset.day, dlTop = dl?.scrollTop || 0;

  const gearIco = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.54 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>`;
  const mini = `<div class="minihead">${editor ? `<button class="mh-gear" data-act="settings" aria-label="الإعدادات">${gearIco}</button>` : `<button class="mh-gear" data-act="unlock" aria-label="تعديل">🔒</button>`}<button class="mh-mid" data-act="totop" aria-label="العودة للأعلى"><b>${esc(String(ev.title || "").replace(/^تجهيزات /, ""))}</b><small><i></i><span id="minidays"></span><i></i></small></button><span class="mh-mark" aria-hidden="true"><img src="logo-lockup.png?v=4" alt=""></span><span class="mh-prog"><i style="width:${pct}%"></i></span></div>`;

  app.innerHTML = `${banner}${mini}
  <header class="hero" data-type="${esc(ev.templateId || "")}"><div class="wrap">
    <div class="topbar">
      ${editor ? `<button class="gear" data-act="settings" aria-label="الإعدادات" title="الإعدادات"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.54 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg></button>` : `<button class="pill" data-act="unlock">🔒 تعديل</button>`}<img class="brandmark" src="logo-lockup.png?v=4" alt="RefMade" width="146" height="52"></div>
    <h1 class="htitle">${esc(String(ev.title || "").replace(/^تجهيزات /, ""))}</h1>
    ${ev.eventDate ? `<div class="date">${esc(fmtPick(ev.eventDate.slice(0, 10)))}</div>` : ""}
    ${ev.venue ? `<div class="venue">${esc(ev.venue)}</div>` : ""}
    <div class="count" id="count" aria-live="off"></div>
    <div class="heroprog"><div class="bar"><i style="width:${pct}%"></i></div><span>أنجزتي <b>${done}</b> من <b>${cards.length}</b></span></div>
  </div></header>
  <nav class="vnav" aria-label="الأقسام"><div class="wrap">${VIEWS.map(([k, l]) => `<button data-act="view" data-k="${k}" aria-current="${view === k}">${l}</button>`).join("")}</div></nav>
  <main class="wrap vmain">${content}</main>
  ${editor ? "" : `<footer>عرض فقط</footer>`}`;
  window.scrollTo(0, scroll);
  const ndl = app.querySelector("main.vmain .daylist");
  if (ndl && ndl.dataset.day === dlDay) ndl.scrollTop = dlTop;
  updateCount();
  miniSync(true);
}

// الجوال: لما يختفي الرأس الكبير يطلع رأس صغير
function miniSync(instant) {
  const hero = app.querySelector("header.hero"), bar = app.querySelector(".minihead"); if (!hero || !bar) return;
  const on = hero.getBoundingClientRect().bottom <= 70;
  if (instant === true) app.classList.add("noanim");
  app.classList.toggle("headmini", on);
  if (instant === true) { bar.offsetHeight; app.classList.remove("noanim"); }
}
window.addEventListener("scroll", miniSync, { passive: true });

function updateCount() {
  const el = $("#count"); if (!el || !ev.eventDate) return;
  let ms = new Date(ev.eventDate) - Date.now();
  const md = $("#minidays"); if (md) md.textContent = ms <= 0 ? "تمت المناسبة" : ms < 864e5 ? "أقل من يوم" : `باقي ${Math.floor(ms / 864e5)} يوم`;
  if (ms <= 0) { el.innerHTML = `<div class="unit days"><b>🎉</b><span>تمت المناسبة</span></div>`; return; }
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
  el.innerHTML = `<div class="unit days"><b>${d}</b><span>يوم</span></div>` +
    [[h, "ساعة"], [m, "دقيقة"]].map(([n, l]) => `<div class="unit"><b>${String(n).padStart(2, "0")}</b><span>${l}</span></div>`).join("");
}

/* ───────── الحفظ ───────── */
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    store.saveEvent(id, pickSaved()).then(syncExpiry).catch(() => toast("تعذر الحفظ — تحققي من الاتصال"));
  }, 350);
}
const card = (cid) => ev.cards.find((c) => c.id === cid);

/* ───────── الأحداث ───────── */
app.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b || b.tagName === "FORM") return;
  const a = b.dataset.act;
  if (a === "filter") { filter = b.dataset.k; render(); }
  else if (a === "itemsby") { itemsBy = b.dataset.k; openSec = null; openGroups.clear(); groupsInit = false; render(); }
  else if (a === "opensec") { openSec = b.dataset.g || null; filter = "all"; window.scrollTo(0, 0); render(); }
  else if (a === "view") { if (b.dataset.k === "items" && view === "items") { openSec = null; render(); } else goView(b.dataset.k); }
  else if (a === "newcatopen") newCatDialog();
  else if (a === "addtask") addTaskDialog({ t: "", time: "", cat: "rem", kind: "task" });
  else if (a === "cfilter") { calFilter = b.dataset.k; render(); }
  else if (a === "calnav") { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + Number(b.dataset.k), 1); render(); }
  else if (a === "calday") { selDay = b.dataset.d; render(); }
  else if (a === "totop") window.scrollTo({ top: 0, behavior: "smooth" });
  else if (a === "edittask") taskDialog(ev.checklist.find((k) => k.id === b.dataset.id))
  else if (a === "unlock") unlockDialog();
  else if (a === "settings") settingsDialog();
  else if (a === "toggle") {
    e.preventDefault(); const c = card(b.dataset.c); c.status = c.status === "done" ? "todo" : "done";
    justDone = c.status === "done" ? c.id : null; justAt = Date.now(); persist(); render(); if (justDone) { burst(document.querySelector(".tick.pop")); setTimeout(() => { justDone = null; }, 1000); }
    if (c.status === "done") { const grp = ev.cards.filter((x) => keyOf(x) === keyOf(c)); if (grp.length > 1 && grp.every((x) => x.status === "done")) setTimeout(bigBurst, 250); }
  }
  else if (a === "edit") { e.preventDefault(); try { localStorage.setItem(HINT_KEY, "1"); } catch {} document.querySelectorAll(".edbubble").forEach((x) => x.remove()); cardDialog(card(b.dataset.c)); }
  else if (a === "subdel") { const c = card(b.dataset.c), s = c.subs.find((x) => x.id === b.dataset.s); confirmDlg("حذف الخطوة", `سيتم حذف الخطوة «${s?.t || ""}».`, "حذف الخطوة", () => { c.subs = c.subs.filter((x) => x.id !== b.dataset.s); persist(); }); }
  else if (a === "vadd") vendorDialog();
  else if (a === "vfil") { vFilter = b.dataset.k; render(); }
  else if (a === "vedit") vendorDialog((ev.vendors || []).find((x) => x.id === b.dataset.id));
  else if (a === "vdel") { const v = (ev.vendors || []).find((x) => x.id === b.dataset.id); confirmDlg("حذف الجهة", `سيتم حذف «${v?.n || ""}» من جهات التواصل.`, "حذف الجهة", () => { ev.vendors = ev.vendors.filter((x) => x.id !== b.dataset.id); persist(); }); }
  else if (a === "addsec") newSecDialog();
  else if (a === "editsec") newSecDialog(b.dataset.g);
  else if (a === "addcard") cardDialog({ id: "c_" + uid(), title: "", status: "todo", note: "", subs: [], group: GROUP_DEFAULT, sec: openSec || allSecs()[1] || allSecs()[0], isNew: true });
  else if (a === "delcard") {
    e.preventDefault(); const c = card(b.dataset.c);
    openDlg(`<form method="dialog" id="dcd"><h3>حذف من القائمة</h3><p>سيتم حذف «${esc(c.title)}» نهائيًا.</p><div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn danger">حذف</button></div></form>`);
    $("#dcd").addEventListener("submit", () => { ev.cards = ev.cards.filter((x) => x.id !== c.id); persist(); });
  }
  else if (a === "delchk") { const k = ev.checklist.find((x) => x.id === b.dataset.id); confirmDlg("حذف المهمة", `سيتم حذف المهمة «${k?.t || ""}».`, "حذف المهمة", () => { ev.checklist = ev.checklist.filter((x) => x.id !== b.dataset.id); persist(); }); }
});
app.addEventListener("change", (e) => {
  const b = e.target.closest("[data-act]"); if (!b || !editor) return;
  if (b.dataset.act === "budgetcap") { ev.budgetTotal = Number(toLatin(b.value).replace(/[^\d.]/g, "")) || 0; persist(); render(); }
  if (b.dataset.act === "chk") { const k = ev.checklist.find((k) => k.id === b.dataset.id); k.done = b.checked; persist(); render(); }
  if (b.dataset.act === "sub") {
    const c = card(b.dataset.c); c.subs.find((s) => s.id === b.dataset.s).done = b.checked;
    if (c.subs.every((s) => s.done)) c.status = "done"; else if (!b.checked) c.status = "todo";
    persist(); render();
  }
});
app.addEventListener("submit", (e) => {
  if (e.target.dataset.act === "subadd") {
    e.preventDefault(); const t = new FormData(e.target).get("t").trim(); if (!t) return;
    const c = card(e.target.dataset.c); (c.subs ||= []).push({ id: "s_" + uid(), t, done: false }); if (c.status === "done") c.status = "todo"; openItems.add(c.id); persist(); render(); return;
  }
});

/* ───────── النوافذ ───────── */
const toLatin = (v) => String(v).replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
function openDlg(html) { dlg.innerHTML = html; dlg.showModal(); }
dlg.addEventListener("close", () => render());
dlg.addEventListener("click", (e) => { if (e.target.dataset.close !== undefined) dlg.close(); });

function unlockDialog() {
  openDlg(`<form method="dialog" id="uf"><h3>وضع التعديل</h3><p class="muted">أدخلي رمز التعديل الذي أرسلته لكِ المنظّمة.</p>
    <label class="f">رمز التعديل<input type="password" name="pin" inputmode="numeric" autocomplete="off" required autofocus></label>
    <p id="err" class="muted" style="color:var(--danger)" role="alert"></p>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">دخول</button></div></form>`);
  $("#uf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await store.unlock(id, new FormData(e.target).get("pin").trim()).catch(() => false);
    if (ok) { editor = true; dlg.close(); toast("تم تفعيل وضع التعديل"); }
    else $("#err").textContent = "الرمز غير صحيح";
  });
}

function settingsDialog() {
  const t = TYPES.find((x) => x.id === ev.templateId), pre = "ملكة ", pre2 = "زواج ";
  const ttl = String(ev.title || "").replace(/^تجهيزات /, "");
  const nm0 = ev.title === (t && t.label) ? "" : ttl.startsWith(pre) ? ttl.slice(pre.length) : ttl.startsWith(pre2) ? ttl.slice(pre2.length) : "";
  openDlg(`<form method="dialog" id="sf" style="max-height:78vh;overflow:auto"><h3>الإعدادات</h3>
    <label class="f">اسمك<input type="text" name="bride" maxlength="30" autocomplete="off" placeholder="مثال: سارة" value="${esc(nm0)}"><small class="phint bad" id="berr" hidden>اكتبي اسمك</small></label>
    ${dateField("date", (ev.eventDate || "").slice(0, 10))}
    ${timeField(evTime(), "وقت المناسبة", true)}
    <small class="phint bad" id="terr" hidden>اختاري وقت المناسبة</small>
    <label class="f">العملة<select name="curr">${CURS.map(([k, n]) => `<option value="${k}" ${baseCur() === k ? "selected" : ""}>${curLabel(k)}</option>`).join("")}</select><small class="phint">أي مبلغ تدخلينه بعملة ثانية يتحول لها تلقائيًا.</small></label>
    ${themeHtml(ev)}
    <label class="f swrow"><span>الوضع الداكن</span><input type="checkbox" id="dk" ${document.documentElement.dataset.theme === "dark" ? "checked" : ""}></label>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">حفظ</button></div></form>`);
  bindTheme($("#sf")); bindDate($("#sf")); bindTime($("#sf"));
  $("#dk").addEventListener("change", (e) => { document.documentElement.dataset.theme = e.target.checked ? "dark" : "light"; try { localStorage.setItem("tm_dark", e.target.checked ? "1" : "0"); } catch {} });
  let sRates = null; loadRates().then((r) => (sRates = r));
  $("#sf").addEventListener("submit", (e) => {
    const f = new FormData(e.target), bride = String(f.get("bride") || "").trim();
    if (!bride) { e.preventDefault(); $("#berr").hidden = false; e.target.bride.focus(); return; }
    if (!f.get("time")) { e.preventDefault(); $("#terr").hidden = false; $("#terr").scrollIntoView({ block: "center" }); return; }
    const nc = f.get("curr") || "SAR", oc = baseCur();
    if (nc !== oc && !(hasRate(nc, sRates) && hasRate(oc, sRates))) { e.preventDefault(); toast("تعذر جلب سعر العملة الآن، جربي لاحقًا"); return; }
    if (nc !== oc) {
      const R = sRates, k = rateTo(oc, nc, R);
      (ev.cards || []).forEach((c) => {
        if (c.fx) { c.fx.rate = rateTo(c.fx.cur, nc, R); c.cost = Math.round(c.fx.amt * c.fx.rate); if (c.fx.cur === nc) delete c.fx; }
        else if (c.cost) c.cost = Math.round(c.cost * k);
        if (c.paid) c.paid = Math.round(c.paid * k);
        if (c.budget) c.budget = Math.round(c.budget * k);
      });
      if (ev.budgetTotal) ev.budgetTotal = Math.round(ev.budgetTotal * k);
      ev.currency = nc;
    }
    const label = t ? t.label : "";
    Object.assign(ev, { title: bride ? (ev.templateId === "melka" ? pre + bride : pre2 + bride) : label || ev.title, eventDate: f.get("date") ? atTime(f.get("date"), f.get("time")) : ev.eventDate, theme: readTheme(f) });
    persist();
  });
}

function cardDialog(c) {
  const subRow = (s) => `<div class="subedit"><input type="text" value="${esc(s.t)}" data-sid="${s.id}" data-done="${s.done ? 1 : 0}" placeholder="خطوة"><button type="button" class="grip" aria-label="اسحبي لإعادة الترتيب" title="اسحبي لإعادة الترتيب">⠿</button><button type="button" class="x" data-rm aria-label="حذف الخطوة">×</button></div>`;
  openDlg(`<form method="dialog" id="cf"><h3>${c.isNew ? "إضافة جديدة" : "التفاصيل"}</h3>
    <label class="f">العنوان<input type="text" name="title" value="${esc(c.title)}" required></label>
    <input type="hidden" name="status" value="${c.status === 'done' ? 'done' : 'todo'}"><input type="hidden" name="date" value="${esc(c.date || "")}">
    ${isMelka() ? `<label class="f">القسم<select name="sec">${allSecs().map((x) => `<option ${secOf(c) === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><input type="hidden" name="group" value="${esc(c.group || "")}">` : `<label class="f">القسم<input type="text" name="group" list="gl" value="${esc(c.group === LEGACY_GROUP ? GROUP_DEFAULT : c.group || "")}"><datalist id="gl">${[...new Set(ev.cards.map((x) => (x.group === LEGACY_GROUP ? GROUP_DEFAULT : x.group)).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>`}
    <div class="f">التكلفة<div class="costrow"><input type="text" name="cost" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(c.fx ? c.fx.amt : c.cost || c.budget || "")}"><select name="cur" aria-label="العملة">${CURS.map(([k, n]) => `<option value="${k}" ${(c.fx ? c.fx.cur : baseCur()) === k ? "selected" : ""}>${curLabel(k)}</option>`).join("")}</select></div><small class="phint" id="fxh"></small></div>
    <div class="f">الدفع<div class="seg">${[["none", "ما دفعت"], ["part", "دفعت عربون"], ["full", "دفعت كامل"]].map(([k, n]) => `<label><input type="radio" name="pay" value="${k}" ${(costOf(c) ? payState(c) : "none") === k ? "checked" : ""}><span>${n}</span></label>`).join("")}</div></div>
    <label class="f" id="paidf">كم دفعتي؟<span class="cinp"><input type="text" name="paid" inputmode="decimal" autocomplete="off" value="${paidOf(c) && payState(c) === "part" ? paidOf(c) : ""}"><em>${cs()}</em></span></label>
    <div class="paycalc" id="paycalc"></div>
    <details class="more" ${c.note || c.when ? "open" : ""}><summary>مزيد من التفاصيل (التاريخ، ملاحظات)</summary>
    <label class="f">تاريخ الإنجاز المطلوب<span class="whenrow"><span class="pre">قبل المناسبة بـ</span><input type="text" name="when" value="${esc(String(c.when || "").replace(/^قبل المناسبة بـ\s*/, ""))}"></span></label>
    <label class="f">ملاحظات<textarea name="note">${esc(c.note || "")}</textarea></label>
    </details>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn" id="savebtn">حفظ</button></div></form>`);

  let rates = null;
  const fxHint = () => {
    const f = $("#cf"), amt = parseFloat(f.cost.value), cu = f.cur.value, h = $("#fxh");
    if (cu === baseCur() || !amt) { h.textContent = ""; return; }
    if (!rates) { h.textContent = "نحسب سعر اليوم…"; return; }
    if (!hasRate(cu, rates)) { h.textContent = "تعذر جلب سعر هذه العملة الآن"; h.className = "phint bad"; return; }
    h.textContent = `≈ ${nf(Math.round(amt * rateTo(cu, baseCur(), rates)))} ${curName(baseCur())}${rates.live ? "" : " (سعر تقريبي)"}`; h.className = "phint good";
  };
  const costNow = () => {
    const f = $("#cf"), amt = parseFloat(f.cost.value) || 0, cu = f.cur.value;
    return cu === baseCur() ? Math.round(amt) : hasRate(cu, rates) ? Math.round(amt * rateTo(cu, baseCur(), rates)) : 0;
  };
  const paidNow = () => parseFloat(toLatin($("#cf").paid.value).replace(/[^\d.]/g, "")) || 0;
  const payHint = () => {
    const k = $("#cf").pay.value, total = costNow(), box = $("#paycalc");
    $("#paidf").hidden = k !== "part";
    box.className = "paycalc pay-" + k; box.hidden = !total || k === "none";
    box.innerHTML = k === "full" ? `<span>✓ مدفوع بالكامل</span><b>${nf(total)} ${cs()}</b>` : `<span>باقي عليك</span><b>${nf(Math.max(0, total - paidNow()))} ${cs()}</b>`;
  };
  $("#cf").addEventListener("input", payHint); $("#cf").addEventListener("change", payHint); payHint();
  loadRates().then((r) => { rates = r; if ($("#cf")) { fxHint(); payHint(); } });
  $("#cf [name=cost]").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"); fxHint(); });
  $("#cf [name=cur]").addEventListener("change", fxHint); fxHint();
  $("#cf").addEventListener("submit", (e) => {
    const f = new FormData(e.target);
    { const cu0 = f.get("cur") || baseCur(), a0 = parseFloat(f.get("cost")) || 0; if (a0 && cu0 !== baseCur() && !hasRate(cu0, rates)) { e.preventDefault(); const h = $("#fxh"); h.textContent = rates ? "تعذر جلب سعر هذه العملة الآن، جربي لاحقًا" : "انتظري لحظة لين يوصل سعر العملة"; h.className = "phint bad"; return; } }
    c.title = f.get("title").trim(); c.status = f.get("status"); c.date = f.get("date").trim();
    c.group = f.get("group").trim() || GROUP_DEFAULT; if (f.get("sec")) c.sec = f.get("sec"); { const amt = parseFloat(f.get("cost")) || 0, cu = f.get("cur") || "SAR"; if (cu === baseCur() || !amt) { c.cost = Math.round(amt); delete c.fx; } else { const rt = rateTo(cu, baseCur(), rates); c.cost = Math.round(amt * rt); c.fx = { cur: cu, amt, rate: rt }; } } c.budget = 0; c.when = f.get("when").trim() ? "قبل المناسبة بـ " + f.get("when").trim() : "";  c.note = f.get("note").trim(); c.paid = f.get("pay") === "full" ? c.cost : f.get("pay") === "part" ? Math.min(Math.round(paidNow()), c.cost) : 0;
    if (c.subs?.length && c.subs.every((s) => s.done)) c.status = "done";
    if (c.isNew) { delete c.isNew; ev.cards.push(c); }
    persist();
  });
}

app.addEventListener("input", (e) => {
  if (e.target.id !== "vq") return;
  const q = e.target.value.trim().toLowerCase(); let n = 0;
  app.querySelectorAll(".crow").forEach((c) => { const ok = c.dataset.f === "true" && (!q || c.dataset.q.includes(q)); c.hidden = !ok; if (ok) n++; });
  const none = $("#vnone"); if (none) none.hidden = n > 0;
});

// سحب الخطوات لإعادة ترتيبها من داخل بطاقة العنصر
app.addEventListener("pointerdown", (e) => {
  const g = e.target.closest(".subs .grip"); if (!g) return;
  e.preventDefault();
  const li = g.closest("li"), ul = li.parentElement, cid = li.closest(".item")?.querySelector("[data-act=subadd]")?.dataset.c;
  li.classList.add("drag"); g.setPointerCapture(e.pointerId);
  const mv = (e2) => {
    const next = [...ul.children].filter((r) => r !== li).find((r) => { const b = r.getBoundingClientRect(); return e2.clientY < b.top + b.height / 2; });
    if (next) { if (li.nextElementSibling !== next) ul.insertBefore(li, next); } else if (ul.lastElementChild !== li) ul.appendChild(li);
  };
  const up = () => {
    g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
    li.classList.remove("drag");
    const c = card(cid); if (!c) return;
    const order = [...ul.children].map((r) => r.dataset.s);
    c.subs = order.map((id) => c.subs.find((x) => x.id === id)).filter(Boolean); persist();
  };
  g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
});

boot();

// تذكّر الأقسام والعناصر المفتوحة عبر إعادة الرسم
app.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d.classList.contains("bsec")) d.open ? openBud.add(d.dataset.g) : openBud.delete(d.dataset.g);
  else if (d.classList.contains("grp")) d.open ? openGroups.add(d.dataset.g) : openGroups.delete(d.dataset.g);
  else if (d.classList.contains("item")) d.open ? openItems.add(d.dataset.i) : openItems.delete(d.dataset.i);
}, true);



/* ───────── التنقل بين التبويبات: الصفحة تتبع الإصبع ثم تنزلق بهدوء ───────── */
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// لا ننتظر الحركة للأبد (المتصفح يوقفها لو الصفحة مو ظاهرة)
const played = (anim, ms) => Promise.race([anim.finished.catch(() => {}), new Promise((r) => setTimeout(r, ms + 120))]);
let sliding = false;
// side: الجهة التي تخرج إليها الصفحة الحالية (1 يمين، -1 يسار). الأقسام مرتبة من اليمين لليسار
// القديمة تطلع والجديدة تدخل في نفس اللحظة، فما فيه فراغ ولا انتظار
async function goView(k, from = 0) {
  const keys = VIEWS.map((x) => x[0]), i = keys.indexOf(view), n = keys.indexOf(k);
  if (sliding || n < 0 || n === i) return;
  const side = n > i ? 1 : -1, main = () => app.querySelector(".vmain"), old = main();
  let ghost = null, box = null;
  if (!calm() && old) {
    old.style.transform = old.style.opacity = "";
    box = old.getBoundingClientRect();
    ghost = old.cloneNode(true);
    ghost.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.cssText = `position:fixed;top:${box.top}px;left:${box.left}px;width:${box.width}px;margin:0;pointer-events:none;z-index:1`;
  }
  sliding = true;
  view = k; if (view === "items") openSec = null;
  const y = window.scrollY; render();
  const top = app.querySelector("header.hero")?.offsetHeight ?? 0;
  window.scrollTo(0, Math.min(y, top));
  if (ghost && main()) {
    document.body.appendChild(ghost);
    const w = innerWidth, ms = 420, opt = { duration: ms, easing: "cubic-bezier(.33,.9,.35,1)", fill: "both" };
    const out = ghost.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${side * w}px)` }], opt);
    const inn = main().animate([{ transform: `translateX(${from - side * w}px)` }, { transform: "translateX(0)" }], opt);
    await Promise.all([played(out, ms), played(inn, ms)]);
    ghost.remove(); inn.cancel();
  }
  sliding = false;
}
{
  let sx = 0, sy = 0, st = 0, dx = 0, peak = 0, axis = "", ok = false, byMouse = false, noClick = false;
  const skip = "input,textarea,select,dialog,.grip,.cfilter,.dppop,[data-noswipe]";
  const main = () => app.querySelector(".vmain");
  const rest = () => { const m = main(); if (!m || !m.style.transform) return; const from = { transform: m.style.transform, opacity: m.style.opacity }; m.style.transform = m.style.opacity = ""; m.animate([from, { transform: "none", opacity: 1 }], { duration: 260, easing: "ease-out" }); };
  const near = (d) => { const keys = VIEWS.map((x) => x[0]); return keys[keys.indexOf(view) + (d > 0 ? 1 : -1)]; };
  const follow = (d, ratio) => { const m = main(), move = d * (near(d) ? ratio : .12); if (m && !calm()) { m.style.transform = `translateX(${move}px)`; } return move; };
  const track = (d) => { dx = d; if (Math.abs(d) > Math.abs(peak)) peak = d; };
  const back = () => Math.abs(peak - dx) > 18; // رجّعتي = هوّنتي
  // الإصبع على الجوال والماوس على الكمبيوتر يمشون بنفس الطريقة
  const begin = (target, x, y) => { if (ok) rest(); ok = !sliding && !!main() && !target.closest(skip) && !document.querySelector("dialog[open]"); sx = x; sy = y; st = Date.now(); dx = 0; peak = 0; axis = ""; };
  const moveTo = (x, y) => {
    const mx = x - sx, my = y - sy;
    if (!axis) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return false; axis = Math.abs(mx) > Math.abs(my) * 1.2 ? "x" : "y"; if (axis === "y") { ok = false; return false; } }
    track(mx); follow(dx, 1); return true;
  };
  const end = () => {
    if (!ok) return; ok = false;
    if (axis !== "x") return;
    const k = near(dx), flick = Math.abs(dx) > 40 && Math.abs(dx) / (Date.now() - st || 1) > .45;
    if (k && !back() && (Math.abs(dx) > (byMouse ? 90 : Math.min(110, innerWidth * .24)) || flick)) goView(k, dx); else rest();
  };
  const cancel = () => { ok = false; rest(); };

  document.addEventListener("touchstart", (e) => { byMouse = false; const t = e.touches[0]; begin(e.target, t.clientX, t.clientY); if (e.touches.length !== 1) ok = false; }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!ok) return;
    if (e.touches.length > 1) return cancel();
    const t = e.touches[0];
    if (moveTo(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchend", end, { passive: true });
  document.addEventListener("touchcancel", cancel, { passive: true });

  // سحب بالماوس: اضغطي واسحبي يمين أو يسار
  document.addEventListener("pointerdown", (e) => { noClick = false; if (e.pointerType !== "mouse" || e.button !== 0) return; byMouse = true; begin(e.target, e.clientX, e.clientY); });
  document.addEventListener("pointermove", (e) => {
    if (!ok || !byMouse || e.pointerType !== "mouse") return;
    if (!(e.buttons & 1)) return cancel();
    if (moveTo(e.clientX, e.clientY)) { noClick = true; document.body.classList.add("dragging"); getSelection()?.removeAllRanges(); }
  });
  document.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse" || !byMouse) return; document.body.classList.remove("dragging"); end(); });
  document.addEventListener("dragstart", (e) => { if (ok && byMouse) e.preventDefault(); });
  // بعد السحب ما ننفذ ضغطة على الشي اللي بدأ منه
  document.addEventListener("click", (e) => { if (noClick) { noClick = false; e.preventDefault(); e.stopPropagation(); } }, true);

  // لوحة اللمس بإصبعين: القرار لما توقف الأصابع، عشان تقدرين تهوّنين
  let idle = 0, wheeling = false, used = false;
  document.addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.deltaMode || Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2 || e.target.closest?.(skip) || document.querySelector("dialog[open]") || !main()) return;
    e.preventDefault(); clearTimeout(idle);
    if (!wheeling) { wheeling = true; used = false; dx = 0; peak = 0; }
    idle = setTimeout(() => {
      wheeling = false; if (used || sliding) return;
      const k = near(dx); if (k && !back() && Math.abs(dx) > 60) goView(k, dx * .6); else rest();
    }, 90);
    if (used || sliding) return;
    track(dx - e.deltaX); const move = follow(dx, .6);
    if (near(dx) && !back() && Math.abs(dx) > 150) { used = true; goView(near(dx), move); } // سحبة واضحة: ننتقل فورًا
  }, { passive: false });
}
