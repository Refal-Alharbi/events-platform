import { store, demoMode } from "./store.js";
import { $, esc, uid, toast, compressImage, fmtDate } from "./util.js";
import { TYPES, TEMPLATES, instantiate, MELKA_SECTIONS, MELKA_SEC, PIC_IDS } from "./templates.js";
import { applyTheme, themeHtml, bindTheme, detailsHtml, readDetails, readTheme, infoHtml } from "./fields.js";

const app = $("#app");
const dlg = $("#dlg");
const id = new URLSearchParams(location.search).get("id") || location.hash.slice(1) || null;
let ev = null, editor = false, filter = "all", timer = null, saveT = null;

/* ───────── شاشات الحالة ───────── */
const banner = demoMode ? `<div class="banner">وضع التجربة — البيانات محفوظة في هذا المتصفح فقط. اضبطي firebase-config.js للتشغيل الحقيقي.</div>` : "";
function screen(title, text, extra = "") {
  app.innerHTML = `${banner}<main class="center"><div><h1>${title}</h1><p class="muted">${text}</p>${extra}</div></main>`;
}

async function boot() {
  if (!id) {
    const demo = demoMode ? `<a class="demo" href="#ev_demo" onclick="setTimeout(()=>location.reload(),0)">افتحي المناسبة التجريبية (رمز التعديل 123456)</a>` : "";
    return screen("مناسبتي", "كل ترتيبات مناسبتك في مكان واحد. افتحي الرابط الخاص الذي وصلك من المنظّمة.", demo);
  }
  try {
    ev = await store.getEvent(id);
  } catch (e) {
    if (e.code === "expired" || e.code === "not-found") return screen("الرابط غير متاح", "هذا الرابط غير صحيح أو انتهت مدة الاشتراك. تواصلي مع المنظّمة للتجديد.");
    return screen("تعذر التحميل", "تحققي من الاتصال وأعيدي المحاولة.");
  }
  try { editor = await store.isEditor(id); } catch { editor = false; }
  const key = new URLSearchParams(location.search).get("k");
  if (demoMode && id === "ev_demo" && !editor) editor = await store.unlock(id, "123456"); // التجربة: بدون رمز
  if (key) { // رابط التعديل الخاص: يفتح التعديل تلقائيًا ثم يُخفي الرمز من العنوان
    if (!editor) editor = await store.unlock(id, key).catch(() => false);
    history.replaceState(null, "", location.pathname + "?id=" + id);
  }
  store.subscribe(id, (d) => { ev = d; if (!dlg.open) render(); });
  render();
  timer = setInterval(updateCount, 1000);
}

/* ───────── العرض ───────── */
function setupScreen() {
  applyTheme(ev.theme);
  app.innerHTML = `${banner}<main class="center"><form id="s0" class="panel setup" novalidate>
    <h1 style="font-size:34px;margin:0">أهلًا بكِ 🌸</h1>
    <p class="muted" style="margin-top:4px">اختاري نوع المناسبة وموعدها ونجهّز لكِ كل شيء.</p>
    ${editor ? "" : `<label class="f">رمز التعديل (من رسالة المنظّمة)<input type="password" name="pin" inputmode="numeric" autocomplete="off" required></label>`}
    <div class="f">نوع المناسبة
      <div class="types">${TYPES.map((t, i) => `<label class="type"><input type="radio" name="type" value="${t.id}" ${i === 0 ? "checked" : ""}><span><b>${t.icon} ${t.label}</b></span></label>`).join("")}</div></div>
    <label class="f">تاريخ ووقت المناسبة<input type="datetime-local" name="date" value="${esc(ev.eventDate || "")}" required></label>
    ${themeHtml(ev)}
    <p id="err" role="alert" style="color:var(--danger);margin:8px 0 0"></p>
    <div class="actions"><button class="btn">ابدئي ✓</button></div></form></main>`;
  const form = $("#s0"); let touched = false;
  bindTheme(form);
  form.querySelector("#sw").addEventListener("click", (e) => { if (e.isTrusted) touched = true; });
  form.querySelector("#cc").addEventListener("input", () => (touched = true));
  const byId = (v) => TYPES.find((t) => t.id === v);
  const pickDefault = () => { if (touched) return; const c = byId(form.querySelector("[name=type]:checked").value).accent; const sw = form.querySelector(`.sw[data-c="${c}"]`); if (sw) sw.click(); };
  form.querySelectorAll("[name=type]").forEach((r) => r.addEventListener("change", pickDefault));
  pickDefault();
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    if (!f.get("date")) return ($("#err").textContent = "اختاري تاريخ المناسبة");
    if (!editor) {
      const ok = await store.unlock(id, String(f.get("pin") || "").trim()).catch(() => false);
      if (!ok) return ($("#err").textContent = "رمز التعديل غير صحيح");
      editor = true;
    }
    const t = TYPES.find((x) => x.id === f.get("type")), tpl = TEMPLATES.find((x) => x.id === t.id);
    Object.assign(ev, { title: t.label, subtitle: tpl.subtitle, templateId: t.id, eventDate: f.get("date"), theme: readTheme(f), setupDone: true, ...instantiate(tpl) });
    try { await store.saveEvent(id, pickSaved()); } catch { return ($("#err").textContent = "تعذر الحفظ، حاولي مرة أخرى"); }
    render();
  });
}
const pickSaved = () => ({ templateId: ev.templateId || "",
  title: ev.title, subtitle: ev.subtitle || "", eventDate: ev.eventDate, venue: ev.venue || "", guests: ev.guests || 0, budgetTotal: ev.budgetTotal || 0,
  address: ev.address || "", mapUrl: ev.mapUrl || "", contactName: ev.contactName || "", contactPhone: ev.contactPhone || "", dressCode: ev.dressCode || "",
  notes: ev.notes || "", officiant: ev.officiant || "", officiantPhone: ev.officiantPhone || "", schedule: ev.schedule || [], theme: ev.theme || { accent: "#9a6b85", font: "serif" },
  setupDone: !!ev.setupDone, cards: ev.cards, checklist: ev.checklist, catsCustom: ev.catsCustom || [],
});

