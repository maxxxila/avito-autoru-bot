// Короткий диалог: бот спрашивает только то, чего не было в первом сообщении.
import { parseQuery, QueryError, emptyQuery, REGION_NAMES, rub, BRAND_NAMES, POPULAR } from "./query.js";

// Вопрос и подсказка. Подсказка серым курсивом под вопросом, без скобок.
export const ASK = {
  model: ["Какая машина?", "hyundai solaris, киа рио"],
  year: ["Год выпуска?", "2017-2020, от 2018"],
  price: ["Бюджет?", "до 900к, от 700 тыс до 1.2 млн"],
  mileage: ["Пробег до?", "120 тыс"],
  region: ["Город?", "москва, спб, челябинск"],
  damaged: ["Битые показывать?", "да или нет"],
};
export const QUESTIONS = Object.fromEntries(Object.entries(ASK).map(([k, [q, hint]]) => [k, `<b>${q}</b>\n<i>например: ${hint}</i>`]));
export const ORDER = ["year", "price", "mileage", "region", "damaged"];
const SKIP = new Set(["-", "—", "любой", "любая", "любые", "не важно", "неважно", "нет", "пропустить", "пропуск", "все", "всё"]);

export function missingFields(q, given) {
  const have = {
    year: q.year_from != null || q.year_to != null,
    price: q.price_from != null || q.price_to != null,
    mileage: q.mileage_to != null,
    region: q.region !== "rossiya",
    damaged: !q.include_damaged,
  };
  return ORDER.filter((f) => !have[f] && !given.includes(f));
}

export function start(text) {
  try { return { q: parseQuery(text), err: null }; } catch (e) {
    if (e instanceof QueryError) return { q: null, err: e.message, brand: e.brand };
    throw e;
  }
}

function probe(line) { return parseQuery(`zz zz ${line}`); }

export function applyAnswer(q, field, text) {
  const t = text.trim().toLowerCase().replaceAll("ё", "е");
  if (field === "damaged") {
    if (["-", "—", "любые", "все", "всё", "не важно", "неважно", "пропустить"].includes(t)) { q.include_damaged = true; return null; }
    if (/(^|\s)(нет|без|не надо|не показ|убери|скрой|только целые|no)(\s|$|[\p{L}])|^н$/u.test(t)) { q.include_damaged = false; return null; }
    if (/(^|\s)(да|показ|покажи|можно|ок|ага|yes)|^д$/u.test(t)) { q.include_damaged = true; return null; }
    return "Не понял 🙃 Ответь <b>да</b> или <b>нет</b>";
  }
  if (SKIP.has(t)) return null;
  try {
    if (field === "year") {
      const p = probe(t);
      if (p.year_from == null && p.year_to == null) return "Не понял год 🙃\n<i>например: 2017-2020 или от 2018</i>";
      q.year_from = p.year_from; q.year_to = p.year_to;
    } else if (field === "price") {
      const p = probe(/до|от/.test(t) ? t : `до ${t}`);
      if (p.price_from == null && p.price_to == null) return "Не понял бюджет 🙃\n<i>например: до 900к</i>";
      if (p.price_to && p.price_to < 10000) p.price_to *= 1000;
      q.price_from = p.price_from; q.price_to = p.price_to;
    } else if (field === "mileage") {
      const p = probe(t.includes("пробег") ? t : `пробег ${t.startsWith("до") ? t : "до " + t}`);
      if (p.mileage_to == null) return "Не понял пробег 🙃\n<i>например: 120 тыс</i>";
      if (p.mileage_to < 1000) p.mileage_to *= 1000;
      q.mileage_to = p.mileage_to;
    } else if (field === "region") {
      const p = probe(t);
      if (p.region === "rossiya" && p.unknown.length) return "Не знаю такой город. Напиши иначе (екб, спб) или «-» для всей России";
      q.region = p.region;
    }
  } catch (e) {
    if (e instanceof QueryError) return `Не понял. ${QUESTIONS[field]}`;
    throw e;
  }
  return null;
}

export { emptyQuery };

// Что бот понял из ответа: показываем под вопросом, чтобы ответ было видно в переписке.
const km = (v) => `${v.toLocaleString("ru-RU").replace(/\u00a0/g, " ")} км`;
export function answerLabel(q, field) {
  if (field === "year") {
    if (q.year_from == null && q.year_to == null) return "любой";
    if (q.year_from && q.year_to) return q.year_from === q.year_to ? `${q.year_from}` : `${q.year_from}–${q.year_to}`;
    return q.year_from ? `от ${q.year_from}` : `до ${q.year_to}`;
  }
  if (field === "price") {
    if (q.price_from == null && q.price_to == null) return "любой";
    if (q.price_from && q.price_to) return `${rub(q.price_from)} – ${rub(q.price_to)}`;
    return q.price_from ? `от ${rub(q.price_from)}` : `до ${rub(q.price_to)}`;
  }
  if (field === "mileage") return q.mileage_to == null ? "любой" : `до ${km(q.mileage_to)}`;
  if (field === "region") return REGION_NAMES[q.region] || q.region;
  if (field === "damaged") return q.include_damaged ? "показывать" : "без битых";
  return "";
}

export function questionTitle(field) {
  return ASK[field][0];
}

// «Mercedes» без модели: спрашиваем модель, популярные — кнопками
export function brandName(b) { return BRAND_NAMES[b] || b.replace(/(^|[_-])([a-z])/g, (m, a, c) => (a ? " " : "") + c.toUpperCase()); }
export function modelQuestion(brand) {
  const pop = POPULAR[brand] || [];
  const hint = pop.length ? "выбери или напиши свою" : "например: " + (brand === "mercedes" ? "e класс" : "camry");
  return { text: `<b>Какая модель ${brandName(brand)}?</b>\n<i>${hint}</i>`,
    keyboard: pop.length ? { inline_keyboard: chunk(pop.map(([k, t]) => ({ text: t, callback_data: `model:${k}` })), 3) } : undefined };
}
function chunk(a, n) { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; }
