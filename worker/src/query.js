// Разбор запроса: «хендай солярис 2017-2020 до 900к пробег до 120 тыс москва».
// В JS \w и \b не понимают кириллицу, поэтому границы слов задаём сами через L (буква/цифра).
const L = "[a-z0-9_а-яё]"; // текст уже в нижнем регистре; юникод-классы дорого компилируются
const NB = `(?<!${L})`; // перед словом нет буквы
const NA = `(?!${L})`; // после слова нет буквы

export const REGIONS = {
  rossiya: ["all", "rossiya"], moskva: ["moskva", "moskva"], moskovskaya_oblast: ["moskovskaya_oblast", "moskovskaya_oblast"],
  "sankt-peterburg": ["sankt-peterburg", "sankt-peterburg"], ekaterinburg: ["ekaterinburg", "ekaterinburg"],
  kazan: ["kazan", "kazan"], novosibirsk: ["novosibirsk", "novosibirsk"], krasnodar: ["krasnodar", "krasnodar"],
  nizhniy_novgorod: ["nizhniy_novgorod", "nizhniy_novgorod"], samara: ["samara", "samara"], "rostov-na-donu": ["rostov-na-donu", "rostov-na-donu"],
};

const CITIES = {
  chelyabinsk: "челябинск", omsk: "омск", ufa: "уфа", perm: "пермь", volgograd: "волгоград", voronezh: "воронеж",
  krasnoyarsk: "красноярск", saratov: "саратов", tyumen: "тюмень", tolyatti: "тольятти", izhevsk: "ижевск",
  barnaul: "барнаул", ulyanovsk: "ульяновск", irkutsk: "иркутск", habarovsk: "хабаровск", yaroslavl: "ярославль",
  vladivostok: "владивосток", mahachkala: "махачкала", tomsk: "томск", orenburg: "оренбург", kemerovo: "кемерово",
  novokuznetsk: "новокузнецк", ryazan: "рязань", astrahan: "астрахань", penza: "пенза", lipetsk: "липецк",
  kirov: "киров", cheboksary: "чебоксары", tula: "тула", kaliningrad: "калининград", kursk: "курск",
  stavropol: "ставрополь", sochi: "сочи", tver: "тверь", magnitogorsk: "магнитогорск", ivanovo: "иваново",
  bryansk: "брянск", belgorod: "белгород", surgut: "сургут", vladimir: "владимир", arhangelsk: "архангельск",
  chita: "чита", kaluga: "калуга", smolensk: "смоленск", volzhskiy: "волжский", kurgan: "курган",
  vologda: "вологда", orel: "орел", saransk: "саранск", yakutsk: "якутск", murmansk: "мурманск",
  tambov: "тамбов", sterlitamak: "стерлитамак", kostroma: "кострома", petrozavodsk: "петрозаводск",
  novorossiysk: "новороссийск", naberezhnye_chelny: "набережные челны", pskov: "псков", "ulan-ude": "улан-удэ",
  nizhniy_tagil: "нижний тагил", "yoshkar-ola": "йошкар-ола", syktyvkar: "сыктывкар", nalchik: "нальчик",
  vladikavkaz: "владикавказ", grozny: "грозный", novgorod: "великий новгород", simferopol: "симферополь",
  sevastopol: "севастополь", leningradskaya_oblast: "ленобласть",
};
for (const slug of Object.keys(CITIES)) REGIONS[slug] = [slug, slug];

export const REGION_ALIASES = {
  "россия": "rossiya", "рф": "rossiya", "везде": "rossiya", "вся россия": "rossiya",
  "москва": "moskva", "мск": "moskva", "подмосковье": "moskovskaya_oblast", "мо": "moskovskaya_oblast",
  "спб": "sankt-peterburg", "питер": "sankt-peterburg", "петербург": "sankt-peterburg", "санкт-петербург": "sankt-peterburg",
  "екатеринбург": "ekaterinburg", "екб": "ekaterinburg", "казань": "kazan", "новосибирск": "novosibirsk", "нск": "novosibirsk",
  "краснодар": "krasnodar", "нижний": "nizhniy_novgorod", "нн": "nizhniy_novgorod", "самара": "samara", "ростов": "rostov-na-donu",
  "челяба": "chelyabinsk", "чел": "chelyabinsk", "нижний новгород": "nizhniy_novgorod", "ростов-на-дону": "rostov-na-donu",
  "челны": "naberezhnye_chelny", "тагил": "nizhniy_tagil", "лен область": "leningradskaya_oblast", "ло": "leningradskaya_oblast",
};
for (const [slug, name] of Object.entries(CITIES)) REGION_ALIASES[name] = slug;