let view = "items";
const openGroups = new Set(), openItems = new Set(); let groupsInit = false, itemsBy = null, openSec = null;
const svg = (d) => `<svg class="ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const IC = { dress: "M12 6a2 2 0 1 0-2-2M12 6v2l8 6a1.5 1.5 0 0 1-.9 2.7H4.9A1.5 1.5 0 0 1 4 14l8-6", venue: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 10h.01M15 10h.01", cup: "M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8zM17 9h1.5a2.5 2.5 0 0 1 0 5H17M7 3v2M11 3v2M15 3v2", camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7", bag: "M5 8h14l1 12H4zM9 8V6a3 3 0 0 1 6 0v2", user: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1", pen: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4", back: "M9 6l6 6-6 6" };
const SEC_ICON = { "الإطلالة والجمال": svg(IC.dress), "المكان والتنظيم": svg(IC.venue), "الضيافة والمدعوون": svg(IC.cup), "التوثيق": svg(IC.camera), "شنطة الملكة": svg(IC.bag), "متابعة تجهيزات العريس": svg(IC.user) };
const picOf = (c) => !!c.img || !isMelka() || !c.core || PIC_IDS.has(c.id);
const secOf = (c) => c.sec || MELKA_SEC[c.id] || (c.id.startsWith("b_") ? "شنطة الملكة" : "") || c.cat || c.group || GROUP_DEFAULT;
const keyOf = (c) => (itemsBy === "sec" ? secOf(c) : c.group || GROUP_DEFAULT);
const nf = (n) => Number(n || 0).toLocaleString("ar-SA");
const GROUP_DEFAULT = "بنود إضافية";

function itemHtml(c) {
  const isDone = c.status === "done";
  const subs = (c.subs?.length ? `<ul class="subs">${c.subs.map((x) => `<li><label><input type="checkbox" ${x.done ? "checked" : ""} ${editor ? "" : "disabled"} data-act="sub" data-c="${c.id}" data-s="${x.id}">${esc(x.t)}</label>${editor ? `<button class="x" data-act="subdel" data-c="${c.id}" data-s="${x.id}" aria-label="حذف الخطوة">×</button>` : ""}</li>`).join("")}</ul>` : "") + (editor ? `<form class="subadd" data-act="subadd" data-c="${c.id}"><input type="text" name="t" placeholder="+ إضافة خطوة" aria-label="إضافة خطوة"><button class="sbtn">إضافة</button></form>` : "");
  const subDone = c.subs?.length ? `${c.subs.filter((s) => s.done).length}/${c.subs.length}` : "";
  const rows = [
    c.date && ["📅", esc(c.date)],
    c.budget && ["💰", `${nf(c.budget)} ر.س${c.paid ? ` — مدفوع ${nf(c.paid)}` : ""}`],
    c.link && ["🔗", `<a class="btnlink" href="${esc(c.link)}" target="_blank" rel="noopener">فتح الحساب / الرابط</a>`],
    (c.supplier || c.phone) && ["🏪", `${esc(c.supplier || "")} ${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" dir="ltr">${esc(c.phone)}</a>` : ""}`],
    c.note && ["📝", esc(c.note)],
  ].filter(Boolean);
  return `<details class="item ${c.status}" data-i="${c.id}" ${openItems.has(c.id) ? "open" : ""}>
    <summary>
      ${editor ? `<button class="tick ${isDone ? "" : "off"}" data-act="toggle" data-c="${c.id}" aria-label="تبديل الحالة" aria-pressed="${isDone}">✓</button>` : `<span class="tick ${isDone ? "" : "off"}" aria-hidden="true">✓</span>`}
      <span class="it"><b>${esc(c.title)}</b><span class="badges">${c.when ? `<em class="bdg">${esc(c.when)}</em>` : ""}${c.cost || c.budget ? `<em class="bdg money">${nf(c.cost || c.budget)} ر.س</em>` : ""}${itemsBy === "time" ? `<em class="bdg sec">${esc(secOf(c))}</em>` : ""}</span></span>
      ${subDone ? `<span class="chip">${subDone}</span>` : ""}
      ${c.img ? `<img class="thumb" src="${esc(c.img)}" alt="" loading="lazy">` : editor && picOf(c) ? `<button class="camb" data-act="edit" data-c="${c.id}" aria-label="إضافة صورة">${svg(IC.camera)}</button>` : ""}
      ${editor ? `<button class="penb" data-act="edit" data-c="${c.id}" aria-label="تعديل">${svg(IC.pen)}</button>` : ""}
      <span class="chev" aria-hidden="true">‹</span>
    </summary>
    <div class="idet">
      ${c.img ? `<img class="full" src="${esc(c.img)}" alt="${esc(c.title)}" loading="lazy">` : ""}
      ${subs}
      ${rows.map(([i, v]) => `<div class="meta">${i} ${v}</div>`).join("")}
      ${c.svc && editor && !c.phone && !c.link && !c.supplier ? `<button class="sbtn contacthint" data-act="edit" data-c="${c.id}">📞 أضيفي اسم ورقم أو حساب المختصة ليسهل التواصل</button>` : ""}
      ${c.tip ? `<div class="tip">💡 ${esc(c.tip)}</div>` : ""}
      ${editor && !c.core ? `<div class="cardbtns"><button class="sbtn" data-act="delcard" data-c="${c.id}">حذف البند</button></div>` : ""}
    </div></details>`;
}

