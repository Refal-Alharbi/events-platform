import { esc } from "./util.js";

const BRAND = "#5a1a2b";
export const BRAND_THEME = { accent: BRAND, font: "serif", v: 2 };
// الألوان التلقائية القديمة (قبل الهوية) تُعامل كأنها لم تُختر
const resolve = (t) => (!t || (!t.v && ["#9a6b85", "#c0607a"].includes(t.accent)) ? BRAND_THEME : { ...BRAND_THEME, ...t });
export const PALETTES = [
  { c: BRAND, n: "عنابي RefMade" },
  { c: "#9a6b85", n: "موف" },
  { c: "#c0607a", n: "وردي" },
  { c: "#b8397a", n: "فوشي" },
  { c: "#8a66b8", n: "ليلكي" },
  { c: "#3f7f86", n: "تركوازي" },
  { c: "#4f6f9a", n: "أزرق" },
  { c: "#6d3f7a", n: "بنفسجي" },
  { c: "#2f3e5c", n: "كحلي" },
];

// يطبّق اللون والخط على الصفحة
export function applyTheme(t) {
  const th = resolve(t);
  const r = document.documentElement;
  r.toggleAttribute("data-brand", th.accent === BRAND);
  r.style.setProperty("--accent", /^#[0-9a-f]{6}$/i.test(th.accent) ? th.accent : BRAND);
  r.dataset.font = th.font === "sans" ? "sans" : "serif";
}

export const themeHtml = (ev) => {
  const th = resolve(ev.theme);
  return `<div class="f">لون مساحتكِ
    <div class="swatches" id="sw">${PALETTES.map((p) => `<button type="button" class="sw ${p.c === th.accent ? "on" : ""}" style="--c:${p.c}" data-c="${p.c}" aria-label="${p.n}" title="${p.n}"></button>`).join("")}
      <label class="sw custom" title="لون مخصص">🎨<input type="color" id="cc" value="${esc(th.accent)}"></label></div>
    <input type="hidden" name="accent" value="${esc(th.accent)}"></div>`;
};

// يربط اختيار اللون بمعاينة مباشرة
export function bindTheme(root) {
  const hid = root.querySelector('[name=accent]');
  const set = (c) => {
    hid.value = c; applyTheme({ accent: c, font: "serif", v: 2 });
    root.querySelectorAll(".sw[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c === c));
  };
  root.querySelector("#sw").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) set(b.dataset.c); });
  root.querySelector("#cc").addEventListener("input", (e) => set(e.target.value));
  
}

export const detailsHtml = (ev) => `
  <div class="row2">
    <label class="f">عدد المدعوين تقريبًا<input type="number" name="guests" min="0" inputmode="numeric" value="${ev.guests || ""}"></label>
    <label class="f">الميزانية الكلية (ر.س)<input type="number" name="budgetTotal" min="0" inputmode="numeric" value="${ev.budgetTotal || ""}"></label>
  </div>
  <details class="more"><summary>معلومات للضيوف (اختياري)</summary>
  <label class="f">العنوان التفصيلي<input type="text" name="address" value="${esc(ev.address || "")}" placeholder="الحي، الشارع، علامة مميزة"></label>
  <label class="f">رابط الموقع على الخريطة<input type="url" name="mapUrl" value="${esc(ev.mapUrl || "")}" placeholder="https://maps.google.com/…" dir="ltr"></label>
  <div class="row2">
    <label class="f">اسم المسؤول عن التواصل<input type="text" name="contactName" value="${esc(ev.contactName || "")}"></label>
    <label class="f">رقم التواصل<input type="tel" name="contactPhone" value="${esc(ev.contactPhone || "")}" dir="ltr" inputmode="tel"></label>
  </div>
  ${ev.templateId === "melka" ? `<div class="row2"><label class="f">المأذون (الاسم)<input type="text" name="officiant" value="${esc(ev.officiant || "")}"></label><label class="f">رقم المأذون<input type="tel" name="officiantPhone" value="${esc(ev.officiantPhone || "")}" dir="ltr" inputmode="tel"></label></div>` : ""}
  <label class="f">الزي المطلوب<input type="text" name="dressCode" value="${esc(ev.dressCode || "")}" placeholder="مثال: ألوان فاتحة"></label>
  <label class="f">برنامج اليوم (اختياري — سطر لكل فقرة)
    <textarea name="schedule" rows="4" placeholder="مثال (اكتبي على هذا الشكل):&#10;7:00 م | وصول المدعوين&#10;8:30 م | دخول العروس">${esc((ev.schedule || []).map((s) => `${s.time} | ${s.t}`).join("\n"))}</textarea></label>
  <label class="f">ملاحظات مهمة للضيوف<textarea name="notes" rows="3">${esc(ev.notes || "")}</textarea></label></details>`;

