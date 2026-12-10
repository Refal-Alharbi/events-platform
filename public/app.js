import { store, demoMode } from "./store.js";
import { $, esc, uid, toast, compressImage, fmtDate } from "./util.js";
import { applyTheme, themeHtml, bindTheme, detailsHtml, readDetails, readTheme, infoHtml } from "./fields.js";

const app = $("#app");
const dlg = $("#dlg");
const id = new URLSearchParams(location.search).get("id");
let ev = null, editor = false, filter = "all", timer = null, saveT = null;

/* ───────── شاشات الحالة ───────── */
const banner = demoMode ? `<div class="banner">وضع التجربة — البيانات محفوظة في هذا المتصفح فقط. اضبطي firebase-config.js للتشغيل الحقيقي.</div>` : "";
function screen(title, text, extra = "") {
  app.innerHTML = `${banner}<main class="center"><div><h1>${title}</h1><p class="muted">${text}</p>${extra}</div></main>`;
}

async function boot() {
  if (!id) {
    const demo = demoMode ? `<a class="demo" href="?id=ev_demo">افتحي المناسبة التجريبية (رمز التعديل 123456)</a>` : "";
    return screen("مناسبتي", "كل ترتيبات مناسبتك في مكان واحد. افتحي الرابط الخاص الذي وصلك من المنظّمة.", demo);
  }
  try {
    ev = await store.getEvent(id);
  } catch (e) {
    if (e.code === "expired" || e.code === "not-found") return screen("الرابط غير متاح", "هذا الرابط غير صحيح أو انتهت مدة الاشتراك. تواصلي مع المنظّمة للتجديد.");
    return screen("تعذر التحميل", "تحققي من الاتصال وأعيدي المحاولة.");
  }
  try { editor = await store.isEditor(id); } catch { editor = false; }
  store.subscribe(id, (d) => { ev = d; if (!dlg.open) render(); });
  render();
  timer = setInterval(updateCount, 1000);
}

/* ───────── العرض ───────── */
function setupScreen() {
  applyTheme(ev.theme);
  const dt = ev.eventDate || "";
  const steps = ["الأساسيات", "التفاصيل المهمة", "الألوان والمظهر"];
  app.innerHTML = `${banner}<main class="center"><form id="s0" class="panel setup" novalidate>
    <h1 style="font-size:34px;margin:0">أهلًا بكِ 🌸</h1>
    <p class="muted" style="margin-top:4px">نجهّز صفحة مناسبتك في ٣ خطوات، وتقدرين تعدّلين كل شيء لاحقًا.</p>
    <ol class="steps">${steps.map((s, i) => `<li data-dot="${i}">${i + 1}. ${s}</li>`).join("")}</ol>
    <fieldset data-step="0">
      ${editor ? "" : `<label class="f">رمز التعديل (وصلكِ مع الرابط)<input type="password" name="pin" inputmode="numeric" autocomplete="off" required></label>`}
      <label class="f">اسم المناسبة<input type="text" name="title" value="${esc(ev.title)}" required></label>
      <div class="row2">
        <label class="f">تاريخ ووقت المناسبة<input type="datetime-local" name="date" value="${esc(dt)}" required></label>
        <label class="f">المدينة / اسم المكان<input type="text" name="venue" value="${esc(ev.venue || "")}" placeholder="الرياض — قاعة …"></label>
      </div></fieldset>
    <fieldset data-step="1" hidden>${detailsHtml(ev)}</fieldset>
    <fieldset data-step="2" hidden>${themeHtml(ev)}</fieldset>
    <p id="err" role="alert" style="color:var(--danger);margin:8px 0 0"></p>
    <div class="actions"><button type="button" class="btn ghost" id="back" hidden>رجوع</button><button type="button" class="btn" id="next">التالي ←</button><button class="btn" id="go" hidden>ابدئي التجهيز ✓</button></div></form></main>`;

  const form = $("#s0"); let step = 0;
  bindTheme(form);
  const show = () => {
    form.querySelectorAll("fieldset").forEach((fs) => (fs.hidden = +fs.dataset.step !== step));
    form.querySelectorAll("[data-dot]").forEach((d) => d.classList.toggle("on", +d.dataset.dot === step));
    $("#back").hidden = step === 0; $("#next").hidden = step === 2; $("#go").hidden = step !== 2;
  };
  show();
  $("#next").onclick = () => {
    const bad = [...form.querySelector(`[data-step="${step}"]`).querySelectorAll("[required]")].find((i) => !i.value.trim());
    if (bad) { bad.focus(); return ($("#err").textContent = "أكملي الحقول المطلوبة"); }
    $("#err").textContent = ""; step++; show();
  };
  $("#back").onclick = () => { step--; show(); };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (step !== 2) return $("#next").click();
    const f = new FormData(form);
    if (!editor) {
      const ok = await store.unlock(id, String(f.get("pin")).trim()).catch(() => false);
      if (!ok) { step = 0; show(); return ($("#err").textContent = "رمز التعديل غير صحيح"); }
      editor = true;
    }
    Object.assign(ev, { title: f.get("title").trim(), eventDate: f.get("date"), venue: f.get("venue").trim(), ...readDetails(f), theme: readTheme(f), setupDone: true });
    try { await store.saveEvent(id, pickSaved()); } catch { return ($("#err").textContent = "تعذر الحفظ، حاولي مرة أخرى"); }
    render();
  });
}
const pickSaved = () => ({
  title: ev.title, subtitle: ev.subtitle || "", eventDate: ev.eventDate, venue: ev.venue || "", guests: ev.guests || 0, budgetTotal: ev.budgetTotal || 0,
  address: ev.address || "", mapUrl: ev.mapUrl || "", contactName: ev.contactName || "", contactPhone: ev.contactPhone || "", dressCode: ev.dressCode || "",
  notes: ev.notes || "", schedule: ev.schedule || [], theme: ev.theme || { accent: "#9a6b85", font: "serif" },
  setupDone: !!ev.setupDone, cards: ev.cards, checklist: ev.checklist,
});

