// Приём страниц от расширения: копим объявления по одной выдаче и пересчитываем рынок.
import { avitoSearch, avitoItem, autoruJson } from "./parse.js";
import { queryFromUrl, isItemPage, keep, rejectReason } from "./links.js";
import { score, dedupe } from "./scoring.js";

const skeyOf = (site, q) => [site, q.region, q.brand, q.model].join("|");
const clone = (x) => JSON.parse(JSON.stringify(x));

export function ingest(sessions, body, last = null) {
  // sessions: сессии пользователя (из хранилища). Вернёт { session, found, kept, item, error }.
  const url = String(body.url || "");
  if (isItemPage(url)) {
    const item = avitoItem(url, body.item || {});
    const sess = sessions.find((s) => s.listings[item.id]);
    if (!sess) return { session: null, found: 1, kept: [item], item };
    const old = sess.listings[item.id];
    item.city ||= old.city; item.price ||= old.price; item.title ||= old.title;
    sess.listings[item.id] = item;
    const kept = score(dedupe(Object.values(clone(sess.listings)).filter((i) => keep(i, sess.query) || i.id === item.id)));
    return { session: sess, found: 1, kept, item };
  }
  const parsed = queryFromUrl(url);
  if (!parsed) return { error: "Это не страница выдачи машин на Авито или Авто.ру. Открой выдачу по марке и модели." };
  const { site, q } = parsed;
  let { had } = parsed;
  // модель на Авито называется не так, как у нас (gle-klass вместо gle), или выдача по тексту:
  // если марка та же, считаем это тем же поиском, что последний в боте
  if (last && site === "avito" && (!q.brand || q.brand === last.brand)
      && (!q.model || q.model === last.model || q.model.split(/[-_]/)[0] === last.model.split(/[-_]/)[0])) {
    q.brand = last.brand; q.model = last.model;
  }
  if (!q.brand || !q.model) return { error: "Не понял, какая это модель. Начни поиск в боте: /new" };
  // Главное — последний поиск в боте по той же модели. Адрес страницы может быть старым
  // (вкладка открыта с прошлого поиска) или без фильтров (Авито теряет их при листании),
  // поэтому фильтры из адреса берём, только если такого поиска в боте нет.
  if (last && last.brand === q.brand && last.model === q.model) {
    for (const k of ["year_from", "year_to", "mileage_to", "price_from", "price_to"]) q[k] = last[k] ?? null;
    q.include_damaged = last.include_damaged !== false;
    had = true;
  }
  const skey = skeyOf(site, q);
  let sess = sessions.find((s) => s.skey === skey);
  if (!sess) sess = { skey, site, query: q, listings: {}, pages: 0 };
  else if (had) sess.query = q;
  const items = site === "avito" ? avitoSearch(body.cards || []) : autoruJson(body.blobs || []);
  let added = 0;
  for (const it of items) {
    const old = sess.listings[it.id];
    if (!old) added += 1; else if (old.checked) continue;
    sess.listings[it.id] = it;
  }
  if (added || !sess.pages) sess.pages += 1; // повторно присланная страница не считается
  const all = Object.values(clone(sess.listings));
  const kept = score(dedupe(all.filter((i) => keep(i, sess.query))));
  const rejected = {};
  for (const i of all) { const r = rejectReason(i, sess.query); if (r) rejected[r] = (rejected[r] || 0) + 1; }
  return { session: sess, found: items.length, added, kept, rejected };
}