export function readDetails(f) {
  const g = (k) => String(f.get(k) ?? "").trim();
  return {
    guests: Number(f.get("guests")) || 0,
    budgetTotal: Number(f.get("budgetTotal")) || 0,
    address: g("address"), mapUrl: /^https?:\/\//i.test(g("mapUrl")) ? g("mapUrl") : "",
    contactName: g("contactName"), contactPhone: g("contactPhone"), officiant: g("officiant"), officiantPhone: g("officiantPhone"), dressCode: g("dressCode"), notes: g("notes"),
    schedule: g("schedule").split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const [time, ...rest] = l.split("|"); return rest.length ? { id: "p" + i, time: time.trim(), t: rest.join("|").trim() } : { id: "p" + i, time: "", t: l };
    }),
  };
}
export const readTheme = (f) => ({ accent: f.get("accent"), font: "serif", v: 2 });

// صفحة معلومات المناسبة
export function infoHtml(ev, fmtDate) {
  const rows = [];
  if (ev.eventDate) rows.push(["📅", "الموعد", `${esc(fmtDate(ev.eventDate))} — ${esc(new Date(ev.eventDate).toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit" }))}`]);
  if (ev.venue || ev.address) rows.push(["📍", "المكان", `${esc([ev.venue, ev.address].filter(Boolean).join(" — "))}${ev.mapUrl ? ` <a class="btnlink" href="${esc(ev.mapUrl)}" target="_blank" rel="noopener">الخريطة</a>` : ""}`]);
  if (ev.contactName || ev.contactPhone) rows.push(["📞", "التواصل", `${esc(ev.contactName || "")} ${ev.contactPhone ? `<a class="btnlink" href="tel:${esc(ev.contactPhone.replace(/[^\d+]/g, ""))}" dir="ltr">${esc(ev.contactPhone)}</a>` : ""}`]);
  if (ev.officiant || ev.officiantPhone) rows.push(["📜", "المأذون", `${esc(ev.officiant || "")} ${ev.officiantPhone ? `<a class="btnlink" href="tel:${esc(ev.officiantPhone.replace(/[^d+]/g, ""))}" dir="ltr">${esc(ev.officiantPhone)}</a>` : ""}`]);
  if (ev.dressCode) rows.push(["👗", "الزي", esc(ev.dressCode)]);
  if (ev.guests) rows.push(["👥", "المدعوون", `${Number(ev.guests).toLocaleString("ar-SA-u-nu-latn")} مدعو`]);
  const sched = ev.schedule?.length ? `<h2 class="vh">برنامج اليوم</h2><ol class="tl">${ev.schedule.map((s) => `<li><b>${esc(s.time)}</b><span>${esc(s.t)}</span></li>`).join("")}</ol>` : "";
  const notes = ev.notes ? `<h2 class="vh">ملاحظات</h2><p class="notes">${esc(ev.notes)}</p>` : "";
  if (!rows.length && !sched && !notes) return "";
  return `<dl class="dl">${rows.map(([i, l, v]) => `<div><dt><span aria-hidden="true">${i}</span> ${l}</dt><dd>${v}</dd></div>`).join("")}</dl>${sched}${notes}`;
}
