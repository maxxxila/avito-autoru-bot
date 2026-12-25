// Тексты сообщений бота: коротко, одна машина = три строки.
import { describe, rub, short, REGION_NAMES } from "./query.js";

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const SUSPICIOUS = 0.4; // на 40% дешевле похожих и больше

function flags(i) {
  const f = [];
  if (i.discount != null && i.discount >= SUSPICIOUS) f.push("⚠️ подозрительно дёшево");
  if (i.damaged) f.push("битая"); else if (i.damaged === false) f.push("не битая");
  if (i.painted) f.push("крашеная"); else if (i.painted === false) f.push("без окрасов");
  if (i.taxi === true) f.push("🚕 похоже на такси"); else if (i.taxi === "maybe") f.push("🚕 возможно такси");
  if (i.repair) f.push("🔧 следы кузовного ремонта");
  if (i.autoteka) f.push(`Автотека: ${i.autoteka}`);
  f.push(...(i.notes || []));
  return f.join(" · ");
}

export function dealText(i) {
  if (i.discount == null) return "мало похожих для сравнения";
  const pct = Math.round(Math.abs(i.discount) * 100);
  if (pct === 0) return `по рынку (~${short(i.market_price)})`;
  return `${i.discount > 0 ? "−" : "+"}${pct}% к рынку (~${short(i.market_price)})`;
}

// город показываем, только если он не тот, что в поиске
const stem = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/[аеиоуыьяйю]$/, "");
function place(i, q) {
  const raw = i.city_in || (i.city || "").replace(/^в /, "");
  if (!raw) return "";
  const here = q && REGION_NAMES[q.region];
  if (here && q.region !== "rossiya" && raw.toLowerCase().replaceAll("ё", "е").startsWith(stem(here))) return "";
  return i.city_in || /^в /.test(i.city || "") ? ` · в ${raw}` : ` · ${raw}`;
}

export function formatItem(n, i, q = null) {
  const where = place(i, q);
  const lines = [
    `${n ? `${n}. ` : ""}<b>${rub(i.price)}</b> · ${esc(dealText(i))}`,
    `<a href="${esc(i.url)}">${esc(i.title)}</a>${esc(where)}`,
  ];
  const f = flags(i);
  if (f) lines.push(esc(f));
  return lines.join("\n");
}

const WHY = { price: "не в бюджете", mileage: "пробег больше", year: "не те годы", damaged: "битые", city: "другой город", model: "другая модель",
  noyear: "не прочитал год", noprice: "не прочитал цену", nokm: "не прочитал пробег" };

export function formatResult(q, listings, total, top = 10, rejected = {}, pages = 1) {
  const head = `<b>${esc(describe(q))}</b>\nСтраниц ${pages}, объявлений ${total}, подходят ${listings.length}`;
  if (!listings.length) {
    const why = Object.entries(rejected).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${WHY[k] || k}: ${n}`).join(" · ");
    return [`${head}\n\nПод фильтры ничего не попало.${why ? `\n<i>${esc(why)}</i>` : ""}\nПопробуй шире: /new`];
  }
  const body = listings.slice(0, top).map((i, k) => formatItem(k + 1, i, q)).join("\n\n");
  let tail = "";
  if (listings.slice(0, top).some((i) => i.damaged == null && !i.checked)) {
    tail = "\n\n<i>Про ДТП в выдаче не всегда пишут. Открой объявление и нажми «Проверить в боте».</i>";
  }
  const msg = `${head}\n\n${body}${tail}`;
  if (msg.length <= 4000) return [msg];
  return [head, body, tail.trim()].filter(Boolean); // на всякий случай, если не влезло в одно сообщение
}

export { describe };
