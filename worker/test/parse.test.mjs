import { test } from "node:test";
import assert from "node:assert/strict";
import { avitoSearch, avitoItem, autoruJson } from "../src/parse.js";

const card = (id, price, title, params, extra = "") => ({
  html: `<div data-marker="item" data-item-id="${id}"><a data-marker="item-title" href="/moskva/avtomobili/hyundai_solaris_2018_${id}?slocation=1" title="${title}">${title}</a>`
    + `<meta itemprop="price" content="${price}"><p data-marker="item-specific-params">${params}</p>${extra}`
    + `<div data-marker="item-address"><span>Москва</span></div></div>`,
  text: `${title} ${price} ₽ ${params} Москва`,
});

test("avito search cards", () => {
  const items = avitoSearch([
    card("4012345678", 850000, "Hyundai Solaris 1.6 AT, 2018, 98 000 км", "98 000 км, 1.6 AT (123 л.с.), седан",
      '<meta itemprop="description" content="Не бит, один элемент в окрасе">'),
    card("4012345679", 600000, "Hyundai Solaris 1.4 MT, 2015, 160 000 км", "Битый, 160 000 км"),
  ]);
  assert.equal(items.length, 2);
  const a = items[0];
  assert.deepEqual([a.id, a.price, a.year, a.mileage, a.city], ["4012345678", 850000, 2018, 98000, "Москва"]);
  assert.deepEqual([a.damaged, a.painted], [false, true]);
  assert.equal(a.url, "https://www.avito.ru/moskva/avtomobili/hyundai_solaris_2018_4012345678");
  assert.equal(items[1].damaged, true);
});

test("avito card without meta falls back to visible text", () => {
  const [it] = avitoSearch([{ html: '<div><a href="/moskva/avtomobili/kia_rio_2019_4099999999">Kia Rio, 2019, 70 000 км</a></div>',
    text: "Kia Rio, 2019, 70 000 км 1 050 000 ₽ после ДТП" }]);
  assert.deepEqual([it.price, it.year, it.mileage, it.damaged], [1050000, 2019, 70000, true]);
});

test("avito item page", () => {
  const it = avitoItem("https://www.avito.ru/moskva/avtomobili/hyundai_solaris_2018_4012345678#x", {
    title: "Hyundai Solaris 1.6 AT, 2018, 90 000 км", price: "800 000 ₽",
    params: ["Год выпуска: 2018", "Пробег: 90 000 км", "Владельцев по ПТС: 2", "Состояние: не битый",
      "Коробка передач: автомат", "Модификация: 1.6 AT (123 л.с.)"],
    description: "Один элемент в окрасе, без ДТП.", ld: [],
  });
  assert.deepEqual([it.id, it.price, it.year, it.mileage, it.owners, it.damaged, it.painted, it.checked],
    ["4012345678", 800000, 2018, 90000, 2, false, true, true]);
});

test("autoru json", () => {
  const state = { listing: { offers: [{ id: "1120000000", hash: "ab12cd", price_info: { RUR: 910000 },
    documents: { year: 2019 }, state: { mileage: 70000, state_not_beaten: false },
    vehicle_info: { mark_info: { code: "HYUNDAI", name: "Hyundai" }, model_info: { code: "SOLARIS", name: "Solaris" },
      tech_param: { human_name: "1.6 AT (123 л.с.)" } }, seller: { location: { region_info: { name: "Москва" } } },
    description: "Родная краска" }] } };
  const [i] = autoruJson([JSON.stringify(state)]);
  assert.equal(i.url, "https://auto.ru/cars/used/sale/hyundai/solaris/1120000000-ab12cd/");
  assert.deepEqual([i.price, i.year, i.mileage, i.damaged, i.painted], [910000, 2019, 70000, true, false]);
});
