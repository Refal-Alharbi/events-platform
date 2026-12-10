import { store, demoMode, genPin } from "./store.js";
import { $, esc, toast } from "./util.js";

const app = $("#app");
let user = null;

const base = () => location.origin + location.pathname.replace(/[^/]*$/, "");
const linkFor = (id) => `${base()}?id=${id}`;

store.onAdmin((u) => { user = u; u ? dashboard() : loginView(); });

function loginView() {
  app.innerHTML = `${demoMode ? `<div class="banner">وضع التجربة — أي بيانات دخول تعمل.</div>` : ""}
  <div class="panel" style="max-width:420px;margin:60px auto"><h1 style="font-size:32px">لوحة الإدارة</h1>
  <form id="lf"><label class="f">البريد<input type="email" name="e" required autocomplete="username"></label>
  <label class="f">كلمة المرور<input type="password" name="p" autocomplete="current-password" ${demoMode ? "" : "required"}></label>
  <p id="err" style="color:var(--danger)" role="alert"></p><div class="actions"><button class="btn">دخول</button></div></form></div>`;
  $("#lf").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    try { await store.adminLogin(f.get("e"), f.get("p")); } catch { $("#err").textContent = "بيانات الدخول غير صحيحة"; }
  };
}

async function dashboard() {
  const [tpls, events] = await Promise.all([store.listTemplates(), store.listEvents()]);
  const now = Date.now();
  app.innerHTML = `${demoMode ? `<div class="banner">وضع التجربة</div>` : ""}
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px"><h1 style="font-size:34px;margin:0">إدارة المناسبات</h1>
    <div class="acts"><button class="btn ghost" id="seed">رفع القوالب</button><button class="btn ghost" id="out">خروج</button></div></div>

  <section class="panel"><h2 style="font-family:var(--display);margin:0;color:var(--mauve)">مناسبة جديدة</h2>
    <form id="nf"><div class="row2">
      <label class="f">اسم المناسبة<input type="text" name="title" required placeholder="ملكة ماجد"></label>
      <label class="f">القالب<select name="tpl">${tpls.length ? tpls.map((t) => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join("") : `<option value="">— ارفعي القوالب أولًا —</option>`}</select></label>
      <label class="f">تاريخ ووقت المناسبة<input type="datetime-local" name="date" required></label>
      <label class="f">مدة بقاء الرابط بعد المناسبة (يوم)<input type="number" name="days" value="30" min="1" required></label>
    </div><div class="actions"><button class="btn" ${tpls.length ? "" : "disabled"}>إنشاء</button></div></form>
    <div id="made"></div></section>

  <section class="panel"><h2 style="font-family:var(--display);margin:0 0 8px;color:var(--mauve)">المناسبات (${events.length})</h2>
    <div style="overflow-x:auto"><table><thead><tr><th>الاسم</th><th>التاريخ</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
    ${events.map((e) => {
      const live = e.expiresAt > now;
      return `<tr><td>${esc(e.title)}<br><span class="muted">${esc(e.id)}</span></td><td>${esc((e.eventDate || "").replace("T", " "))}</td>
      <td class="${live ? "st-ok" : "st-end"}">${live ? "فعّال" : "منتهي"}<br><span class="muted">حتى ${new Date(e.expiresAt).toLocaleDateString("ar-SA-u-ca-gregory")}</span></td>
      <td><div class="acts"><button class="sbtn" data-a="copy" data-id="${e.id}" data-pin="${esc(e.pin)}">نسخ رسالة واتساب</button>
      <button class="sbtn" data-a="ext" data-id="${e.id}">+30 يوم</button><button class="sbtn" data-a="del" data-id="${e.id}">حذف</button></div></td></tr>`;
    }).join("") || `<tr><td colspan="4" class="muted">لا توجد مناسبات بعد.</td></tr>`}</tbody></table></div></section>`;

  $("#out").onclick = () => store.adminLogout();
  $("#seed").onclick = async () => { toast(`تم رفع ${await store.seedTemplates()} قوالب`); dashboard(); };

  $("#nf").onsubmit = async (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const expiresAt = new Date(f.get("date")).getTime() + Number(f.get("days")) * 864e5;
    const r = await store.createEvent({ title: f.get("title").trim(), eventDate: f.get("date"), templateId: f.get("tpl"), expiresAt, pin: genPin() });
    const msg = whatsapp(f.get("title").trim(), r.id, r.pin);
    $("#made").innerHTML = `<p class="st-ok">تم الإنشاء ✓</p><textarea readonly rows="6" id="msg">${esc(msg)}</textarea><div class="actions"><button class="btn" id="cp">نسخ الرسالة</button></div>`;
    $("#cp").onclick = () => copy(msg);
    const keep = $("#made").innerHTML; // تحديث الجدول مع إبقاء الرسالة ظاهرة
    await dashboard(); $("#made").innerHTML = keep; $("#cp").onclick = () => copy(msg);
  };

  app.onclick = async (e) => {
    const b = e.target.closest("[data-a]"); if (!b) return;
    const { a, id, pin } = b.dataset;
    if (a === "copy") copy(whatsapp(events.find((x) => x.id === id).title, id, pin));
    if (a === "ext") { const ev = events.find((x) => x.id === id); await store.updateMeta(id, { expiresAt: Math.max(ev.expiresAt, Date.now()) + 30 * 864e5 }); dashboard(); }
    if (a === "del" && confirm("حذف المناسبة نهائيًا مع بياناتها؟ لا يمكن التراجع.")) { await store.deleteEvent(id); dashboard(); }
  };
}

const whatsapp = (title, id, pin) =>
  `أهلًا 🌸\nهذا رابط صفحة «${title}»:\n${linkFor(id)}\n\nرمز التعديل: ${pin}\n(الرابط للعرض، والرمز يفتح لكِ التعديل — لا تشاركيه إلا مع من تثقين.)`;

async function copy(t) {
  try { await navigator.clipboard.writeText(t); toast("تم النسخ"); } catch { toast("انسخي النص يدويًا"); }
}
