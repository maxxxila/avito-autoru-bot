import { test } from "node:test";
import assert from "node:assert/strict";
import { ingest } from "../src/ingest.js";
import { searchLinks } from "../src/links.js";
import { parseQuery } from "../src/query.js";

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
