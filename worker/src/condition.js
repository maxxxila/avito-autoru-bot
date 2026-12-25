// Пометки «битая» и «крашеная» по тексту. Сначала вырезаем отрицания, потом ищем признаки.
const L = "[a-z0-9_а-яё]"; // текст уже в нижнем регистре; юникод-классы дорого компилируются
const W = `${L}*`;
const B = `(?<!${L})`;
const NOT_DAMAGED = [`не\\s*бит${W}`, "без\\s+дтп", "дтп\\s+не\\s+было", `не\\s+участвовал${W}\\s+в\\s+дтп`,
  `без\\s+удар${W}`, "не\\s+требует\\s+(?:вложений|ремонта)", `по\\s+дтп\\s+чист${W}`];
const DAMAGED = [`${B}бит${W}`, "после\\s+дтп", "было\\s+дтп", `участвовал${W}\\s+в\\s+дтп`, `${B}дтп(?!${L})`,
  "требует\\s+ремонта", "не\\s+на\\s+ходу", `под\\s+восстановлени${W}`, `тотал${W}`, `повреждени${W}\\s+кузова`,
  `после\\s+удар${W}`, `${B}удар${W}`, `на\\s+запчаст${W}`, "не\\s+заводится", `утоплен${W}`, `после\\s+пожар${W}`,
  `${B}аварийн${W}`, `после\\s+авари${W}`];
const NOT_PAINTED = [`не\\s*крашен${W}`, `без\\s+(?:окрас${W}|покрас${W})`, "в\\s+родной\\s+краске", `родн${L}+\\s+краск${W}`,
  `заводск${L}+\\s+(?:окрас${W}|краск${W}|лкп)`, `окрас${W}\\s+нет`, `ни\\s+одного\\s+(?:крашен${W}|окрашен${W})`];
const PAINTED = [`крашен${W}`, `окрашен${W}`, "в\\s+окрасе", `${B}окрас${W}`, `покрас${W}`, `перекрашен${W}`,
  `не\\s+родн${L}+\\s+краск${W}`, `шпакл${W}`];

// регулярки собираем один раз: в Cloudflare считается каждая миллисекунда процессора
const compile = (pats) => new RegExp(pats.map((p) => `(?:${p})`).join("|"), "g");
const R = { notDamaged: compile(NOT_DAMAGED), damaged: compile(DAMAGED), notPainted: compile(NOT_PAINTED), painted: compile(PAINTED) };
const HARD = new RegExp(`не\\s+родн${L}+\\s+краск`);
const COUNT = new RegExp(`(\\d+)\\s+(?:элемент${W}|детал${W})\\s+(?:в\\s+окрасе|окрашен${W}|крашен${W})`);
function strip(text, re) {
  let found = false;
  text = text.replace(re, () => { found = true; return " "; });
  return [text, found];
}
const has = (text, re) => { re.lastIndex = 0; return re.test(text); };

export function detect(text) {
  const t = (text || "").toLowerCase().replaceAll("ё", "е");
  const notes = [];
  const paintedHard = HARD.test(t);
  const [t1, saysNotDamaged] = strip(t, R.notDamaged);
  const damaged = has(t1, R.damaged) ? true : saysNotDamaged ? false : null;
  const [t2, saysNotPainted] = strip(t, R.notPainted);
  let painted = null;
  if (paintedHard || has(t2, R.painted)) {
    painted = true;
    const m = COUNT.exec(t);
    if (m) notes.push(`в окрасе ${m[1]} эл.`);
  } else if (saysNotPainted) painted = false;
  return { damaged, painted, notes };
}
