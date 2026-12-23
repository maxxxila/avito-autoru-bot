import { test } from "node:test";
import assert from "node:assert/strict";
import { history, autoteka } from "../src/history.js";
import { avitoItem, avitoCard } from "../src/parse.js";
import { formatItem } from "../src/format.js";

test("такси по словам и по пробегу за год", () => {
  assert.equal(history("Машина из такси, обслуживалась в парке").taxi, true);
  assert.equal(history("В такси не работала, один хозяин").taxi, false);
  assert.equal(history("не таксовал, не каршеринг").taxi, false);
  assert.equal(history("после лизинга, НДС").taxi, null);
  assert.deepEqual(history("после лизинга, НДС").notes, ["после лизинга"]);
  assert.equal(history("Отличное состояние").taxi, null);
  const big = history("Отличное состояние", 2021, 260000, 2026);
  assert.equal(big.taxi, "maybe");
  assert.match(big.notes[0], /тыс\/год/);
  assert.equal(history("Отличное состояние", 2018, 90000, 2026).taxi, null);
});

test("следы кузовного ремонта", () => {
  assert.equal(history("была замена стоек и порогов").repair, true);
  assert.equal(history("геометрия кузова нарушена").repair, true);
  assert.equal(history("без сварки, геометрия в норме").repair, false);
  assert.equal(history("подушки родные, всё хорошо").repair, false);
});

test("сводка Автотеки", () => {
  assert.deepEqual(autoteka("Отчёт Автотеки. ДТП не найдены. 2 владельца. Не использовался в такси. Ограничения не найдены"),
    { accidents: 0, owners: 2, taxi: false, restrictions: false });
  const bad = autoteka("Автотека: найдено 2 ДТП, 4 владельца, работал в такси");
  assert.equal(bad.accidents, 2); assert.equal(bad.owners, 4); assert.equal(bad.taxi, true);
  assert.equal(autoteka("просто текст про машину"), null);
});

test("объявление: Автотека попадает в пометки", () => {
  const it = avitoItem("https://www.avito.ru/moskva/avtomobili/hyundai_solaris_2018_4000123", {
    title: "Hyundai Solaris 1.6 AT, 2018, 90 000 км", price: "800000", params: ["Год выпуска: 2018", "Пробег: 90 000 км"],
    description: "Хорошая машина", autoteka: "Автотека. ДТП не найдены. 1 владелец. Не использовался в такси" });
  assert.equal(it.autoteka, "ДТП не найдено, владельцев: 1, не в такси");
  assert.match(formatItem(1, { ...it, discount: 0.1, market_price: 900000 }), /Автотека: ДТП не найдено/);
});

test("карточка выдачи: такси из описания", () => {
  const c = avitoCard({ html: '<div data-marker="item"><a data-marker="item-title" href="/moskva/avtomobili/x_4100001" title="Hyundai Solaris 1.6 MT, 2019, 300 000 км">t</a><meta itemprop="price" content="500000"><meta itemprop="description" content="Работала в такси, всё обслужено"></div>', text: "" });
  assert.equal(c.taxi, true);
  assert.match(formatItem(1, c), /похоже на такси/);
});
