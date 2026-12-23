import { test } from "node:test";
import assert from "node:assert/strict";
import * as dialog from "../src/dialog.js";

test("asks only missing, applies answers", () => {
  const { q, err } = dialog.start("солярис москва");
  assert.equal(err, null);
  assert.deepEqual(dialog.missingFields(q, []), ["year", "price", "mileage", "damaged"]);
  assert.equal(dialog.applyAnswer(q, "year", "2017-2020"), null);
  assert.equal(dialog.applyAnswer(q, "price", "900"), null); assert.equal(q.price_to, 900000);
  assert.equal(dialog.applyAnswer(q, "mileage", "120"), null); assert.equal(q.mileage_to, 120000);
  assert.ok(dialog.applyAnswer(q, "year", "абв"));
  assert.deepEqual(dialog.missingFields(q, ["damaged"]), []);
});

test("damaged answers", () => {
  for (const [a, exp] of [["НЕТ", false], ["нет", false], ["без битых", false], ["не надо", false], ["да", true], ["Показывать", true], ["-", true]]) {
    const { q } = dialog.start("солярис");
    assert.equal(dialog.applyAnswer(q, "damaged", a), null, a);
    assert.equal(q.include_damaged, exp, a);
  }
});

test("city answers", () => {
  const { q } = dialog.start("kia rio");
  assert.equal(dialog.applyAnswer(q, "region", "-"), null);
  assert.match(dialog.applyAnswer(q, "region", "урюпинск"), /город/i);
  assert.equal(dialog.applyAnswer(q, "region", "в челябинске"), null); assert.equal(q.region, "chelyabinsk");
});

test("под вопросом видно, что бот понял из ответа", async () => {
  const { answerLabel, questionTitle, applyAnswer } = await import("../src/dialog.js");
  const { parseQuery } = await import("../src/query.js");
  const q = parseQuery("hyundai solaris");
  assert.equal(answerLabel(q, "year"), "любой");
  assert.equal(applyAnswer(q, "price", "550г"), null);
  assert.equal(answerLabel(q, "price"), "до 550 000 ₽");
  applyAnswer(q, "year", "2017-2020");
  assert.equal(answerLabel(q, "year"), "2017–2020");
  applyAnswer(q, "mileage", "120 тыс");
  assert.equal(answerLabel(q, "mileage"), "до 120 000 км");
  applyAnswer(q, "region", "челябинск");
  assert.equal(answerLabel(q, "region"), "Челябинск");
  applyAnswer(q, "damaged", "нет");
  assert.equal(answerLabel(q, "damaged"), "без битых");
  assert.equal(questionTitle("year"), "Год выпуска?");
});