function gridHtml(shown, all) {
  if (!shown.length) return `<p class="muted">لا توجد بنود هنا.</p>`;
  if (!all.some((c) => c.group)) return `<div class="grid">${shown.map(cardHtml).join("")}</div>`;
  const groups = [];
  shown.forEach((c) => { const g = c.group || "بنود إضافية"; let o = groups.find((x) => x.g === g); if (!o) groups.push((o = { g, list: [] })); o.list.push(c); });
  return groups.map(({ g, list }) => {
    const ofGroup = all.filter((c) => (c.group || "بنود إضافية") === g);
    const d = ofGroup.filter((c) => c.status === "done").length;
    return `<section class="group"><h2 class="gh">${esc(g)} <span class="muted">${d}/${ofGroup.length}</span></h2><div class="grid">${list.map(cardHtml).join("")}</div></section>`;
  }).join("");
}

function render() {
  if (!ev.setupDone) { if (!$("#s0")) setupScreen(); return; }
  applyTheme(ev.theme);
  const cards = ev.cards || [];
  const done = cards.filter((c) => c.status === "done").length;
  const pct = cards.length ? Math.round((done / cards.length) * 100) : 0;
  const shown = cards.filter((c) => filter === "all" || c.status === filter);
  const total = cards.reduce((s, c) => s + (Number(c.budget) || 0), 0);
  const paid = cards.reduce((s, c) => s + (Number(c.paid) || 0), 0);

  app.innerHTML = `${banner}
  <header class="hero"><div class="wrap">
    <div class="topbar">
      <span></span>
      ${editor
        ? `<button class="pill on" data-act="settings">⚙ إعدادات المناسبة</button>`
        : `<button class="pill" data-act="unlock">🔒 تعديل</button>`}
    </div>
    <h1>${esc(ev.title)}</h1>
    <div class="date">${ev.eventDate ? esc(fmtDate(ev.eventDate)) : ""}${ev.venue ? " · " + esc(ev.venue) : ""}${ev.guests ? " · " + Number(ev.guests).toLocaleString("ar-SA") + " مدعو" : ""}</div>
    <div class="count" id="count" aria-live="off"></div>
  </div></header>
  <main class="wrap">
    ${infoHtml(ev, fmtDate)}
    <div class="progress"><h2>التقدّم</h2><div class="bar"><i style="width:${pct}%"></i></div><span class="muted">${done} من ${cards.length}</span></div>
    <div class="tabs" role="group" aria-label="تصفية">
      ${[["all", "الكل"], ["done", "تم"], ["todo", "باقي"]].map(([k, l]) => `<button class="tab" data-act="filter" data-k="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}
    </div>
    ${gridHtml(shown, cards)}
    ${editor ? `<div class="addrow"><button class="btn" data-act="addcard">+ إضافة بند</button></div>` : ""}

    <section class="sec"><h2>قائمة المهام</h2>
      <ul class="check">${(ev.checklist || []).map((k) => `
        <li class="${k.done ? "d" : ""}"><input type="checkbox" ${k.done ? "checked" : ""} ${editor ? "" : "disabled"} data-act="chk" data-id="${k.id}" aria-label="${esc(k.t)}"><span>${esc(k.t)}</span>
        ${editor ? `<button class="x" data-act="delchk" data-id="${k.id}" aria-label="حذف">×</button>` : ""}</li>`).join("")}</ul>
      ${editor ? `<form class="addrow" data-act="addchk"><input type="text" name="t" placeholder="مهمة جديدة…" required><button class="btn">إضافة</button></form>` : ""}
    </section>

    ${total || ev.budgetTotal ? `<div class="budget"><span>الميزانية: <b>${(ev.budgetTotal || 0).toLocaleString("ar-SA")}</b> ر.س</span><span>التكاليف المسجّلة: <b>${total.toLocaleString("ar-SA")}</b> ر.س</span>${ev.budgetTotal ? `<span class="${ev.budgetTotal - total < 0 ? "st-end" : "st-ok"}">المتبقي: <b>${(ev.budgetTotal - total).toLocaleString("ar-SA")}</b> ر.س</span>` : ""}<span>المدفوع فعليًا: <b>${paid.toLocaleString("ar-SA")}</b> ر.س</span></div>` : ""}
  </main>
  <footer>${editor ? "أنتِ في وضع التعديل" : "عرض فقط"}</footer>`;
  updateCount();
}

function cardHtml(c) {
  const subs = c.subs?.length ? `<ul class="subs">${c.subs.map((s) => `<li><label><input type="checkbox" ${s.done ? "checked" : ""} ${editor ? "" : "disabled"} data-act="sub" data-c="${c.id}" data-s="${s.id}">${esc(s.t)}</label></li>`).join("")}</ul>` : "";
  const isDone = c.status === "done";
  return `<article class="card ${c.status}">
    <div class="photo ${c.img ? "" : "empty"}">${c.img ? `<img src="${esc(c.img)}" alt="${esc(c.title)}" loading="lazy">` : `<span>لا توجد صورة بعد</span>`}</div>
    <div class="body">
      <div class="head"><h3>${esc(c.title)}</h3>
        ${editor ? `<button class="tick ${isDone ? "" : "off"}" data-act="toggle" data-c="${c.id}" aria-label="تبديل الحالة" aria-pressed="${isDone}">✓</button>` : (isDone ? `<span class="tick" aria-hidden="true">✓</span>` : "")}</div>
      <span class="badge ${c.status}">${isDone ? "تم" : "باقي"}</span>
      ${c.when ? `<div class="meta">⏰ ${esc(c.when)}</div>` : ""}
      ${c.date ? `<div class="meta">📅 ${esc(c.date)}</div>` : ""}
      ${c.budget ? `<div class="meta">💰 ${Number(c.budget).toLocaleString("ar-SA")} ر.س${c.paid ? ` · مدفوع ${Number(c.paid).toLocaleString("ar-SA")}` : ""}</div>` : ""}
      ${c.supplier || c.phone ? `<div class="meta">🏪 ${esc(c.supplier || "")} ${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}" dir="ltr">${esc(c.phone)}</a>` : ""}</div>` : ""}
      ${subs}
      ${c.tip ? `<div class="tip">💡 ${esc(c.tip)}</div>` : ""}
      ${c.note ? `<div class="meta">${esc(c.note)}</div>` : ""}
      ${editor ? `<div class="cardbtns"><button class="sbtn" data-act="edit" data-c="${c.id}">تعديل</button>${c.core ? "" : `<button class="sbtn" data-act="delcard" data-c="${c.id}">حذف</button>`}</div>` : ""}
    </div></article>`;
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
  else if (a === "unlock") unlockDialog();
  else if (a === "settings") settingsDialog();
  else if (a === "toggle") { const c = card(b.dataset.c); c.status = c.status === "done" ? "todo" : "done"; persist(); render(); }
  else if (a === "edit") cardDialog(card(b.dataset.c));
  else if (a === "addcard") cardDialog({ id: "c_" + uid(), title: "", status: "todo", note: "", subs: [], group: "بنود إضافية", isNew: true });
  else if (a === "delcard") { if (confirm("حذف هذا البند؟")) { ev.cards = ev.cards.filter((c) => c.id !== b.dataset.c); persist(); render(); } }
  else if (a === "delchk") { ev.checklist = ev.checklist.filter((k) => k.id !== b.dataset.id); persist(); render(); }
});
app.addEventListener("change", (e) => {
  const b = e.target.closest("[data-act]"); if (!b || !editor) return;
  if (b.dataset.act === "chk") { const k = ev.checklist.find((k) => k.id === b.dataset.id); k.done = b.checked; persist(); render(); }
  if (b.dataset.act === "sub") {
    const c = card(b.dataset.c); c.subs.find((s) => s.id === b.dataset.s).done = b.checked;
    if (c.subs.every((s) => s.done)) c.status = "done"; else if (!b.checked) c.status = "todo";
    persist(); render();
  }
});
app.addEventListener("submit", (e) => {
  if (e.target.dataset.act !== "addchk") return;
  e.preventDefault();
  const t = new FormData(e.target).get("t").trim(); if (!t) return;
  (ev.checklist ||= []).push({ id: "k_" + uid(), t, done: false }); persist(); render();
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
  const subRow = (s) => `<div class="subedit"><input type="text" value="${esc(s.t)}" data-sid="${s.id}" data-done="${s.done ? 1 : 0}" placeholder="خطوة"><button type="button" class="x" data-rm aria-label="حذف الخطوة">×</button></div>`;
  openDlg(`<form method="dialog" id="cf"><h3>${c.isNew ? "بند جديد" : "تعديل البند"}</h3>
    <label class="f">العنوان<input type="text" name="title" value="${esc(c.title)}" required></label>
    <label class="f">الحالة<select name="status"><option value="todo" ${c.status === "todo" ? "selected" : ""}>باقي</option><option value="done" ${c.status === "done" ? "selected" : ""}>تم</option></select></label>
    <div class="row2">
      <label class="f">الموعد<input type="text" name="date" value="${esc(c.date || "")}" placeholder="مثال: الخميس القادم"></label>
      <label class="f">القسم<input type="text" name="group" list="gl" value="${esc(c.group || "")}"><datalist id="gl">${[...new Set(ev.cards.map((x) => x.group).filter(Boolean))].map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>
      <label class="f">التكلفة (ر.س)<input type="number" name="budget" min="0" inputmode="numeric" value="${esc(c.budget || "")}"></label>
      <label class="f">المدفوع (ر.س)<input type="number" name="paid" min="0" inputmode="numeric" value="${esc(c.paid || "")}"></label>
      <label class="f">المورد / المحل<input type="text" name="supplier" value="${esc(c.supplier || "")}"></label>
      <label class="f">رقم المورد<input type="tel" name="phone" value="${esc(c.phone || "")}" dir="ltr" inputmode="tel"></label>
    </div>
    <label class="f">ملاحظات<textarea name="note">${esc(c.note || "")}</textarea></label>
    <div class="f">الخطوات<div id="subs">${(c.subs || []).map(subRow).join("")}</div><button type="button" class="sbtn" id="addsub" style="margin-top:6px;width:max-content">+ خطوة</button></div>
    <label class="f">صورة<input type="file" accept="image/*" id="file"></label>
    <div id="pv">${img ? `<img class="prev" src="${esc(img)}" alt="">` : ""}</div>
    <div class="actions"><button type="button" class="btn ghost" data-close>إلغاء</button><button class="btn" id="savebtn">حفظ</button></div></form>`);

  $("#addsub").onclick = () => $("#subs").insertAdjacentHTML("beforeend", subRow({ id: "s_" + uid(), t: "", done: false }));
  $("#subs").onclick = (e) => e.target.closest("[data-rm]")?.parentElement.remove();
  $("#file").onchange = async (e) => {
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
    c.group = f.get("group").trim() || "بنود إضافية"; c.budget = Number(f.get("budget")) || 0; c.paid = Number(f.get("paid")) || 0; c.supplier = f.get("supplier").trim(); c.phone = f.get("phone").trim(); c.note = f.get("note").trim(); c.img = img;
    c.subs = [...$("#subs").querySelectorAll("input")].filter((i) => i.value.trim()).map((i) => ({ id: i.dataset.sid, t: i.value.trim(), done: i.dataset.done === "1" }));
    if (c.subs.length && c.subs.every((s) => s.done)) c.status = "done";
    if (c.isNew) { delete c.isNew; ev.cards.push(c); }
    persist();
  });
}

boot();
