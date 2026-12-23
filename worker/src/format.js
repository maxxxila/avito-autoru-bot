// Тексты сообщений бота.
import { describe, rub } from "./query.js";

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const km = (v) => `${v.toLocaleString("ru-RU").replace(/\u00a0/g, " ")} км`;

function flags(i) {
  const f = [];
  if (i.damaged) f.push("битая"); else if (i.damaged === false) f.push("не битая");
  if (i.painted) f.push("крашеная"); else if (i.painted === false) f.push("без окрасов");
  if (i.discount != null && i.discount >= 0.4) f.push("подозрительно дёшево: спроси про ДТП, документы и залог");
  f.push(...(i.notes || []));
  if (i.checked) f.push("проверено по объявлению");
  return f.join(", ");
}

export function dealText(i) {
  if (i.discount == null) return `мало похожих для сравнения (${i.comps || 0})`;
  const pct = Math.round(Math.abs(i.discount) * 100);
  return `на ${pct}% ${i.discount >= 0 ? "дешевле" : "дороже"} похожих (~${rub(i.market_price)}, похожих: ${i.comps})`;
}

export function formatItem(n, i) {
  const site = i.source === "avito" ? "Авито" : "Авто.ру";
  const parts = [String(i.year || "—")];
  if (i.mileage) parts.push(km(i.mileage));
  if (i.city) parts.push(i.city);
  const f = flags(i);
  return `<b>${n ? n + ". " : ""}${rub(i.price)}</b> · ${esc(dealText(i))}\n${esc(i.title)}\n${esc(parts.join(" · "))}\n`
    + (f ? `${esc(f)}\n` : "") + `<a href="${esc(i.url)}">${site}</a>`;
}

export function formatResult(q, listings, total, top = 10, extra = "") {
  let head = `<b>${esc(describe(q))}</b>\nОбъявлений: ${total}. Сверху самые выгодные относительно похожих (тот же год ±2, похожий пробег и коробка).`;
  if (listings.slice(0, top).some((i) => i.damaged == null && !i.checked)) {
    head += "\nСостояние в выдаче видно не всегда: открой объявление и нажми там «В бота», я уточню.";
  }
  if (extra) head += `\n${extra}`;
  const msgs = [head];
  if (!listings.length) { msgs.push("Ничего не нашлось. Попробуй шире: без года или с бо́льшей ценой."); return msgs; }
  const chunk = listings.slice(0, top).map((i, k) => formatItem(k + 1, i));
  for (let k = 0; k < chunk.length; k += 5) msgs.push(chunk.slice(k, k + 5).join("\n\n"));
  return msgs;
}

export { describe };
