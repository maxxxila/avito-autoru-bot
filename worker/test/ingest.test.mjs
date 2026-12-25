import { test } from "node:test";
import assert from "node:assert/strict";
import { ingest } from "../src/ingest.js";
import { searchLinks } from "../src/links.js";
import { parseQuery } from "../src/query.js";
import { applyAnswer } from "../src/dialog.js";

const card = (id, price, year, km, extra = "") => ({
  html: `<div data-marker="item"><a data-marker="item-title" href="/chelyabinsk/avtomobili/hyundai_solaris_${year}_${id}">Hyundai Solaris 1.6 AT, ${year}, ${km} км</a><meta itemprop="price" content="${price}"><p data-marker="item-specific-params">${km} км ${extra}</p></div>`,
  text: `Hyundai Solaris 1.6 AT, ${year}, ${km} км ${price} ₽ ${extra}`,
});
const page1 = [0, 1, 2, 3, 4].map((n) => card(40000100 + n, 800000 + n * 10000, 2018, 90000)).concat([card(40000199, 600000, 2018, 95000, "битый")]);
const page2 = [0, 1, 2, 3].map((n) => card(40000200 + n, 820000 + n * 10000, 2018, 92000)).concat([card(40000299, 700000, 2014, 200000)]);

test("accumulates pages, keeps filters, drops damaged when asked", () => {
  const sessions = [];
  const url = searchLinks(parseQuery("hyundai solaris 2017-2020 челябинск"))["avito"];
  const r1 = ingest(sessions, { url, cards: page1 });
  assert.equal(r1.found, 6); assert.equal(r1.added, 6);
  sessions.push(r1.session);
  const r2 = ingest(sessions, { url: "https://www.avito.ru/chelyabinsk/avtomobili/hyundai/solaris?p=2", cards: page2 });
  assert.equal(Object.keys(r2.session.listings).length, 11);
  assert.ok(r2.kept.every((i) => i.year !== 2014));
  assert.equal(r2.kept[0].id, "40000199");
  const noDmg = ingest([], { url: searchLinks(parseQuery("hyundai solaris челябинск без битых")).avito, cards: page1 });
  assert.equal(noDmg.kept.length, 5);
});

test("item page updates its search", () => {
  const url = searchLinks(parseQuery("hyundai solaris челябинск")).avito;
  const r1 = ingest([], { url, cards: page1 });
  const r = ingest([r1.session], { url: "https://www.avito.ru/chelyabinsk/avtomobili/hyundai_solaris_2018_40000100",
    item: { title: "Hyundai Solaris 1.6 AT, 2018, 90 000 км", price: "800 000 ₽", params: ["Состояние: не битый", "Владельцев по ПТС: 2"], description: "Один элемент в окрасе" } });
  assert.ok(r.session.listings["40000100"].checked);
  assert.deepEqual([r.item.damaged, r.item.painted, r.item.owners], [false, true, 2]);
});

test("not a search page", () => {
  assert.ok(ingest([], { url: "https://www.avito.ru/moskva/kvartiry" }).error);
});

test("ответ «нет» про битые держится, даже если Авито потерял фильтры из адреса", () => {
  const q = parseQuery("hyundai solaris челябинск");
  applyAnswer(q, "damaged", "НЕТ");
  assert.equal(q.include_damaged, false);
  const bare = "https://www.avito.ru/chelyabinsk/avtomobili/hyundai/solaris?s=104";
  const r = ingest([], { url: bare, cards: page1 }, q);
  assert.equal(r.kept.length, 5);
  assert.ok(r.kept.every((i) => !i.damaged));
  assert.equal(r.session.query.include_damaged, false);
  // другая модель: фильтры прошлого поиска не применяются
  const other = ingest([], { url: "https://www.avito.ru/chelyabinsk/avtomobili/kia/rio", cards: page1 }, q);
  assert.equal(other.session.query.include_damaged, true);
});

test("чужой город из выдачи отсеивается, заголовок чистится, слишком дешёвые помечаются", async () => {
  const { avitoCard } = await import("../src/parse.js");
  const { formatItem } = await import("../src/format.js");
  const mk = (id, city) => ({ html: `<div data-marker="item"><a data-marker="item-title" href="/x/avtomobili/hyundai_solaris_${id}" title="Hyundai Solaris 1.4 MT, 2014, 187 000 км, с пробегом, цена 239 000 руб. - Автомобили в ${city}">t</a><meta itemprop="price" content="239000"></div>`, text: "" });
  const ekb = avitoCard(mk(41000001, "Екатеринбурге"));
  assert.equal(ekb.title, "Hyundai Solaris 1.4 MT, 2014, 187 000 км");
  assert.equal(ekb.city, "в Екатеринбурге");
  const q = parseQuery("hyundai solaris челябинск");
  const { keep } = await import("../src/links.js");
  assert.equal(keep(ekb, q), false);
  assert.equal(keep(avitoCard(mk(41000002, "Челябинске")), q), true);
  assert.equal(keep(avitoCard(mk(41000003, "Копейске")), q), true);
  assert.equal(keep(ekb, parseQuery("hyundai solaris")), true);
  assert.match(formatItem(1, { ...ekb, discount: 0.63, market_price: 649000, comps: 7 }), /подозрительно дёшево/);
});

test("старая вкладка с фильтрами прошлого поиска не перебивает новый поиск в боте", () => {
  const card = (id, year, km, price, extra = "") => ({ html: `<div data-marker="item"><a data-marker="item-title" href="/chelyabinsk/avtomobili/hyundai_solaris_${id}" title="Hyundai Solaris 1.6 AT, ${year}">x</a><meta itemprop="price" content="${price}"><p data-marker="item-specific-params">${extra}${km.toLocaleString("ru")} км, 1.6 AT</p></div>` });
  const cards = [card(1000001, 2016, 40000, 450000), card(1000002, 2016, 130000, 450000), card(1000003, 2012, 40000, 450000),
    card(1000004, 2016, 40000, 900000), card(1000005, 2016, 40000, 450000, "Битый, ")];
  const last = { ...parseQuery("солярис от 2015 до 500 тыс пробег до 50 000 челябинск"), include_damaged: false };
  const url = "https://www.avito.ru/chelyabinsk/avtomobili/hyundai/solaris?s=104#carscan=1&dmg=1";
  const r = ingest([], { url, cards }, last);
  assert.deepEqual(r.kept.map((i) => i.id), ["1000001"]);
  assert.deepEqual(r.rejected, { mileage: 1, year: 1, price: 1, damaged: 1 });
});
