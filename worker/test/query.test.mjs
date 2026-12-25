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

test("числа с пробелами и «км» не путаются с ценой", () => {
  const cases = [
    ["солярис до 50000 км до 500 тысяч челябинск без битых", { price_to: 500000, mileage_to: 50000, region: "chelyabinsk", include_damaged: false }],
    ["солярис пробег до 50 000 до 500 тыс 2015-2018 челябинск", { year_from: 2015, year_to: 2018, price_to: 500000, mileage_to: 50000, price_from: null }],
    ["Солярис, 2015, до 500 тысяч, до 50 000 км, Челябинск", { year_from: 2015, price_to: 500000, mileage_to: 50000 }],
    ["солярис 2015 и новее 500к 50000 км", { year_from: 2015, year_to: null, price_to: 500000, mileage_to: 50000 }],
    ["рио 700-900к", { price_from: 700000, price_to: 900000 }],
    ["веста не старше 2018 до 900", { year_from: 2018, year_to: null, price_to: 900000 }],
  ];
  for (const [t, exp] of cases) {
    const q = parseQuery(t);
    for (const [k, v] of Object.entries(exp)) assert.equal(q[k], v, `${k} in «${t}»`);
    assert.deepEqual(q.unknown, [], `лишние слова в «${t}»`);
  }
});

test("ответы в диалоге и опечатки в городе", async () => {
  const { applyAnswer } = await import("../src/dialog.js");
  const ask = (f, a) => { const q = parseQuery("солярис"); const e = applyAnswer(q, f, a); assert.equal(e, null, `${f} «${a}»`); return q; };
  assert.equal(ask("mileage", "до 50 000").mileage_to, 50000);
  assert.equal(ask("mileage", "не больше 50000").mileage_to, 50000);
  assert.equal(ask("price", "до 500 тысяч").price_to, 500000);
  assert.equal(ask("year", "2015 и новее").year_from, 2015);
  assert.equal(ask("year", "2015 и новее").year_to, null);
  assert.equal(ask("region", "Челябинск").region, "chelyabinsk");
  assert.equal(ask("region", "челябинк").region, "chelyabinsk");
  assert.equal(ask("region", "Chelyabinsk").region, "chelyabinsk");
  assert.equal(ask("damaged", "нет!").include_damaged, false);
  assert.equal(ask("damaged", "не показывать").include_damaged, false);
});

test("если в объявлении не прочитался пробег или год, оно не проходит фильтр", async () => {
  const { rejectReason } = await import("../src/links.js");
  const q = { ...parseQuery("солярис 2015-2018 до 500 тыс пробег до 50 000"), include_damaged: false };
  assert.equal(rejectReason({ title: "Hyundai Solaris", year: 2016, price: 450000, mileage: null }, q), "nokm");
  assert.equal(rejectReason({ title: "Hyundai Solaris", year: null, price: 450000, mileage: 40000 }, q), "noyear");
  assert.equal(rejectReason({ title: "Hyundai Solaris", year: 2016, price: 450000, mileage: 130000 }, q), "mileage");
  assert.equal(rejectReason({ title: "Hyundai Solaris", year: 2016, price: 450000, mileage: 40000, damaged: true }, q), "damaged");
  assert.equal(rejectReason({ title: "Hyundai Solaris", year: 2016, price: 450000, mileage: 40000 }, q), null);
});
