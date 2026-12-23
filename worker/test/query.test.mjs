import { test } from "node:test";
import assert from "node:assert/strict";
import { parseQuery, describe } from "../src/query.js";

const cases = [
  ["хендай солярис 2017-2020 до 900к пробег до 120 тыс москва", { brand: "hyundai", model: "solaris", year_from: 2017, year_to: 2020, price_to: 900000, mileage_to: 120000, region: "moskva" }],
  ["Kia Rio 2019 от 700 тыс до 1.1 млн спб без битых", { brand: "kia", model: "rio", year_from: 2019, year_to: 2019, price_from: 700000, price_to: 1100000, region: "sankt-peterburg", include_damaged: false }],
  ["лада веста", { brand: "vaz", model: "vesta", region: "rossiya" }],
  ["хендай солярис с 2017 по 2020 до 900к", { year_from: 2017, year_to: 2020, price_to: 900000 }],
  ["hyundai solaris 2017г-2020г до 900к", { year_from: 2017, year_to: 2020 }],
  ["хендай солярис от 2017 до 2020 до 900к", { year_from: 2017, year_to: 2020, price_to: 900000 }],
  ["skoda octavia с 2016 до 1.2 млн", { year_from: 2016, year_to: null, price_to: 1200000 }],
  ["лада веста до 2021 до 1 млн", { year_from: null, year_to: 2021, price_to: 1000000 }],
  ["kia rio 2019 до 2000к", { year_from: 2019, year_to: 2019, price_to: 2000000 }],
  ["hyundai solaris до 900к пробег до 120 тыс челябинск", { region: "chelyabinsk" }],
  ["kia rio в челябинске", { region: "chelyabinsk" }],
  ["лада веста по екатеринбургу до 1 млн", { region: "ekaterinburg" }],
  ["toyota camry 2018 нижний новгород", { region: "nizhniy_novgorod" }],
  ["солярис", { brand: "hyundai", model: "solaris" }],
  ["creta спб", { brand: "hyundai", model: "creta", region: "sankt-peterburg" }],
];
for (const [text, exp] of cases) {
  test(text, () => {
    const q = parseQuery(text);
    for (const [k, v] of Object.entries(exp)) assert.equal(q[k], v, `${k} in «${text}»`);
  });
}

test("unknown city", () => {
  const q = parseQuery("kia rio урюпинск");
  assert.equal(q.region, "rossiya");
  assert.deepEqual(q.unknown, ["урюпинск"]);
});

test("describe", () => {
  assert.equal(describe(parseQuery("солярис 2017-2020 до 900к челябинск без битых")),
    "Hyundai Solaris · 2017–2020 · до 900 тыс ₽ · Челябинск · без битых");
});

test("Mercedes: только марка, классы, адреса сайтов", async () => {
  const { start, modelQuestion } = await import("../src/dialog.js");
  const { searchLinks, queryFromUrl } = await import("../src/links.js");
  const r = start("Mercedes");
  assert.equal(r.brand, "mercedes");
  assert.match(modelQuestion("mercedes").text, /Какая модель Mercedes-Benz/);
  const q = start("мерс е-класс до 3 млн москва").q;
  assert.equal(q.model, "e-klass");
  assert.equal(describe(q), "Mercedes-Benz E-класс · до 3 млн ₽ · Москва");
  const l = searchLinks(q);
  assert.match(decodeURIComponent(l.avito), /avtomobili\?q=Mercedes-Benz E-класс/);
  assert.match(l.autoru, /cars\/mercedes\/e_klasse\/used/);
  assert.equal(queryFromUrl("https://www.avito.ru/moskva/avtomobili/mercedes-benz/e-klass?p=2").q.brand, "mercedes");
  assert.equal(start("прадо").q.brand, "toyota");
  assert.match(searchLinks(start("бмв 5 серия").q).autoru, /bmw\/5er\//);
});