function itemsView(cards) {
  if (itemsBy === null) itemsBy = isMelka() ? "sec" : "time";
  const shown = cards.filter((c) => filter === "all" || c.status === filter);
  const groups = [];
  cards.forEach((c) => { const g = keyOf(c); if (!groups.find((x) => x.g === g)) groups.push({ g, all: [], list: [] }); });
  if (itemsBy === "sec" && isMelka()) groups.sort((a, b) => { const i = MELKA_SECTIONS.indexOf(a.g), j = MELKA_SECTIONS.indexOf(b.g); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
  cards.forEach((c) => { const o = groups.find((x) => x.g === keyOf(c)); o.all.push(c); if (shown.includes(c)) o.list.push(c); });
  if (!groupsInit) { // أول مرة: نفتح أول قسم فيه بنود باقية
    const first = groups.find((x) => x.all.some((c) => c.status !== "done")) || groups[0];
    if (first) openGroups.add(first.g); groupsInit = true;
  }
  const by0 = `<div class="seg2" style="grid-template-columns:1fr 1fr;margin-bottom:10px" role="group" aria-label="طريقة العرض"><button data-act="itemsby" data-k="sec" aria-pressed="${itemsBy === "sec"}">الأقسام</button><button data-act="itemsby" data-k="time" aria-pressed="${itemsBy === "time"}">حسب الموعد</button></div>`;
  if (itemsBy === "sec" && isMelka()) {
    const cur = groups.find((x) => x.g === openSec);
    if (!cur) {
      return `${by0}<div class="seccards">${groups.map(({ g, all }) => {
        const d = all.filter((c) => c.status === "done").length, p = Math.round((d / all.length) * 100);
        return `<button class="seccard" data-act="opensec" data-g="${esc(g)}"><span class="sico">${SEC_ICON[g] || svg(IC.dress)}</span><b>${esc(g)}</b><span class="mini"><i style="width:${p}%"></i></span><small>${d} من ${all.length}</small></button>`;
      }).join("")}</div>${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ إضافة بند</button></div>` : ""}`;
    }
    const d = cur.all.filter((c) => c.status === "done").length;
    const pc = cur.all.length ? Math.round((d / cur.all.length) * 100) : 0;
    return `<div class="sechead"><button class="sbtn" data-act="opensec" data-g="">→ رجوع للأقسام</button></div>
      <div class="sechead2"><h2>${SEC_ICON[cur.g] || ""}${esc(cur.g)}</h2><span class="gcount">${d} من ${cur.all.length} منجز</span></div>
      <div class="bar" aria-label="تقدم القسم"><i style="width:${pc}%"></i></div>
      <div class="seg2" role="group" aria-label="تصفية">${[["all", "الكل"], ["todo", "باقي"], ["done", "تم"]].map(([k, l]) => `<button data-act="filter" data-k="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}</div>
      <div class="list" style="margin-top:10px">${cur.list.map(itemHtml).join("") || `<p class="muted" style="text-align:center;margin:24px 0">لا توجد بنود هنا.</p>`}</div>
      ${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ إضافة بند</button></div>` : ""}`;
  }
  const only = groups.length === 1;
  const body = groups.filter((x) => x.list.length).map(({ g, all, list }) => {
    const d = all.filter((c) => c.status === "done").length, p = Math.round((d / all.length) * 100);
    return `<details class="grp" data-g="${esc(g)}" ${only || openGroups.has(g) || filter !== "all" ? "open" : ""}>
      <summary><span class="gname">${esc(g)}</span><span class="mini"><i style="width:${p}%"></i></span><span class="gcount">${d}/${all.length}</span><span class="chev" aria-hidden="true">‹</span></summary>
      <div class="list">${list.map(itemHtml).join("")}</div></details>`;
  }).join("");
  const by = isMelka() ? by0 : "";
  return `${by}<div class="seg2" role="group" aria-label="تصفية">${[["all", "الكل"], ["todo", "باقي"], ["done", "تم"]].map(([k, l]) => `<button data-act="filter" data-k="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}</div>
    ${body || `<p class="muted" style="text-align:center;margin:30px 0">لا توجد بنود هنا.</p>`}
    ${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ إضافة بند</button></div>` : ""}`;
}

/* ───────── المهام: أجندة وتقويم ───────── */
const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDay = (s) => new Date(s + "T00:00").toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long", day: "numeric", month: "long" });
const fmtTime = (t) => (t ? new Date("2000-01-01T" + t).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" }) : "");
let taskMode = "agenda", calMonth = new Date(), selDay = null;
const DAYS = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

const CATS = [
  { id: "care", n: "عناية وجمال", c: "#c0518a", ex: "ليزر، حمام مغربي، منكير وبدكير، تنظيف البشرة" },
  { id: "fit", n: "بروفات وتعديل", c: "#d33f49", ex: "قياس الفستان، تجربة الكعب، بروفة الميك أب" },
  { id: "pick", n: "استلام وتسليم", c: "#3a78c2", ex: "استلام الفستان، المسكة، التوزيعات" },
  { id: "book", n: "حجوزات وتأكيدات", c: "#2f9461", ex: "حجز المصورة، الكوشة، الضيافة، تأكيد المواعيد" },
  { id: "pay", n: "دفعات ومستحقات", c: "#e07b1f", ex: "عربون الفستان أو المصورة، تصفية الحساب" },
  { id: "rem", n: "تذكيرات وتحضيرات", c: "#a8812f", ex: "شنطة يوم الملكة، عدد الضيوف، الأغاني" },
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

function catFields(k = {}, withNew = false) {
  if (!isMelka()) return `<label class="f">اختيار التصنيف<select name="kind"><option value="task" ${k.kind !== "appt" ? "selected" : ""}>مهمة / تذكير</option><option value="appt" ${k.kind === "appt" ? "selected" : ""}>موعد</option></select></label>`;
  const sel = `<label class="f">اختيار التصنيف<select name="cat">${allCats().map((c) => `<option value="${c.id}" ${(k.cat || "rem") === c.id ? "selected" : ""}>${esc(c.n)}</option>`).join("")}</select></label>`;
  if (!withNew) return sel;
  const cur = allCats().find((c) => c.id === (k.cat || "rem")) || CATS[5];
  const row = (c) => `<li class="copt"><button type="button" class="cname" data-act="catopt" data-id="${c.id}"><span class="dot" style="background:${c.c}"></span>${esc(c.n)}</button>${editor && c.id.startsWith("c_") ? `<button type="button" class="catx" data-act="delcat" data-id="${c.id}" aria-label="حذف التصنيف ${esc(c.n)}">✕</button>` : ""}</li>`;
  return `<div class="f catpick"><span>اختيار التصنيف</span><input type="hidden" name="cat" value="${cur.id}">
    <button type="button" class="cpbtn" data-act="catpick"><span class="dot" style="background:${cur.c}"></span><span class="cpname">${esc(cur.n)}</span><span class="chev" aria-hidden="true">⌄</span></button>
    <ul class="catlist" hidden>${allCats().map(row).join("")}<li class="copt"><button type="button" class="cname" data-act="newcatopen">➕ تصنيف جديد…</button></li></ul></div>`;
}
function readCat(f, k) {
  if (isMelka()) k.cat = f.get("cat") || "rem"; else k.kind = f.get("kind") || "task";
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const colorTaken = (h) => allCats().some((c) => { const a = rgb(c.c), b = rgb(h); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 70; });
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
      <b>${d}</b>${s === evDay && T ? `<i>${T.icon}</i>` : ""}${chips}${a.length > 2 ? `<small>+${a.length - 2}</small>` : ""}</button>`);
  }
  const dayItems = [...(byDay[selDay] || [])];
  if (T && selDay === evDay) dayItems.unshift({ pseudo: true, icon: T.icon, t: `يوم ${T.label}`, date: evDay, time: ev.eventDate.slice(11, 16) });
  const filters = isMelka() ? `<div class="cfilter" role="group" aria-label="تصفية حسب التصنيف">
      <button data-act="cfilter" data-k="all" aria-pressed="${calFilter === "all"}">الكل</button>
      ${allCats().map((c) => `<button data-act="cfilter" data-k="${c.id}" aria-pressed="${calFilter === c.id}"><span class="dot" style="background:${c.c}"></span>${esc(c.n)}</button>`).join("")}<button data-act="newcatopen" class="addcat">➕ تصنيف جديد</button></div>
    <details class="legend"><summary>ما معنى الألوان؟</summary>${CATS.map((c) => `<p><span class="dot" style="background:${c.c}"></span><b>${esc(c.n)}</b>${c.ex ? ` — <span class="muted">${c.ex}</span>` : ""}</p>`).join("")}<p class="muted">لإنشاء تصنيف جديد بلون خاص: اختاري «➕ تصنيف جديد» من قائمة التصنيف عند إضافة مهمة.</p></details>` : "";
  const form = editor ? `<form class="taskform panel" data-act="addchk"><b>${esc(fmtDay(selDay))}</b>
      <input type="hidden" name="date" value="${esc(selDay)}">
      <div class="tfields">${catFields({}, true)}
      <label class="f">أضيفي مهمة لجدول هذا اليوم<input type="text" name="t" required></label>
      <label class="f tm">الوقت (اختياري)<input type="time" name="time"></label>
      <div class="actions"><button class="btn">إضافة</button></div></div>
</form>` : "";
  return `${filters}<div class="calhead"><button class="x" data-act="calnav" data-k="1" aria-label="الشهر التالي" style="color:var(--ink)">›</button>
      <b>${esc(first.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long", year: "numeric" }))}</b>
      <button class="x" data-act="calnav" data-k="-1" aria-label="الشهر السابق" style="color:var(--ink)">‹</button></div>
    <div class="cal"><div class="cw">${DAYS.map((d) => `<span>${d}</span>`).join("")}</div><div class="cg">${cells.join("")}</div></div>
    <h3 class="bk">${esc(fmtDay(selDay))}${selDay === today ? " · اليوم" : ""}</h3>
    ${dayItems.length ? `<ul class="check">${dayItems.map(taskRow).join("")}</ul>` : `<p class="muted" style="margin:6px 0">لا توجد مهام في هذا اليوم. اكتبي ما تحتاجينه أدناه.</p>`}
    ${form}`;
}

function delCatDialog(cid) {
  const c = (ev.catsCustom || []).find((x) => x.id === cid); if (!c) return;
  const n = (ev.checklist || []).filter((k) => k.cat === cid).length;
  openDlg(`<form method="dialog" id="dcf"><h3>حذف التصنيف</h3>
    <p>سيتم حذف تصنيف «${esc(c.n)}».${n ? ` ${n} مهمة فيه ستنتقل إلى «تذكيرات وتحضيرات» ولن تُحذف.` : ""}</p>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn danger">حذف التصنيف</button></div></form>`);
  $("#dcf").addEventListener("submit", () => {
    (ev.checklist || []).forEach((k) => { if (k.cat === cid) k.cat = "rem"; });
    ev.catsCustom = ev.catsCustom.filter((x) => x.id !== cid);
    if (calFilter === cid) calFilter = "all";
    persist(); toast("تم حذف التصنيف");
  });
}

function newCatDialog() {
  openDlg(`<form method="dialog" id="ncf"><h3>تصنيف جديد</h3>
    <label class="f">اسم التصنيف<input type="text" id="ncname" required></label>
    <label class="f">لونه (لازم يختلف عن ألوان التصنيفات الأخرى)<input type="color" id="nccolor" value="${freeColor()}"></label>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">إنشاء التصنيف</button></div></form>`);
  $("#ncf").addEventListener("submit", (e) => {
    const n = $("#ncname").value.trim(), c = $("#nccolor").value;
    if (!n) { e.preventDefault(); return toast("اكتبي اسم التصنيف"); }
    if (allCats().some((x) => x.n === n)) { e.preventDefault(); return toast("هذا الاسم موجود"); }
    if (colorTaken(c)) { e.preventDefault(); return toast("هذا اللون قريب من لون تصنيف آخر، اختاري لونًا مختلفًا"); }
    (ev.catsCustom ||= []).push({ id: "c_" + uid(), n, c }); persist(); toast("تم إنشاء التصنيف ✓");
  });
  setTimeout(() => $("#ncname")?.focus(), 50);
}

function taskDialog(k) {
  openDlg(`<form method="dialog" id="tf"><h3>تعديل المهمة</h3>
    <label class="f">المهمة<input type="text" name="t" value="${esc(k.t)}" required></label>
    <div class="row2"><label class="f">التاريخ<input type="date" name="date" value="${esc(k.date || "")}"></label><label class="f">الوقت<input type="time" name="time" value="${esc(k.time || "")}"></label></div>
    <div class="row2">${catFields(k)}</div>
    <div class="actions"><button type="button" class="btn danger" id="deltask">حذف</button><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">حفظ</button></div></form>`);
  $("#tf").addEventListener("submit", (e) => { const f = new FormData(e.target); k.t = f.get("t").trim() || k.t; k.date = f.get("date") || k.date; k.time = f.get("time"); readCat(f, k); persist(); });
  $("#deltask").onclick = () => { ev.checklist = ev.checklist.filter((x) => x.id !== k.id); persist(); dlg.close(); };
}

function budgetView(cards) {
  const cost = (c) => Number(c.cost || c.budget) || 0;
  const spent = cards.reduce((t, c) => t + cost(c), 0);
  const paid = cards.reduce((t, c) => t + (Number(c.paid) || 0), 0);
  const cap = Number(ev.budgetTotal) || 0, left = cap - spent;
  const pct = Math.min(100, Math.round((spent / (cap || spent || 1)) * 100));
  const rows = cards.filter((c) => cost(c)).sort((a, b) => cost(b) - cost(a));
  return `<div class="stats three">
      <div class="stat"><span>الميزانية الكلية</span><b>${cap ? nf(cap) : "—"}</b></div>
      <div class="stat"><span>الإجمالي المصروف</span><b>${nf(spent)}</b></div>
      <div class="stat ${cap ? (left < 0 ? "bad" : "good") : ""}"><span>المتبقي</span><b>${cap ? nf(left) : "—"}</b></div>
    </div>
    ${cap ? `<div class="bar" style="margin-top:14px" aria-label="نسبة المصروف من الميزانية"><i style="width:${pct}%;background:${left < 0 ? "var(--danger)" : "var(--sage)"}"></i></div>${left < 0 ? `<p class="muted" style="margin:6px 0 0;color:var(--danger)">تجاوزتِ الميزانية بمقدار ${nf(-left)} ر.س</p>` : ""}` : ""}
    <p class="muted" style="margin:10px 0 0">المدفوع فعليًا (عربون ودفعات): ${nf(paid)} ر.س · المتبقي دفعه: ${nf(Math.max(0, spent - paid))} ر.س</p>
    ${editor ? `<label class="f" style="margin-top:14px">الميزانية الكلية بالريال (اختياري)<input type="number" min="0" inputmode="numeric" value="${cap || ""}" data-act="budgetcap"></label>` : ""}
    <h2 class="vh">أين تذهب الميزانية</h2>
    ${rows.length ? `<ul class="check">${rows.map((c) => `<li><span class="tt">${esc(c.title)}${c.paid ? `<small class="muted">مدفوع ${nf(c.paid)}</small>` : ""}</span><b>${nf(cost(c))}</b></li>`).join("")}</ul>` : `<p class="muted">سجّلي تكلفة كل بند من نافذة تعديله وستظهر هنا مباشرة.</p>`}
  `;
}

const VIEWS = [["items", "البنود"], ["tasks", "المهام"], ["info", "المعلومات"], ["budget", "الميزانية"]];

function render() {
  if (!ev.setupDone) { if (!$("#s0")) setupScreen(); return; }
  applyTheme(ev.theme);
  const cards = ev.cards || [];
  const done = cards.filter((c) => c.status === "done").length;
  const pct = cards.length ? Math.round((done / cards.length) * 100) : 0;
  const content = view === "items" ? itemsView(cards) : view === "tasks" ? tasksView() : view === "budget" ? budgetView(cards) : (infoHtml(ev, fmtDate) || `<p class="muted">لم تُضف معلومات بعد.</p>`);
  const scroll = window.scrollY;

  app.innerHTML = `${banner}
  <header class="hero" data-type="${esc(ev.templateId || "")}"><div class="wrap">
    <div class="topbar"><span class="muted">${esc(ev.venue || "")}</span>
      ${editor ? `<button class="pill on" data-act="settings">⚙ الإعدادات</button>` : `<button class="pill" data-act="unlock">🔒 تعديل</button>`}</div>
    ${(() => { const t = TYPES.find((x) => x.id === ev.templateId); return t ? `<div class="tbadge">${t.icon} ${t.label}</div>` : ""; })()}
    <h1>${esc(ev.title)}</h1>
    ${(() => { const t = TYPES.find((x) => x.id === ev.templateId); return t ? `<div class="tagline">${esc(t.tagline)}</div>` : ""; })()}
    <div class="date">${ev.eventDate ? esc(fmtDate(ev.eventDate)) : ""}</div>
    <div class="count" id="count" aria-live="off"></div>
    <div class="heroprog"><div class="bar"><i style="width:${pct}%"></i></div><span>${pct}٪ منجز · ${done} من ${cards.length}</span></div>
  </div></header>
  <nav class="vnav" aria-label="الأقسام"><div class="wrap">${VIEWS.map(([k, l]) => `<button data-act="view" data-k="${k}" aria-current="${view === k}">${l}</button>`).join("")}</div></nav>
  <main class="wrap vmain">${content}</main>
  <footer>${editor ? "أنتِ في وضع التعديل" : "عرض فقط"}</footer>`;
  window.scrollTo(0, scroll);
  updateCount();
}

function updateCount() {
  const el = $("#count"); if (!el || !ev.eventDate) return;
  let ms = new Date(ev.eventDate) - Date.now();
  if (ms <= 0) { el.innerHTML = `<div class="unit days"><b>🎉</b><span>تمت المناسبة</span></div>`; return; }
  const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60;
  el.innerHTML = `<div class="unit days"><b>${d}</b><span>يوم</span></div>` +
    [[h, "ساعة"], [m, "دقيقة"], [s, "ثانية"]].map(([n, l]) => `<div class="unit"><b>${String(n).padStart(2, "0")}</b><span>${l}</span></div>`).join("");
}

/* ───────── الحفظ ───────── */
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    store.saveEvent(id, pickSaved()).catch(() => toast("تعذر الحفظ — تحققي من الاتصال"));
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
  else if (a === "view") { view = b.dataset.k; window.scrollTo(0, 0); render(); }
  else if (a === "catpick") { const l = b.closest(".catpick").querySelector(".catlist"); l.hidden = !l.hidden; }
  else if (a === "catopt") {
    const cp = b.closest(".catpick"), c = allCats().find((x) => x.id === b.dataset.id); if (!c) return;
    cp.querySelector("[name=cat]").value = c.id; cp.querySelector(".cpname").textContent = c.n; cp.querySelector(".cpbtn .dot").style.background = c.c; cp.querySelector(".catlist").hidden = true;
  }
  else if (a === "newcatopen") newCatDialog();
  else if (a === "delcat") delCatDialog(b.dataset.id);
  else if (a === "cfilter") { calFilter = b.dataset.k; render(); }
  else if (a === "calnav") { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + Number(b.dataset.k), 1); render(); }
  else if (a === "calday") { selDay = b.dataset.d; render(); }
  else if (a === "edittask") taskDialog(ev.checklist.find((k) => k.id === b.dataset.id))
  else if (a === "unlock") unlockDialog();
  else if (a === "settings") settingsDialog();
  else if (a === "toggle") { e.preventDefault(); const c = card(b.dataset.c); c.status = c.status === "done" ? "todo" : "done"; persist(); render(); }
  else if (a === "edit") { e.preventDefault(); cardDialog(card(b.dataset.c)); }
  else if (a === "subdel") { const c = card(b.dataset.c); c.subs = c.subs.filter((x) => x.id !== b.dataset.s); persist(); render(); }
  else if (a === "addcard") cardDialog({ id: "c_" + uid(), title: "", status: "todo", note: "", subs: [], group: "بنود إضافية", sec: openSec || MELKA_SECTIONS[1], isNew: true });
  else if (a === "delcard") {
    const c = card(b.dataset.c);
    openDlg(`<form method="dialog" id="dcd"><h3>حذف البند</h3><p>سيتم حذف «${esc(c.title)}» نهائيًا.</p><div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn danger">حذف</button></div></form>`);
    $("#dcd").addEventListener("submit", () => { ev.cards = ev.cards.filter((x) => x.id !== c.id); persist(); });
  }
  else if (a === "delchk") { ev.checklist = ev.checklist.filter((k) => k.id !== b.dataset.id); persist(); render(); }
});
app.addEventListener("change", (e) => {
  const b = e.target.closest("[data-act]"); if (!b || !editor) return;
  if (b.dataset.act === "budgetcap") { ev.budgetTotal = Number(b.value) || 0; persist(); render(); }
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
  if (e.target.dataset.act !== "addchk") return;
  e.preventDefault();
  const f = new FormData(e.target), t = f.get("t").trim(); if (!t) return;
  (ev.checklist ||= []).push({ id: "k_" + uid(), t, done: false, date: f.get("date") || "", time: f.get("time") || "" }); readCat(f, ev.checklist[ev.checklist.length - 1]); persist(); render();
});

