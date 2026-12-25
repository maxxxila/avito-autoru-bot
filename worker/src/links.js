// Ссылки на выдачу и обратный разбор адреса страницы, которую прислало расширение.
import { REGION_NAMES, REGIONS, emptyQuery, AVITO_BRAND, AUTORU_BRAND, humanBrand, autoruModel, avitoNeedsText, humanModel } from "./query.js";
import { AVITO, AUTORU, ITEM_URL } from "./parse.js";

const qs = (o) => Object.entries(o).filter(([, v]) => v != null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");

export function filtersFragment(q) {
  return qs({ carscan: 1, yf: q.year_from, yt: q.year_to, km: q.mileage_to, pf: q.price_from, pt: q.price_to, dmg: q.include_damaged ? 1 : 0 });
}

export function searchLinks(q) {
  const [av, au] = REGIONS[q.region] || ["all", "rossiya"];
  const frag = filtersFragment(q);
  const text = avitoNeedsText(q) ? `${humanBrand(q.brand)} ${humanModel(q)}` : null;
  const avQs = qs({ q: text, pmin: q.price_from, pmax: q.price_to, s: 104 });
  const auQs = qs({ year_from: q.year_from, year_to: q.year_to, price_from: q.price_from, price_to: q.price_to,
    km_age_to: q.mileage_to, damage_group: q.include_damaged ? "ANY" : "NOT_BEATEN", customs_state_group: "DOESNT_MATTER", sort: "cr_date-desc" });
  return {
    avito: text ? `${AVITO}/${av}/avtomobili?${avQs}#${frag}`
      : `${AVITO}/${av}/avtomobili/${AVITO_BRAND[q.brand] || q.brand}/${q.model}?${avQs}#${frag}`,
    autoru: `${AUTORU}/${au}/cars/${AUTORU_BRAND[q.brand] || q.brand}/${autoruModel(q.model, q.brand)}/used/?${auQs}#${frag}`,
  };
}

const BY_AVITO = Object.fromEntries(Object.entries(REGIONS).map(([k, v]) => [v[0], k]));
const BY_AUTORU = Object.fromEntries(Object.entries(REGIONS).map(([k, v]) => [v[1], k]));

export function isItemPage(url) { return ITEM_URL.test(url); }

export function queryFromUrl(url) {
  if (isItemPage(url)) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const parts = u.pathname.split("/").filter((p) => p && !["s_probegom", "novyy", "used_cars"].includes(p));
  const host = u.hostname;
  const q = emptyQuery();
  let site;
  if (host.endsWith("avito.ru") && parts.length >= 4 && parts[1] === "avtomobili") {
    site = "avito"; q.region = BY_AVITO[parts[0]] || parts[0];
    const b = parts[2].toLowerCase();
    q.brand = Object.keys(AVITO_BRAND).find((k) => AVITO_BRAND[k] === b) || b;
    q.model = parts[3].split("-AS")[0].toLowerCase();
  } else if (host.endsWith("avito.ru") && parts.length >= 2 && parts[1] === "avtomobili") {
    // выдача по тексту (?q=…) или по марке без модели: марку и модель возьмём из последнего поиска в боте
    site = "avito"; q.region = BY_AVITO[parts[0]] || parts[0];
    if (parts[2]) { const b = parts[2].toLowerCase(); q.brand = Object.keys(AVITO_BRAND).find((k) => AVITO_BRAND[k] === b) || b; }
    q.brand ||= null; q.model = null;
  } else if (host.endsWith("auto.ru") && parts.length >= 4 && parts[1] === "cars" && !["used", "all", "new"].includes(parts[3])) {
    site = "autoru"; q.region = BY_AUTORU[parts[0]] || parts[0];
    q.brand = parts[2].toLowerCase();
    q.model = parts[3].toLowerCase().replace(/^(gl[a-z]?|cl[a-z]?)_klasse$/, "$1").replace(/^([a-z]+)_klasse$/, "$1-klass").replace(/^(\d)er$/, "$1_seriya");
  } else return null;
  const frag = new URLSearchParams(u.hash.slice(1));
  const had = frag.has("carscan");
  const num = (k) => (/^\d+$/.test(frag.get(k) || "") ? +frag.get(k) : null);
  q.year_from = num("yf"); q.year_to = num("yt"); q.mileage_to = num("km"); q.price_from = num("pf"); q.price_to = num("pt");
  if (frag.get("dmg") === "0") q.include_damaged = false;
  if (site === "autoru") {
    const s = u.searchParams;
    for (const [k, key] of [["year_from", "year_from"], ["year_to", "year_to"], ["mileage_to", "km_age_to"], ["price_from", "price_from"], ["price_to", "price_to"]]) {
      if (q[k] == null && /^\d+$/.test(s.get(key) || "")) q[k] = +s.get(key);
    }
  }
  return { site, q, had };
}

// «Екатеринбурге» — это Екатеринбург? Сравниваем по основе слова, без падежного окончания.
const stem = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/[аеиоуыьяйю]$/, "");
export function otherCity(item, q) {
  if (!item.city_in || !q.region || q.region === "rossiya") return false;
  const here = REGION_NAMES[q.region];
  if (!here || q.region.includes("oblast")) return false;
  const loc = item.city_in.toLowerCase().replaceAll("ё", "е");
  if (loc.startsWith(stem(here))) return false;
  // выкидываем только если это другой известный нам город; посёлки рядом оставляем
  return Object.values(REGION_NAMES).some((n) => n !== here && loc.startsWith(stem(n)) && stem(n).length >= 4);
}

// поиск по тексту может подмешать другие модели: проверяем название
const norm = (t) => t.toLowerCase().replaceAll("ё", "е").replace(/[^a-zа-я0-9]+/g, " ").trim();
export function otherModel(item, q) {
  if (!item.title || !q.model) return false;
  const t = ` ${norm(item.title)} `;
  const m = q.model;
  const variants = [norm(m)];
  let k;
  if ((k = /^([a-z]+)-klass$/.exec(m))) variants.push(`${k[1]} класс`, `${k[1]} klasse`, `${k[1]} class`);
  if ((k = /^(\d)_seriya$/.exec(m))) variants.push(`${k[1]} серия`, `${k[1]} series`, `${k[1]}er`);
  return !variants.some((v) => t.includes(` ${v} `) || t.includes(` ${v}`));
}

// почему объявление не подошло (null — подошло)
export function rejectReason(item, q) {
  if (otherCity(item, q)) return "city";
  if (otherModel(item, q)) return "model";
  // фильтр задан, а в объявлении это не прочиталось: не пропускаем, иначе в подборку лезет всё подряд
  if ((q.year_from || q.year_to) && !item.year) return "noyear";
  if (q.year_from && item.year < q.year_from) return "year";
  if (q.year_to && item.year > q.year_to) return "year";
  if ((q.price_to || q.price_from) && !item.price) return "noprice";
  if (q.price_to && item.price > q.price_to) return "price";
  if (q.price_from && item.price < q.price_from) return "price";
  if (q.mileage_to && item.mileage == null) return "nokm";
  if (q.mileage_to && item.mileage > q.mileage_to) return "mileage";
  if (!q.include_damaged && item.damaged) return "damaged";
  return null;
}

export function keep(item, q) {
  return rejectReason(item, q) === null;
}
