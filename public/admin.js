import { store, demoMode, genPin } from "./store.js";
import { $, esc, toast } from "./util.js";

const app = $("#app");
let user = null;
let readyOpen = false;
const LOGO = `<img class="alogo" src="logo.png" alt="RefMade">`;
const day = (t) => (t ? new Date(t).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", year: "numeric" }) : "—");
const until = (t, now) => Math.ceil((t - now) / 864e5);

const base = () => location.origin + location.pathname.replace(/[^/]*$/, "");
const linkFor = (id) => `${base()}?id=${id}`;

store.onAdmin((u) => { user = u; u ? dashboard() : loginView(); });

function loginView() {
  app.innerHTML = `${demoMode ? `<div class="banner">وضع التجربة — أي بيانات دخول تعمل.</div>` : ""}
  <div class="alogin">${LOGO}<div class="panel"><h1>لوحة الإدارة</h1>
  <form id="lf"><label class="f">البريد<input type="email" name="e" required autocomplete="username"></label>
  <label class="f">كلمة المرور<input type="password" name="p" autocomplete="current-password" ${demoMode ? "" : "required"}></label>
  <p id="err" style="color:var(--danger)" role="alert"></p><div class="actions"><button class="btn">دخول</button></div></form></div></div>`;
  $("#lf").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await store.adminLogin(f.get("e"), f.get("p")); } catch { $("#err").textContent = "بيانات الدخول غير صحيحة"; }
  };
}

