import { test } from "node:test";
import assert from "node:assert/strict";
import { detect } from "../src/condition.js";
import { score, dedupe } from "../src/scoring.js";

test("condition", () => {
  const d = (t) => { const r = detect(t); return [r.damaged, r.painted]; };
  assert.deepEqual(d("Не бит, не крашен, родная краска"), [false, false]);
  assert.deepEqual(d("Машина после ДТП, 2 элемента в окрасе"), [true, true]);
  assert.deepEqual(detect("2 элемента в окрасе").notes, ["в окрасе 2 эл."]);
  assert.deepEqual(d("Без ДТП, крашеный бампер"), [false, true]);
  assert.deepEqual(d("Отличное состояние, один владелец"), [null, null]);
  assert.equal(detect("ЛКП не родная краска на двери").painted, true);
  assert.equal(detect("Битый, 160 000 км").damaged, true);
});

function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function car(id, year, km, auto = true, eng = 1.6, price = null, damaged = false) {
  if (price == null) price = Math.round(1500000 * Math.exp(-0.09 * (2024 - year)) * Math.exp(-0.12 * km / 100000) * (auto ? 1.07 : 1));
  return { source: "avito", id: String(id), url: "u", title: `Hyundai Solaris ${eng} ${auto ? "AT" : "MT"}, ${year}, ${km} км`,
    price, year, mileage: km, damaged, painted: null, notes: [] };
}
function market() {
  const r = rnd(7); const out = [];
  for (let i = 0; i < 48; i++) {
    const year = 2014 + Math.floor(r() * 9);
    const km = Math.max(10000, Math.round((2025 - year) * 17000 * (0.7 + r() * 0.6)));
    const c = car(i, year, km, r() < 0.7);
    c.price = Math.round(c.price * (0.93 + r() * 0.14));
    out.push(c);
  }
  return out;
}

test("outliers get no percent", () => {
  const odd = car(900, 2011, 424107, false, 1.4, 350000);
  const out = score([...market(), odd]);
  assert.equal(odd.discount, null);
  assert.equal(out.at(-1).discount, null);
});

test("bargain is first", () => {
  const fair = car(0, 2019, 100000);
  const bargain = car(950, 2019, 100000, true, 1.6, Math.round(fair.price * 0.8));
  const out = score([...market(), bargain]);
  assert.equal(out[0].id, "950");
  assert.ok(bargain.discount > 0.12 && bargain.discount < 0.28, String(bargain.discount));
  assert.ok(Math.abs(bargain.market_price - fair.price) / fair.price < 0.1);
});

test("dedupe", () => {
  const a = car(1, 2018, 90000, true, 1.6, 900000); const b = { ...car(2, 2018, 90000, true, 1.6, 900000), source: "autoru" };
  const out = dedupe([a, b]);
  assert.equal(out.length, 1); assert.ok(out[0].notes.includes("также на Авто.ру"));
});
