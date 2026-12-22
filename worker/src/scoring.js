// Сравнение с рынком: модель цены по году, пробегу, коробке и объёму + «похожие» для честности.
export const MIN_COMPS = 3;
export const MIN_FOR_MODEL = 10;

// engine/automatic вызываются в двойном цикле, поэтому запоминаем результат на объекте (не попадает в JSON)
const memo = (item, k, f) => {
  if (!Object.prototype.hasOwnProperty.call(item, k)) Object.defineProperty(item, k, { value: f(), enumerable: false });
  return item[k];
};
export function engine(item) { return memo(item, "_eng", () => engine_(item)); }
export function automatic(item) { return memo(item, "_auto", () => automatic_(item)); }
function engine_(item) {
  const m = /(?<![\d.])(\d\.\d)\s*(?:AT|MT|AMT|CVT|RT|л)/.exec(`${item.title} ${item.params || ""}`);
  return m ? parseFloat(m[1]) : null;
}
function automatic_(item) {
  const m = /\b(AT|AMT|CVT|RT|MT)\b/.exec(`${item.title} ${item.params || ""}`);
  return m ? m[1] !== "MT" : null;
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

function similar(t, o) {
  if (o === t || o.price == null || o.damaged) return false;
  if (t.year && o.year && Math.abs(t.year - o.year) > 2) return false;
  if (t.mileage && o.mileage) {
    const r = o.mileage / Math.max(t.mileage, 1);
    if ((r < 0.65 || r > 1.5) && Math.abs(o.mileage - t.mileage) > 25000) return false;
  }
  const a = automatic(t), b = automatic(o);
  if (a !== null && b !== null && a !== b) return false;
  return true;
}

function features(i, fill) {
  const auto = automatic(i);
  return [1, (i.year || fill.year) - 2000, (i.mileage ?? fill.km) / 100000, (auto ?? fill.auto) ? 1 : 0, engine(i) || fill.eng];
}

function solve(rows, ys, ridge = 1e-3) {
  const n = rows[0].length;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) =>
    rows.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i ? ridge : 0)));
  const b = Array.from({ length: n }, (_, i) => rows.reduce((s, r, k) => s + r[i] * ys[k], 0));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return null;
    [a[c], a[p]] = [a[p], a[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = a[r][c] / a[c][c];
      for (let k = 0; k < n; k++) a[r][k] -= f * a[c][k];
      b[r] -= f * b[c];
    }
  }
  return b.map((v, i) => v / a[i][i]);
}

function model(clean) {
  if (clean.length < MIN_FOR_MODEL) return null;
  const years = clean.map((i) => i.year).filter(Boolean);
  const kms = clean.map((i) => i.mileage).filter((v) => v != null);
  if (years.length < MIN_FOR_MODEL || kms.length < MIN_FOR_MODEL) return null;
  const engs = clean.map(engine).filter(Boolean);
  const autos = clean.map(automatic).filter((v) => v !== null);
  const fill = { year: median(years), km: median(kms), eng: engs.length ? median(engs) : 1.6,
    auto: autos.length ? autos.filter(Boolean).length / autos.length >= 0.5 : true };
  const coef = solve(clean.map((i) => features(i, fill)), clean.map((i) => Math.log(i.price)));
  if (!coef) return null;
  return { coef, fill, year: [Math.min(...years), Math.max(...years)], km: [Math.min(...kms), Math.max(...kms)] };
}

export function score(listings) {
  const clean = listings.filter((i) => i.price && !i.damaged);
  const m = model(clean);
  for (const item of listings) {
    item.market_price = item.discount = null;
    item.comps = 0;
    if (!item.price) continue;
    const sim = listings.filter((o) => similar(item, o));
    item.comps = sim.length;
    if (sim.length < MIN_COMPS) continue;
    let market = null;
    if (m) {
      const inside = (!item.year || (item.year >= m.year[0] && item.year <= m.year[1]))
        && (item.mileage == null || (item.mileage >= m.km[0] && item.mileage <= m.km[1]));
      if (inside) market = Math.exp(features(item, m.fill).reduce((s, f, k) => s + f * m.coef[k], 0));
    }
    if (market == null) market = median(sim.map((o) => o.price));
    item.market_price = Math.round(market / 1000) * 1000;
    item.discount = (market - item.price) / market;
  }
  listings.sort((x, y) => (x.discount == null) - (y.discount == null) || (y.discount || 0) - (x.discount || 0));
  return listings;
}

export function dedupe(listings) {
  const seen = new Map(); const out = [];
  for (const i of listings) {
    const key = [i.year, i.mileage, i.price];
    const k = key.join("|");
    if (!key.includes(null) && !key.includes(undefined) && seen.has(k)) {
      seen.get(k).notes.push(`также на ${i.source === "avito" ? "Авито" : "Авто.ру"}`);
      continue;
    }
    if (!key.includes(null) && !key.includes(undefined)) seen.set(k, i);
    out.push(i);
  }
  return out;
}