async function dashboard() {
  const events = await store.listEvents();
  const now = Date.now();
  const unused = events.filter((e) => e.batch !== undefined && e.days && !e.activatedAt && e.expiresAt > now); // روابط جاهزة لم تُباع بعد
  // اللي فتحت رابطها تطلع كبطاقة، واللي ما انفتح في قائمة مطوية
  const opened = (e) => !!(e.setupDone || e.activatedAt || !e.days);
  const brides = events.filter(opened).sort((a, b) => a.expiresAt - b.expiresAt);
  brides.sort((a, b) => (b.expiresAt > now) - (a.expiresAt > now)); // المنتهية آخر شي
  const ready = events.filter((e) => !opened(e));
  const soon = brides.filter((e) => e.expiresAt > now && until(e.expiresAt, now) <= 14).length;
  const over = brides.filter((e) => e.expiresAt <= now).length;
  const acts = (e, on) => `<div class="acts"><button class="sbtn main" data-a="link" data-id="${e.id}" data-pin="${esc(e.pin)}">نسخ الرابط</button><button class="sbtn" data-a="copy" data-id="${e.id}" data-pin="${esc(e.pin)}">رسالة واتساب</button>
    ${on ? `<button class="sbtn" data-a="ext" data-id="${e.id}" aria-expanded="false">تعديل المدة</button>` : ""}<button class="sbtn del" data-a="del" data-id="${e.id}">حذف</button></div>`;
  const linkLine = (e) => `<div class="alink" dir="ltr">${esc(`${linkFor(e.id)}&k=${e.pin}`)}</div>`;
  const card = (e) => {
    const left = until(e.expiresAt, now), dead = e.expiresAt <= now;
    const [cls, tag] = dead ? ["end", "منتهي"] : left <= 14 ? ["soon", "ينتهي قريبًا"] : !e.setupDone ? ["wait", "فتحته وما عبّت بياناتها"] : ["ok", "فعّال"];
    const toEvent = e.setupDone && e.eventDate ? until(new Date(e.eventDate).getTime(), now) : null;
    const fact = (k, v, small = "") => `<div><small>${k}</small><b>${v}</b>${small ? `<em>${small}</em>` : ""}</div>`;
    return `<article class="bride ${cls}"><header><h3>${esc(e.title || e.label || "بدون اسم")}</h3><span class="tag">${tag}</span></header>
      ${e.bridePhone ? `<div class="phone"><span dir="ltr">${esc(e.bridePhone)}</span><a class="sbtn" href="https://wa.me/${esc(e.bridePhone.replace(/^0/, "966").replace(/\D/g, ""))}" target="_blank" rel="noopener">واتساب عليها</a></div>` : ""}
      <div class="facts">
        ${fact("تاريخ الملكة", e.setupDone ? day(e.eventDate) : "—", toEvent === null ? "" : toEvent > 0 ? `باقي ${toEvent} يوم` : toEvent === 0 ? "اليوم" : "تمت")}
        ${fact("أول فتح", day(e.activatedAt), e.createdAt ? `انعمل ${day(e.createdAt)}` : "")}
        ${fact("ينتهي رابطها", day(e.expiresAt), dead ? "انتهى" : `باقي ${left} يوم`)}
      </div>${linkLine(e)}${acts(e, true)}
      <form class="extf" data-id="${e.id}" hidden><label>كم يوم؟<input type="number" name="d" value="30" min="1" max="730" inputmode="numeric" required></label><button class="sbtn main" value="1">زيدي</button><button class="sbtn" value="-1">أنقصي</button></form></article>`;
  };

  app.innerHTML = `${demoMode ? `<div class="banner">وضع التجربة</div>` : ""}
  <div class="ahead">${LOGO}<h1>لوحة الإدارة</h1><button class="btn ghost" id="out">خروج</button></div>
  <div class="astats">
    <div><b>${brides.length - over}</b><small>عروس فعّالة</small></div>
    <div><b>${soon}</b><small>تنتهي خلال 14 يوم</small></div>
    <div><b>${over}</b><small>منتهية</small></div>
    <div><b id="left">${unused.length}</b><small>روابط جاهزة</small></div>
  </div>

  <section class="panel"><h2>رابط لعميلة جديدة</h2>
    <p class="muted" style="margin:8px 0">ما تحتاجين تكتبين شي: هي تكتب اسمها وتاريخها لما تفتحه، ومدته تنحسب لحالها (تنتهي بعد مناسبتها بأسبوعين، وبحد أقصى 12 شهرًا من أول فتح).</p>
    <div class="actions"><button class="btn" id="one">إنشاء رابط ونسخه</button></div>
    <div id="made"></div></section>

  <section class="alist"><h2>العرايس (${brides.length})</h2>
    <div class="brides">${brides.map(card).join("") || `<p class="panel muted">ما فيه عروس فتحت رابطها للحين.</p>`}</div></section>

  <details class="panel" id="ready" ${readyOpen ? "open" : ""}><summary>روابط جاهزة ما انفتحت (${ready.length})</summary>
    ${ready.map((e) => `<div class="rlink"><small>انعمل ${day(e.createdAt)}</small>${linkLine(e)}${acts(e, false)}</div>`).join("") || `<p class="muted">ما فيه.</p>`}</details>

  <section class="panel"><h2>دفعة روابط للبيع (سلة)</h2>
    <form id="bf"><label class="f">عدد الروابط<input type="number" name="n" value="50" min="1" max="500" required></label>
    <div class="actions"><button class="btn">توليد وتنزيل ملف CSV</button>
    <button class="btn ghost" type="button" id="dl" ${unused.length ? "" : "disabled"}>تنزيل غير المستخدمة (${unused.length})</button></div></form>
    <p id="bmsg" class="muted"></p></section>`;

  $("#out").onclick = () => store.adminLogout();
  $("#ready").ontoggle = (e) => (readyOpen = e.target.open);

  // رابط جديد: مهلة 30 يومًا من أول فتح لين تدخل تاريخها، ويحتفظ به سنتين لو ما انفتح
  const newLink = (batch) => store.createEvent({ label: "", expiresAt: Date.now() + 730 * 864e5, pin: genPin(), days: 30, batch });
  const today = new Date().toISOString().slice(0, 10);

  $("#one").onclick = async (e) => {
    e.target.disabled = true;
    try {
      const r = await newLink(today), msg = whatsapp(r.id, r.pin);
      await copy(msg);
      await dashboard();
      $("#made").innerHTML = `<p class="st-ok">تم الإنشاء ✓</p><textarea readonly rows="3">${esc(msg)}</textarea>`;
    } catch { toast("تعذر إنشاء الرابط"); e.target.disabled = false; }
  };

  const csv = (list) => {
    const rows = ["code", ...list.map((x) => `${linkFor(x.id)}&k=${x.pin}`)].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `links-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  $("#dl").onclick = () => csv(unused);
  $("#bf").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const n = Math.min(500, Number(f.get("n")));
    const btn = e.target.querySelector(".btn"); btn.disabled = true;
    const made = [];
    try {
      for (let i = 0; i < n; i++) {
        $("#bmsg").textContent = `جارٍ التوليد… ${i + 1} من ${n}`;
        const r = await newLink(today);
        made.push(r);
      }
      csv(made); toast(`تم توليد ${n} رابط`);
    } catch { toast("توقف التوليد قبل الاكتمال، راجعي العدّاد"); }
    dashboard();
  };

  // زيادة أو إنقاص المدة. adjust يحفظ قرارك حتى لو غيّرت العروس موعدها بعدين
  app.onsubmit = async (e) => {
    const f = e.target.closest(".extf"); if (!f) return;
    e.preventDefault();
    const n = Math.round(Number(f.d.value)), sign = e.submitter?.value === "-1" ? -1 : 1, ev = events.find((x) => x.id === f.dataset.id);
    if (!(n > 0)) return;
    const to = (sign > 0 ? Math.max(ev.expiresAt, Date.now()) : ev.expiresAt) + sign * n * 864e5;
    if (to <= Date.now() && !confirm("بهذا ينتهي رابطها الآن. متأكدة؟")) return;
    await store.updateMeta(ev.id, { expiresAt: to, adjust: (ev.adjust || 0) + Math.round((to - ev.expiresAt) / 864e5) });
    toast(sign > 0 ? `زادت المدة ${n} يوم` : `نقصت المدة ${n} يوم`); dashboard();
  };

  app.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    const { a, id, pin } = b.dataset;
    if (a === "copy") copy(whatsapp(id, pin));
    if (a === "link") copy(`${linkFor(id)}&k=${pin}`);
    if (a === "ext") { const f = b.closest(".bride").querySelector(".extf"); f.hidden = !f.hidden; b.setAttribute("aria-expanded", String(!f.hidden)); if (!f.hidden) f.d.select(); }
    if (a === "del" && confirm("حذف المناسبة نهائيًا مع بياناتها؟ لا يمكن التراجع.")) { await store.deleteEvent(id); dashboard(); }
  };
}


async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast("تم النسخ"); } catch { toast("انسخي النص يدويًا"); }
}

// رابط واحد خاص لصاحبة المناسبة
const whatsapp = (id, pin) =>
  `أهلًا 🌸\nهذا رابط صفحتك الخاصة، احفظيه ولا تشاركيه:\n${linkFor(id)}&k=${pin}`;
