// Разбор того, что присылает расширение. Расширение отдаёт не всю страницу, а только
// нужные куски: карточки выдачи (html + видимый текст), блоки страницы объявления
// или JSON с объявлениями Авто.ру. Так разбор укладывается в лимит Cloudflare.
import { detect } from "./condition.js";
import { history, autoteka } from "./history.js";

export const AVITO = "https://www.avito.ru";
export const AUTORU = "https://auto.ru";

const decode = (s) => s.replace(/&nbsp;|&#160;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const text = (html) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " "))
  .replace(/\s+/g, " ").trim();
const digits = (s) => { const d = String(s ?? "").replace(/\D/g, ""); return d ? parseInt(d, 10) : null; };
// регулярки собираем один раз: в Cloudflare считается каждая миллисекунда процессора
const ATTR = {};
const attr = (tag, name) => {
  const re = (ATTR[name] ||= new RegExp(`${name}="([^"]*)"`));
  const m = re.exec(tag || ""); return m ? decode(m[1]) : null;
};
const TAG = {};
const tagWith = (html, marker) => {
  const re = (TAG[marker] ||= new RegExp(`<[a-z]+[^>]*${marker}[^>]*>`, "i"));
  const m = re.exec(html); return m ? m[0] : null;
};

export function yearFrom(s) { const m = /(?<!\d)((?:19[89]|20[0-4])\d)(?!\d)/.exec(s || ""); return m ? +m[1] : null; }
export function mileageFrom(s) {
  const m = /(?<!\d)(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d+)\s*км/.exec(s || "");
  return m ? digits(m[1]) : null;
}
const PRICE_RE = /(?<!\d)(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{4,})\s*₽/;

function addHistory(item, text) {
  const h = history(text, item.year, item.mileage);
  item.taxi = h.taxi; item.repair = h.repair;
  item.notes = [...(item.notes || []), ...h.notes];
  return item;
}

function finish(item, extraText = "") {
  item.year = item.year || yearFrom(item.title) || yearFrom(item.params) || yearFrom(extraText);
  item.mileage = item.mileage ?? mileageFrom(`${item.title} ${item.params}`) ?? mileageFrom(extraText);
  const text = `${item.title}. ${item.params}. ${item.description}`;
  const c = detect(text);
  item.damaged = c.damaged; item.painted = c.painted; item.notes = [...(item.notes || []), ...c.notes];
  return addHistory(item, text);
}

export function avitoCard(card) {
  const html = card.html || "";
  const seen = card.text || text(html);
  const tTag = tagWith(html, 'data-marker="item-title"');
  let href = attr(tTag, "href");
  let title = attr(tTag, "title") || "";
  if (!href) {
    const a = /<a[^>]*href="([^"]*_\d{6,}[^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(html);
    href = a ? a[1] : "";
    if (a && !title) title = text(a[2]);
  }
  if (!title && tTag) {
    const i = html.indexOf(tTag) + tTag.length;
    title = text(html.slice(i, html.indexOf("</a>", i) > -1 ? html.indexOf("</a>", i) : i + 300));
  }
  const pTag = tagWith(html, 'itemprop="price"');
  let price = digits(attr(pTag, "content"));
  if (!price) { const m = PRICE_RE.exec(seen); price = m ? digits(m[1]) : null; }
  const prm = /data-marker="item-specific-params"[^>]*>([\s\S]*?)<\/(?:p|div)>/.exec(html);
  const params = prm ? text(prm[1]) : "";
  const dTag = tagWith(html, 'itemprop="description"');
  const description = attr(dTag, "content") || seen.replace(title, " ");
  let city = (/data-marker="item-address"[^>]*>(?:\s*<[^>]+>)*\s*([^<]+)/.exec(html) || [])[1]?.trim() || null;
  // в title Авито дописывает «…, с пробегом, цена 239 000 руб. - Автомобили в Екатеринбурге»
  const where = /\s+-\s+Автомобили\s+в\s+(.+)$/i.exec(title);
  const cityIn = where ? where[1].trim() : null; // город в предложном падеже: «Екатеринбурге»
  title = title.replace(/\s+-\s+Автомобили\s+в\s+.+$/i, "").replace(/,?\s*с пробегом.*$/i, "").replace(/,?\s*цена\s[\d\s\u00a0]+руб\.?$/i, "").trim();
  const idm = /_(\d{6,})(?:[/?#"]|$)/.exec(href || "");
  const id = idm ? idm[1] : (attr(html.slice(0, 400), "data-item-id") || href);
  if (!title || !href) return null;
  return finish({ source: "avito", id: String(id), url: href.startsWith("http") ? href.split("?")[0] : AVITO + href.split("?")[0],
    title, price, city: city || (cityIn ? `в ${cityIn}` : null), city_in: cityIn, description, params, notes: [] }, seen);
}

export function avitoSearch(cards) {
  return cards.map(avitoCard).filter(Boolean);
}

const GEARBOX = { "механика": "MT", "автомат": "AT", "робот": "AMT", "вариатор": "CVT" };
export const ITEM_URL = /\/avtomobili\/[^/?#]*_(\d{6,})(?:[/?#]|$)/;

export function avitoItem(url, parts) {
  // parts: { title, price, params: ["Ключ: значение", ...], description, ld: [jsonText] }
  const m = ITEM_URL.exec(url);
  const params = {};
  for (const line of parts.params || []) {
    const i = line.indexOf(":");
    if (i > 0) params[line.slice(0, i).trim().toLowerCase()] ??= line.slice(i + 1).trim();
  }
  let description = parts.description || "";
  let price = digits(parts.price);
  for (const raw of parts.ld || []) {
    try {
      const stack = [JSON.parse(raw)];
      while (stack.length) {
        const d = stack.pop();
        if (Array.isArray(d)) stack.push(...d);
        else if (d && typeof d === "object") {
          if (!description && typeof d.description === "string") description = d.description;
          if (!price && d.price != null) price = digits(d.price);
          stack.push(...Object.values(d));
        }
      }
    } catch { /* не JSON */ }
  }
  const gear = Object.entries(GEARBOX).find(([w]) => (params["коробка передач"] || "").toLowerCase().includes(w));
  const line = Object.entries(params).map(([k, v]) => `${k}: ${v}`).join("; ");
  const title = parts.title || "";
  const item = { source: "avito", id: m ? m[1] : url, url: url.split("#")[0].split("?")[0], title, price, city: null,
    description, params: `${params["модификация"] || ""} ${gear ? gear[1] : ""}; ${line}`.trim(), notes: [], checked: true };
  item.year = digits(params["год выпуска"]) || yearFrom(title);
  item.mileage = digits(params["пробег"]) ?? mileageFrom(title);
  item.owners = digits(params["владельцев по птс"]);
  const c = detect(description);
  let damaged = c.damaged;
  const state = (params["состояние"] || "").toLowerCase();
  const notes = [...c.notes];
  if (state.includes("не бит")) damaged = damaged ? damaged : false;
  else if (state.includes("бит")) { damaged = true; notes.push("битая по данным Авито"); }
  if ((params["птс"] || "").toLowerCase().includes("дубликат")) notes.push("ПТС дубликат");
  if (item.owners) notes.push(`владельцев по ПТС: ${item.owners}`);
  item.damaged = damaged; item.painted = c.painted; item.notes = notes;
  addHistory(item, `${description}. ${line}`);
  // бесплатная сводка Автотеки, если продавец её добавил
  const at = autoteka(parts.autoteka || "");
  if (at) {
    const bits = [];
    if (at.accidents === 0) bits.push("ДТП не найдено");
    else if (at.accidents) { bits.push(`ДТП: ${at.accidents}`); item.damaged = true; }
    if (at.owners) { bits.push(`владельцев: ${at.owners}`); item.owners ||= at.owners; }
    if (at.taxi === true) { bits.push("работала в такси"); item.taxi = true; }
    else if (at.taxi === false) { bits.push("не в такси"); if (item.taxi !== true) item.taxi = false; }
    if (at.restrictions === true) bits.push("есть ограничения");
    else if (at.restrictions === false) bits.push("без ограничений");
    item.autoteka = bits.join(", ");
  }
  return item;
}

export function autoruJson(blobs) {
  const out = []; const seen = new Set();
  for (const raw of blobs) {
    let data;
    try {
      const s = raw.trim();
      const m = /=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(s);
      data = JSON.parse(s.startsWith("{") ? s : m ? m[1] : "null");
    } catch { continue; }
    const stack = [data];
    while (stack.length) {
      const d = stack.pop();
      if (Array.isArray(d)) { stack.push(...d); continue; }
      if (!d || typeof d !== "object") continue;
      stack.push(...Object.values(d));
      if (!("id" in d && "hash" in d && "price_info" in d) || seen.has(d.id)) continue;
      seen.add(d.id);
      const vi = d.vehicle_info || {};
      const mark = vi.mark_info?.code || "", model = vi.model_info?.code || "";
      const price = d.price_info?.RUR ?? d.price_info?.price;
      const description = String(d.description || "");
      const c = detect(description);
      let damaged = c.damaged; const notes = [...c.notes];
      if (d.state?.state_not_beaten === false) { damaged = true; notes.push("битая по данным Авто.ру"); }
      else if (d.state?.state_not_beaten === true && damaged === null) damaged = false;
      out.push({ source: "autoru", id: String(d.id),
        url: `${AUTORU}/cars/used/sale/${mark.toLowerCase()}/${model.toLowerCase()}/${d.id}-${d.hash}/`,
        title: [vi.mark_info?.name || mark, vi.model_info?.name || model, vi.tech_param?.human_name].filter(Boolean).join(" "),
        price: typeof price === "number" ? Math.round(price) : digits(price), year: d.documents?.year ?? null,
        mileage: d.state?.mileage ?? null, city: d.seller?.location?.region_info?.name || null, description,
        params: vi.tech_param?.human_name || "", damaged, painted: c.painted, notes });
    }
  }
  return out;
}