/* ───────── النوافذ ───────── */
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
  openDlg(`<form method="dialog" id="sf" style="max-height:78vh;overflow:auto"><h3>إعدادات المناسبة</h3>
    <label class="f">اسم المناسبة<input type="text" name="title" value="${esc(ev.title)}" required></label>
    <div class="row2"><label class="f">تاريخ ووقت المناسبة<input type="datetime-local" name="date" value="${esc(ev.eventDate || "")}"></label>
    <label class="f">المدينة / اسم المكان<input type="text" name="venue" value="${esc(ev.venue || "")}"></label></div>
    ${detailsHtml(ev)}${themeHtml(ev)}
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn">حفظ</button></div></form>`);
  bindTheme($("#sf"));
  $("#sf").addEventListener("submit", (e) => {
    const f = new FormData(e.target);
    Object.assign(ev, { title: f.get("title").trim(), eventDate: f.get("date"), venue: f.get("venue").trim(), ...readDetails(f), theme: readTheme(f) });
    persist();
  });
}

function cardDialog(c) {
  let img = c.img || "";
  const subRow = (s) => `<div class="subedit"><input type="text" value="${esc(s.t)}" data-sid="${s.id}" data-done="${s.done ? 1 : 0}" placeholder="خطوة"><button type="button" class="mv" data-mv="-1" aria-label="رفع الخطوة">▲</button><button type="button" class="mv" data-mv="1" aria-label="إنزال الخطوة">▼</button><button type="button" class="x" data-rm aria-label="حذف الخطوة">×</button></div>`;
  openDlg(`<form method="dialog" id="cf"><h3>${c.isNew ? "بند جديد" : "تعديل البند"}</h3>
    <label class="f">العنوان<input type="text" name="title" value="${esc(c.title)}" required></label>
    <div class="row2">
      <label class="f">الحالة<select name="status"><option value="todo" ${c.status === "todo" ? "selected" : ""}>باقي</option><option value="done" ${c.status === "done" ? "selected" : ""}>تم</option></select></label>
      <label class="f">الموعد المقترح (عدّليه أو احذفيه)<input type="text" name="when" value="${esc(c.when || "")}" placeholder="مثال: قبل شهرين"></label>
    </div>
    <div class="f">خطوات العمل<div id="subs">${(c.subs || []).map(subRow).join("")}</div><button type="button" class="sbtn" id="addsub" style="margin-top:6px;width:max-content">+ إضافة خطوة جديدة</button></div>
    <details class="more" open><summary>المختصة والتكلفة والملاحظات</summary>
      <div class="row2">
        <label class="f">الاسم (المختصة / المحل)<input type="text" name="supplier" value="${esc(c.supplier || "")}"></label>
        <label class="f">رقم التواصل<input type="tel" name="phone" value="${esc(c.phone || "")}" dir="ltr" inputmode="tel"></label>
      </div>
      <label class="f">رابط الحساب (إنستغرام / واتساب / خريطة)<input type="url" name="link" value="${esc(c.link || "")}" dir="ltr" placeholder="https://"></label>
      <div class="row2">
        <label class="f">التكلفة (ر.س)<input type="number" name="cost" min="0" inputmode="numeric" value="${esc(c.cost || c.budget || "")}"></label>
        <label class="f">المدفوع / العربون (ر.س)<input type="number" name="paid" min="0" inputmode="numeric" value="${esc(c.paid || "")}"></label>
      </div>
      <label class="f">ملاحظات<textarea name="note">${esc(c.note || "")}</textarea></label>
      <input type="hidden" name="date" value="${esc(c.date || "")}">
      ${isMelka() ? `<label class="f">القسم<select name="sec">${MELKA_SECTIONS.map((x) => `<option ${secOf(c) === x ? "selected" : ""}>${x}</option>`).join("")}</select></label><input type="hidden" name="group" value="${esc(c.group || "")}">` : `<label class="f">القسم<input type="text" name="group" list="gl" value="${esc(c.group || "")}"><datalist id="gl">${[...new Set(ev.cards.map((x) => x.group).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>`}
    </details>
    ${picOf(c) ? `<div class="f">صورة للبند (اختياري)<label class="photobtn">${svg(IC.camera)} اختيار صورة<input type="file" accept="image/*" id="file" hidden></label></div>
    <div id="pv">${img ? `<img class="prev" src="${esc(img)}" alt="">` : ""}</div>` : ""}
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn" id="savebtn">حفظ</button></div></form>`);

  $("#addsub").onclick = () => $("#subs").insertAdjacentHTML("beforeend", subRow({ id: "s_" + uid(), t: "", done: false }));
  $("#subs").onclick = (e) => {
    const row = e.target.closest(".subedit"); if (!row) return;
    if (e.target.closest("[data-rm]")) row.remove();
    const mv = e.target.closest("[data-mv]"); if (!mv) return;
    if (mv.dataset.mv === "-1" && row.previousElementSibling) row.parentElement.insertBefore(row, row.previousElementSibling);
    if (mv.dataset.mv === "1" && row.nextElementSibling) row.parentElement.insertBefore(row.nextElementSibling, row);
  };
  if ($("#file")) $("#file").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $("#savebtn").disabled = true; toast("جاري ضغط الصورة ورفعها…");
    try {
      const blob = await compressImage(f);
      img = await store.uploadImage(id, c.id, blob);
      $("#pv").innerHTML = `<img class="prev" src="${esc(img)}" alt="">`;
    } catch { toast("تعذر رفع الصورة"); }
    $("#savebtn").disabled = false;
  };
  $("#cf").addEventListener("submit", (e) => {
    const f = new FormData(e.target);
    c.title = f.get("title").trim(); c.status = f.get("status"); c.date = f.get("date").trim();
    c.group = f.get("group").trim() || "بنود إضافية"; if (f.get("sec")) c.sec = f.get("sec"); c.cost = Number(f.get("cost")) || 0; c.budget = 0; c.when = f.get("when").trim(); c.paid = Number(f.get("paid")) || 0; c.supplier = f.get("supplier").trim(); c.phone = f.get("phone").trim(); c.link = /^https?:\/\//i.test(f.get("link").trim()) ? f.get("link").trim() : ""; c.note = f.get("note").trim(); c.img = img;
    c.subs = [...$("#subs").querySelectorAll("input")].filter((i) => i.value.trim()).map((i) => ({ id: i.dataset.sid, t: i.value.trim(), done: i.dataset.done === "1" }));
    if (c.subs.length && c.subs.every((s) => s.done)) c.status = "done";
    if (c.isNew) { delete c.isNew; ev.cards.push(c); }
    persist();
  });
}

boot();

// تذكّر الأقسام والبنود المفتوحة عبر إعادة الرسم
app.addEventListener("toggle", (e) => {
  const d = e.target;
  if (d.classList.contains("grp")) d.open ? openGroups.add(d.dataset.g) : openGroups.delete(d.dataset.g);
  else if (d.classList.contains("item")) d.open ? openItems.add(d.dataset.i) : openItems.delete(d.dataset.i);
}, true);


