// Признаки такси, кузовного ремонта и данные бесплатной сводки Автотеки — только по тексту объявления.
// Это подсказки, а не проверка по VIN: продавец может промолчать.
const L = "[a-z0-9_а-яё]";
const W = `${L}*`;
const B = `(?<!${L})`;
const rx = (pats) => new RegExp(pats.map((p) => `(?:${p})`).join("|"), "g");

const NOT_TAXI = rx([`не\\s+(?:работал${W}\\s+|использовал${W}\\s+)?в\\s+такси`, `не\\s+таксовал${W}`, `не\\s+из\\s+(?:под\\s+)?такси`,
  `без\\s+такси`, `в\\s+такси\\s+не\\s+(?:работал${W}|использовал${W}|был${W})`, `не\\s+(?:из\\s+)?каршеринг${W}`,
  `не\\s+использовал${W}\\s+в\\s+(?:такси|каршеринге)`, `такси\\s*[—:-]?\\s*нет`]);
const TAXI = rx([`${B}такси(?!${L})`, `${B}таксовал${W}`, `${B}таксист${W}`, `${B}каршеринг${W}`, `делимобил${W}`, `ситидрайв${W}`,
  `яндекс\\s*\\.?\\s*драйв${W}`, `из\\s+парка`, `${B}лицензи${W}\\s+такси`]);

const REPAIR = rx([`замен${W}\\s+(?:стоек|стойк${W}|лонжерон${W}|порог${W}|крыш${W}|четверт${W}|панел${W}|телевизор${W})`,
  `${B}варил${W}`, `${B}сварк${W}`, `геометри${W}\\s+(?:кузова|нарушен${W})`, `кузовн${L}+\\s+ремонт${W}`,
  `отремонтирован${W}\\s+после`, `восстановлен${W}\\s+после`, `подушк${W}\\s+(?:сработал${W}|выстрелил${W})`,
  `${B}srs\\s+(?:горит|ошибк${W})`]);
const NOT_REPAIR = rx([`без\\s+(?:сварк${W}|кузовного\\s+ремонта)`, `не\\s+варил${W}`, `геометри${W}\\s+(?:в\\s+норме|не\\s+нарушен${W}|целая)`,
  `подушк${W}\\s+(?:не\\s+сработал${W}|на\\s+месте|родные)`]);

const cut = (t, re) => { let hit = false; re.lastIndex = 0; const out = t.replace(re, () => { hit = true; return " "; }); return [out, hit]; };
const has = (t, re) => { re.lastIndex = 0; return re.test(t); };

export const TAXI_KM_PER_YEAR = 40000;

export function history(text, year = null, mileage = null, now = new Date().getFullYear()) {
  const t = (text || "").toLowerCase().replaceAll("ё", "е");
  const notes = [];
  const [t1, saysNotTaxi] = cut(t, NOT_TAXI);
  let taxi = has(t1, TAXI) ? true : saysNotTaxi ? false : null;
  if (year && mileage) {
    const perYear = mileage / Math.max(1, now - year + 0.5);
    if (perYear > TAXI_KM_PER_YEAR) {
      notes.push(`пробег ~${Math.round(perYear / 1000)} тыс/год`);
      if (taxi === null) taxi = "maybe";
    }
  }
  if (/(?:после|из|с)\s+лизинг/.test(t1) && !/не\s+(?:из\s+)?лизинг/.test(t)) notes.push("после лизинга");
  const [t2] = cut(t, NOT_REPAIR);
  const repair = has(t2, REPAIR);
  return { taxi, repair, notes };
}

// Бесплатная сводка Автотеки на странице объявления: вытаскиваем ДТП, владельцев и такси.
export function autoteka(text) {
  const t = (text || "").toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
  if (!t.includes("автотек")) return null;
  const r = { accidents: null, owners: null, taxi: null, restrictions: null };
  let m;
  if (/дтп\s+не\s+(?:найден|обнаружен)|не\s+(?:найдено|обнаружено)\s+дтп|без\s+дтп|0\s+дтп/.test(t)) r.accidents = 0;
  else if ((m = /(\d+)\s+(?:дтп|расч[её]т[а-яёa-z0-9]*|ремонт[а-яёa-z0-9]*\s+после\s+дтп)/.exec(t)) || (m = /дтп\s*[:—-]?\s*(\d+)/.exec(t))) r.accidents = +m[1];
  else if (/(?:найден[а-яёa-z0-9]*|обнаружен[а-яёa-z0-9]*|есть)\s+(?:\d+\s+)?дтп/.test(t)) r.accidents = 1;
  if ((m = /(\d+)\s+владел/.exec(t)) || (m = /владел[а-яёa-z0-9]*\s*(?:по\s+птс)?\s*[:—-]?\s*(\d+)/.exec(t))) r.owners = +m[1];
  if (/не\s+(?:работал[а-яёa-z0-9]*|использовал[а-яёa-z0-9]*)\s+в\s+такси|в\s+такси\s+не\s+(?:работал|использовал)|нет\s+(?:данных\s+о\s+)?(?:работ[а-яёa-z0-9]*\s+в\s+)?такси/.test(t)) r.taxi = false;
  else if (/(?:работал[а-яёa-z0-9]*|использовал[а-яёa-z0-9]*)\s+в\s+такси|разрешени[а-яёa-z0-9]*\s+(?:на\s+)?такси|лицензи[а-яёa-z0-9]*\s+такси/.test(t)) r.taxi = true;
  if (/ограничени[а-яёa-z0-9]*\s+не\s+(?:найден|обнаружен)|без\s+ограничений/.test(t)) r.restrictions = false;
  else if (/(?:найден[а-яёa-z0-9]*|есть|обнаружен[а-яёa-z0-9]*)\s+ограничени|залог|арест|в\s+розыске/.test(t)) r.restrictions = true;
  return Object.values(r).some((v) => v !== null) ? r : null;
}