export const REGION_NAMES = { rossiya: "вся Россия", moskva: "Москва", moskovskaya_oblast: "Подмосковье", "sankt-peterburg": "Санкт-Петербург",
  ekaterinburg: "Екатеринбург", kazan: "Казань", novosibirsk: "Новосибирск", krasnodar: "Краснодар", nizhniy_novgorod: "Нижний Новгород",
  samara: "Самара", "rostov-na-donu": "Ростов-на-Дону" };
for (const [slug, name] of Object.entries(CITIES)) {
  if (!REGION_NAMES[slug]) REGION_NAMES[slug] = name.split(" ").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

export const BRAND_ALIASES = {
  "хендай": "hyundai", "хундай": "hyundai", "хендэ": "hyundai", "киа": "kia", "тойота": "toyota", "фольксваген": "volkswagen",
  "фольц": "volkswagen", vw: "volkswagen", "шкода": "skoda", "лада": "vaz", "ваз": "vaz", lada: "vaz", "рено": "renault",
  "ниссан": "nissan", "мазда": "mazda", "мицубиси": "mitsubishi", "митсубиси": "mitsubishi", "шевроле": "chevrolet",
  "форд": "ford", "бмв": "bmw", "мерседес": "mercedes", "мерс": "mercedes", "ауди": "audi", "хонда": "honda",
  "субару": "subaru", "лексус": "lexus", "опель": "opel", "пежо": "peugeot", "ситроен": "citroen", "джили": "geely",
  "чери": "chery", "хавал": "haval", "mercedes-benz": "mercedes", "мерседес-бенц": "mercedes", "мерин": "mercedes",
  "бэха": "bmw", "бэмка": "bmw", "тайота": "toyota", "вольво": "volvo", "инфинити": "infiniti", "порше": "porsche",
  "ленд ровер": "land_rover", "ровер": "land_rover", "чанган": "changan", "эксид": "exeed",
};
// бренды, которые знаем, даже если модели нет в списке
export const KNOWN_BRANDS = new Set(["hyundai", "kia", "toyota", "volkswagen", "skoda", "vaz", "renault", "nissan", "mazda",
  "mitsubishi", "chevrolet", "ford", "bmw", "mercedes", "audi", "honda", "subaru", "lexus", "opel", "peugeot", "citroen",
  "geely", "chery", "haval", "volvo", "infiniti", "porsche", "land_rover", "changan", "exeed"]);
export const BRAND_NAMES = { mercedes: "Mercedes-Benz", bmw: "BMW", vaz: "Lada", vw: "Volkswagen", land_rover: "Land Rover" };
// популярные модели для кнопок: внутреннее имя (как на Авито) и подпись
export const POPULAR = {
  mercedes: [["c-klass", "C-класс"], ["e-klass", "E-класс"], ["s-klass", "S-класс"], ["glc", "GLC"], ["gle", "GLE"]],
  bmw: [["3_seriya", "3 серия"], ["5_seriya", "5 серия"], ["x3", "X3"], ["x5", "X5"]],
  toyota: [["camry", "Camry"], ["corolla", "Corolla"], ["rav_4", "RAV4"], ["land_cruiser_prado", "Prado"]],
  hyundai: [["solaris", "Solaris"], ["creta", "Creta"], ["tucson", "Tucson"], ["elantra", "Elantra"]],
  kia: [["rio", "Rio"], ["ceed", "Ceed"], ["sportage", "Sportage"], ["k5", "K5"]],
  volkswagen: [["polo", "Polo"], ["tiguan", "Tiguan"], ["passat", "Passat"], ["jetta", "Jetta"]],
  skoda: [["octavia", "Octavia"], ["rapid", "Rapid"], ["kodiaq", "Kodiaq"]],
  vaz: [["granta", "Granta"], ["vesta", "Vesta"], ["largus", "Largus"]],
  renault: [["logan", "Logan"], ["duster", "Duster"], ["sandero", "Sandero"], ["kaptur", "Kaptur"]],
  nissan: [["qashqai", "Qashqai"], ["x-trail", "X-Trail"], ["almera", "Almera"]],
};
// на сайтах марки и модели называются по-разному
export const AVITO_BRAND = { mercedes: "mercedes-benz", vaz: "vaz_lada", land_rover: "land_rover" };
export const AUTORU_BRAND = { vaz: "vaz", land_rover: "land_rover" };
export function autoruModel(m, brand = "") {
  if (brand === "mercedes" && /^gl[a-z]?$|^cl[a-z]?$/.test(m)) return `${m}_klasse`; // gle -> gle_klasse
  return m.replace(/^([a-z]+)-klass$/, "$1_klasse").replace(/^(\d)_seriya$/, "$1er");
}
// Адрес модели на Авито мы знаем только для простых моделей; для остальных ищем текстом
export function avitoNeedsText(q) {
  return ["mercedes", "bmw", "land_rover", "porsche"].includes(q.brand) || /[-_]/.test(q.model);
}
export function humanModel(q) {
  const pop = (POPULAR[q.brand] || []).find(([k]) => k === q.model)?.[1];
  if (pop) return pop;
  return q.model.length <= 4 ? q.model.toUpperCase() : q.model.replace(/[_-]/g, " ");
}
export function humanBrand(b) {
  return BRAND_NAMES[b] || b.replace(/(^|_)([a-z])/g, (m, a, c) => (a ? " " : "") + c.toUpperCase());
}
export const MODEL_ALIASES = {
  "солярис": "solaris", "крета": "creta", "туксон": "tucson", "элантра": "elantra", "рио": "rio", "сид": "ceed",
  "спортейдж": "sportage", "оптима": "optima", "гранта": "granta", "веста": "vesta", "приора": "priora", "калина": "kalina",
  "нива": "niva", "ларгус": "largus", "иксрей": "xray", "поло": "polo", "джетта": "jetta", "тигуан": "tiguan",
  "пассат": "passat", "рапид": "rapid", "октавия": "octavia", "кодиак": "kodiaq", "логан": "logan", "дастер": "duster",
  "сандеро": "sandero", "каптюр": "kaptur", "камри": "camry", "королла": "corolla", "рав4": "rav_4", rav4: "rav_4",
  "кашкай": "qashqai", "икстрейл": "x-trail", "альмера": "almera", "фокус": "focus", "мондео": "mondeo",
  "лансер": "lancer", "аутлендер": "outlander", "мазда3": "3", "мазда6": "6", "сх5": "cx-5", cx5: "cx-5",
  "прадо": "land_cruiser_prado", prado: "land_cruiser_prado", "крузак": "land_cruiser", "икс5": "x5", "икс3": "x3",
  "гелик": "g-klass", "гелендваген": "g-klass", "ешка": "e-klass", "цешка": "c-klass", "кашкай": "qashqai",
};
// «E класс», «е-класс», «C class» -> e-klass; «3 серия» -> 3_seriya
export function normalizeModelWords(s) {
  const lat = { "а": "a", "в": "b", "е": "e", "с": "c", "к": "k", "м": "m", "о": "o", "р": "p", "т": "t", "х": "x" };
  return s
    .replace(/(^|\s)(gl[a-z]?|cl[a-z]?|[a-zа-я])\s*-?\s*(?:класс|klasse|klass|class)(?=\s|$)/giu,
      (m, sp, letter) => `${sp}${[...letter.toLowerCase()].map((c) => lat[c] || c).join("")}-klass`)
    .replace(/(^|\s)([1-8])\s*-?\s*(?:серия|seriya|series)(?=\s|$)/giu, "$1$2_seriya");
}
export const MODEL_BRAND = {
  solaris: "hyundai", creta: "hyundai", tucson: "hyundai", elantra: "hyundai", rio: "kia", ceed: "kia", sportage: "kia",
  optima: "kia", granta: "vaz", vesta: "vaz", priora: "vaz", kalina: "vaz", largus: "vaz", xray: "vaz", polo: "volkswagen",
  jetta: "volkswagen", tiguan: "volkswagen", passat: "volkswagen", rapid: "skoda", octavia: "skoda", kodiaq: "skoda",
  logan: "renault", duster: "renault", sandero: "renault", kaptur: "renault", camry: "toyota", corolla: "toyota",
  rav_4: "toyota", qashqai: "nissan", "x-trail": "nissan", almera: "nissan", focus: "ford", mondeo: "ford",
  lancer: "mitsubishi", outlander: "mitsubishi", land_cruiser_prado: "toyota", land_cruiser: "toyota", k5: "kia",
  x5: "bmw", x3: "bmw", "g-klass": "mercedes", "e-klass": "mercedes", "c-klass": "mercedes", "s-klass": "mercedes",
  gle: "mercedes", glc: "mercedes", "3_seriya": "bmw", "5_seriya": "bmw",
};

export class QueryError extends Error {
  constructor(message, brand = null) { super(message); this.brand = brand; }
}

const NUM = "(\\d+(?:[.,]\\d+)?)\\s*(млн|м|тыс|т|к)?";
const Y = "((?:19[89]|20[0-4])\\d)";
const G = "\\s*(?:гг?\\.?|года?)?";
const NOT_MONEY = "(?![\\d.,]*\\s*(?:к|т|тыс|млн|м)" + NA + ")";

function toInt(num, unit) {
  let v = parseFloat(num.replace(",", "."));
  unit = (unit || "").toLowerCase();
  if (unit === "млн" || unit === "м") v *= 1e6;
  else if (unit === "тыс" || unit === "т" || unit === "к") v *= 1e3;
  return Math.round(v);
}

const re = (src) => new RegExp(src);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function emptyQuery() {
  return { brand: "", model: "", year_from: null, year_to: null, price_from: null, price_to: null,
    mileage_to: null, region: "rossiya", include_damaged: true, unknown: [] };
}

export function parseQuery(text) {
  let s = " " + normalizeModelWords(text.toLowerCase().replaceAll("ё", "е").trim().replace(/\s+/g, " ")) + " ";
  const q = emptyQuery();
  const cut = (m) => { s = s.replace(m[0], " "); };
  let m;

  const noDmg = re(`${NB}без (?:битых|бит|дтп)${NA}|${NB}не ?битые${NA}|${NB}только целые${NA}`);
  if ((m = noDmg.exec(s))) { q.include_damaged = false; cut(m); }

  if ((m = re(`пробег(?:ом)? до ${NUM}\\s*(?:км)?`).exec(s))) { q.mileage_to = toInt(m[1], m[2]); cut(m); }

  const ranges = [
    `${NB}(?:с|от)\\s*${Y}${G}\\s*(?:по|до|[-–—])\\s*${Y}${G}${NOT_MONEY}`,
    `(?<![\\d.,])${Y}${G}\\s*[-–—]\\s*${Y}${G}`,
    `(?<![\\d.,])${Y}${G}\\s+${Y}${G}(?![\\d.,])`,
  ];
  for (const src of ranges) {
    if ((m = re(src).exec(s))) {
      const [a, b] = [+m[1], +m[2]].sort((x, y) => x - y);
      q.year_from = a; q.year_to = b; cut(m); break;
    }
  }
  if (q.year_from === null) {
    if ((m = re(`${NB}(?:с|от)\\s*${Y}${G}${NOT_MONEY}`).exec(s))) { q.year_from = +m[1]; cut(m); }
    if ((m = re(`${NB}(?:по|до)\\s*${Y}${G}${NOT_MONEY}(?!\\d)`).exec(s))) { q.year_to = +m[1]; cut(m); }
    if (q.year_from === null && q.year_to === null && (m = re(`(?<![\\d.,])${Y}${G}(?![\\d.,])`).exec(s))) {
      q.year_from = q.year_to = +m[1]; cut(m);
    }
  }

  if ((m = re(`от ${NUM}\\s*(?:р|руб|₽)?\\s*до ${NUM}`).exec(s))) {
    q.price_from = toInt(m[1], m[2]); q.price_to = toInt(m[3], m[4]); cut(m);
  } else if ((m = re(`до ${NUM}\\s*(?:р|руб|₽)?`).exec(s))) {
    q.price_to = toInt(m[1], m[2]); cut(m);
  }

  const aliases = Object.keys(REGION_ALIASES).sort((a, b) => b.length - a.length);
  for (const alias of aliases) {
    const stem = alias.length > 5 && "аеиоуыяьй".includes(alias.at(-1)) ? alias.slice(0, -1) : alias;
    const src = alias.length > 4 ? `${NB}(?:в |по )?${esc(stem)}${L}{0,2}${NA}` : `${NB}${esc(alias)}${NA}`;
    if ((m = re(src).exec(s))) { q.region = REGION_ALIASES[alias]; cut(m); break; }
  }

  let words = s.split(/[\s,]+/u).filter((w) => w && !["г", "года", "год", "км"].includes(w));
  if (words.length) {
    const only = MODEL_ALIASES[words[0]] || words[0];
    const brandGuess = BRAND_ALIASES[words[0]] || words[0];
    if (MODEL_BRAND[only] && !Object.values(MODEL_BRAND).includes(brandGuess)) words = [MODEL_BRAND[only], only, ...words.slice(1)];
  }
  if (words.length === 1) {
    const b = BRAND_ALIASES[words[0]] || words[0];
    if (KNOWN_BRANDS.has(b)) throw new QueryError("Нужна модель", b);
  }
  if (words.length < 2) throw new QueryError("Нужны марка и модель, например: hyundai solaris 2017-2020 до 900к москва");
  q.brand = BRAND_ALIASES[words[0]] || words[0];
  q.model = MODEL_ALIASES[words[1]] || words[1];
  if (!/^[a-z0-9_-]+$/.test(q.brand) || !/^[a-z0-9_-]+$/.test(q.model)) {
    throw new QueryError(`Не узнал марку или модель «${words[0]} ${words[1]}». Напиши латиницей, как в адресе на сайте: hyundai solaris`);
  }
  q.unknown = words.slice(2).filter((w) => !["в", "по", "с", "до", "от", "и"].includes(w));
  return q;
}

const fmtRubShort = (v) => (v == null ? "…" : rub(v));
export function rub(v) {
  return v == null ? "—" : `${v.toLocaleString("ru-RU").replace(/\u00a0/g, " ")} ₽`;
}

export function short(v) {
  if (v == null) return "…";
  if (v >= 1e6) return `${(v / 1e6).toFixed(v % 1e6 ? 1 : 0).replace(".", ",")} млн`;
  return `${Math.round(v / 1000)} тыс`;
}

export function describe(q) {
  const title = (s) => s.replace(/(^|[\s_-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const model = (POPULAR[q.brand] || []).find(([k]) => k === q.model)?.[1] || title(q.model.replaceAll("_", " "));
  const parts = [`${BRAND_NAMES[q.brand] || title(q.brand.replaceAll("_", " "))} ${model}`];
  if (q.year_from && q.year_to) parts.push(q.year_from === q.year_to ? `${q.year_from}` : `${q.year_from}–${q.year_to}`);
  else if (q.year_from) parts.push(`от ${q.year_from}`);
  else if (q.year_to) parts.push(`до ${q.year_to}`);
  if (q.price_from && q.price_to) parts.push(`${short(q.price_from)}–${short(q.price_to)} ₽`);
  else if (q.price_to) parts.push(`до ${short(q.price_to)} ₽`);
  else if (q.price_from) parts.push(`от ${short(q.price_from)} ₽`);
  if (q.mileage_to) parts.push(`до ${short(q.mileage_to)} км`);
  parts.push(REGION_NAMES[q.region] || q.region);
  if (!q.include_damaged) parts.push("без битых");
  return parts.join(" · ");
}
