import { esc } from "./util.js";

export const PALETTES = [
  { c: "#9a6b85", n: "موف" },
  { c: "#c0607a", n: "وردي" },
  { c: "#a8812f", n: "ذهبي" },
  { c: "#5f7f5a", n: "أخضر" },
  { c: "#3f7f86", n: "تركوازي" },
  { c: "#4f6f9a", n: "أزرق" },
  { c: "#6d3f7a", n: "بنفسجي" },
  { c: "#2f3e5c", n: "كحلي" },
];
const DEFAULT = { accent: "#9a6b85", font: "serif" };

// يطبّق اللون والخط على الصفحة
export function applyTheme(t) {
  const th = { ...DEFAULT, ...(t || {}) };
  const r = document.documentElement;
  r.style.setProperty("--accent", /^#[0-9a-f]{6}$/i.test(th.accent) ? th.accent : DEFAULT.accent);
  r.dataset.font = th.font === "sans" ? "sans" : "serif";
}

export const themeHtml = (ev) => {
  const th = { ...DEFAULT, ...(ev.theme || {}) };
  return `<div class="f">لون المناسبة
    <div class="swatches" id="sw">${PALETTES.map((p) => `<button type="button" class="sw ${p.c === th.accent ? "on" : ""}" style="--c:${p.c}" data-c="${p.c}" aria-label="${p.n}" title="${p.n}"></button>`).join("")}
      <label class="sw custom" title="لون مخصص">🎨<input type="color" id="cc" value="${esc(th.accent)}"></label></div>
    <input type="hidden" name="accent" value="${esc(th.accent)}"></div>
  <div class="f">الخط
    <div class="seg"><label><input type="radio" name="font" value="serif" ${th.font !== "sans" ? "checked" : ""}> كلاسيكي</label>
    <label><input type="radio" name="font" value="sans" ${th.font === "sans" ? "checked" : ""}> عصري</label></div></div>`;
};

// يربط اختيار اللون بمعاينة مباشرة
export function bindTheme(root) {
  const hid = root.querySelector('[name=accent]');
  const set = (c) => {
    hid.value = c; applyTheme({ accent: c, font: root.querySelector('[name=font]:checked')?.value });
    root.querySelectorAll(".sw[data-c]").forEach((b) => b.classList.toggle("on", b.dataset.c === c));
  };
  root.querySelector("#sw").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) set(b.dataset.c); });
  root.querySelector("#cc").addEventListener("input", (e) => set(e.target.value));
  root.querySelectorAll("[name=font]").forEach((r) => r.addEventListener("change", () => set(hid.value)));
}

export const detailsHtml = (ev) => `
  <div class="row2">
    <label class="f">عدد المدعوين تقريبًا<input type="number" name="guests" min="0" inputmode="numeric" value="${ev.guests || ""}"></label>
    <label class="f">الميزانية الكلية (ر.س)<input type="number" name="budgetTotal" min="0" inputmode="numeric" value="${ev.budgetTotal || ""}"></label>
  </div>
  <label class="f">العنوان التفصيلي<input type="text" name="address" value="${esc(ev.address || "")}" placeholder="الحي، الشارع، علامة مميزة"></label>
  <label class="f">رابط الموقع على الخريطة<input type="url" name="mapUrl" value="${esc(ev.mapUrl || "")}" placeholder="https://maps.google.com/…" dir="ltr"></label>
  <div class="row2">
    <label class="f">اسم المسؤول عن التواصل<input type="text" name="contactName" value="${esc(ev.contactName || "")}"></label>
    <label class="f">رقم التواصل<input type="tel" name="contactPhone" value="${esc(ev.contactPhone || "")}" dir="ltr" inputmode="tel"></label>
  </div>
  <label class="f">الزي المطلوب<input type="text" name="dressCode" value="${esc(ev.dressCode || "")}" placeholder="مثال: ألوان فاتحة"></label>
  <label class="f">برنامج اليوم (سطر لكل فقرة: الوقت | الفقرة)
    <textarea name="schedule" rows="4" placeholder="7:00 م | وصول المدعوين&#10;8:30 م | دخول العروس">${esc((ev.schedule || []).map((s) => `${s.time} | ${s.t}`).join("\n"))}</textarea></label>
  <label class="f">ملاحظات مهمة للضيوف<textarea name="notes" rows="3">${esc(ev.notes || "")}</textarea></label>`;

export function readDetails(f) {
  const g = (k) => String(f.get(k) ?? "").trim();
  return {
    guests: Number(f.get("guests")) || 0,
    budgetTotal: Number(f.get("budgetTotal")) || 0,
    address: g("address"), mapUrl: /^https?:\/\//i.test(g("mapUrl")) ? g("mapUrl") : "",
    contactName: g("contactName"), contactPhone: g("contactPhone"), dressCode: g("dressCode"), notes: g("notes"),
    schedule: g("schedule").split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
      const [time, ...rest] = l.split("|"); return rest.length ? { id: "p" + i, time: time.trim(), t: rest.join("|").trim() } : { id: "p" + i, time: "", t: l };
    }),
  };
}
export const readTheme = (f) => ({ accent: f.get("accent"), font: f.get("font") === "sans" ? "sans" : "serif" });

// بطاقة معلومات المناسبة في الصفحة الرئيسية
export function infoHtml(ev, fmtDate) {
  const items = [];
  if (ev.eventDate) items.push(["📅", "الموعد", `${esc(fmtDate(ev.eventDate))}<br>${esc(new Date(ev.eventDate).toLocaleTimeString("ar-SA", { hour: "numeric", minute: "2-digit" }))}`]);
  if (ev.venue || ev.address) items.push(["📍", "المكان", `${esc(ev.venue || "")}${ev.address ? `<br><span class="muted">${esc(ev.address)}</span>` : ""}${ev.mapUrl ? `<br><a href="${esc(ev.mapUrl)}" target="_blank" rel="noopener">فتح الخريطة</a>` : ""}`]);
  if (ev.contactName || ev.contactPhone) items.push(["📞", "التواصل", `${esc(ev.contactName || "")}${ev.contactPhone ? `<br><a href="tel:${esc(ev.contactPhone.replace(/[^\d+]/g, ""))}" dir="ltr">${esc(ev.contactPhone)}</a>` : ""}`]);
  if (ev.dressCode) items.push(["👗", "الزي", esc(ev.dressCode)]);
  if (ev.guests) items.push(["👥", "المدعوون", `${Number(ev.guests).toLocaleString("ar-SA")} مدعو`]);
  const sched = ev.schedule?.length ? `<div class="sched"><h3>برنامج اليوم</h3><ol>${ev.schedule.map((s) => `<li><b>${esc(s.time)}</b><span>${esc(s.t)}</span></li>`).join("")}</ol></div>` : "";
  const notes = ev.notes ? `<p class="notes">📝 ${esc(ev.notes)}</p>` : "";
  if (!items.length && !sched && !notes) return "";
  return `<section class="sec info"><h2>معلومات المناسبة</h2>
    <div class="infogrid">${items.map(([i, l, v]) => `<div class="ic"><span class="ii" aria-hidden="true">${i}</span><div><div class="muted">${l}</div>${v}</div></div>`).join("")}</div>${sched}${notes}</section>`;
}
