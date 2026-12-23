// Хранилище на Durable Object с SQLite (есть в бесплатном тарифе, создаётся само при деплое).
import { DurableObject } from "cloudflare:workers";

const SESSION_TTL = 2 * 60 * 60 * 1000; // выдача «живёт» 2 часа с последней страницы
const MAX_LISTINGS = 600;

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY, chat_id INTEGER, api_key TEXT UNIQUE, dialog TEXT, updated INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (
      user_id INTEGER, skey TEXT, site TEXT, query TEXT, listings TEXT, pages INTEGER, updated INTEGER,
      PRIMARY KEY (user_id, skey))`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)");
    // сообщение с подборкой, которое бот обновляет при каждой новой странице
    try { this.sql.exec("ALTER TABLE sessions ADD COLUMN msg INTEGER"); } catch { /* колонка уже есть */ }
    try { this.sql.exec("ALTER TABLE users ADD COLUMN username TEXT"); } catch { /* уже есть */ }
    try { this.sql.exec("ALTER TABLE users ADD COLUMN name TEXT"); } catch { /* уже есть */ }
    // список доступа: id или имя пользователя без @, в нижнем регистре
    this.sql.exec("CREATE TABLE IF NOT EXISTS allow (entry TEXT PRIMARY KEY, added INTEGER)");
  }

  // true, если этот вызов «забрал» настройку для данной версии (чтобы не ставить вебхук дважды)
  claimSetup(version) {
    const row = this.sql.exec("SELECT v FROM meta WHERE k = 'setup_version'").toArray()[0];
    if (row && row.v === version) return false;
    this.sql.exec("INSERT INTO meta (k, v) VALUES ('setup_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", version);
    return true;
  }

  // true, если это обновление Telegram уже обрабатывали (Telegram может прислать его повторно)
  seenUpdate(updateId) {
    if (!Number.isInteger(updateId)) return false;
    const row = this.sql.exec("SELECT v FROM meta WHERE k = 'last_update'").toArray()[0];
    if (row && Number(row.v) >= updateId) return true;
    this.sql.exec("INSERT INTO meta (k, v) VALUES ('last_update', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(updateId));
    return false;
  }

  forgetSetup() {
    this.sql.exec("DELETE FROM meta WHERE k = 'setup_version'");
  }

  getUser(userId) {
    const row = this.sql.exec("SELECT * FROM users WHERE user_id = ?", userId).toArray()[0];
    return row ? { ...row, dialog: row.dialog ? JSON.parse(row.dialog) : null } : null;
  }

  touchUser(userId, chatId, username = null, name = null) {
    this.sql.exec(`INSERT INTO users (user_id, chat_id, updated, username, name) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET chat_id = excluded.chat_id, updated = excluded.updated,
      username = excluded.username, name = excluded.name`, userId, chatId, Date.now(), username ? username.toLowerCase() : null, name);
  }

  isAllowed(userId, username) {
    const keys = [String(userId), ...(username ? [username.toLowerCase()] : [])];
    return keys.some((k) => this.sql.exec("SELECT 1 FROM allow WHERE entry = ?", k).toArray().length > 0);
  }

  allowAdd(entry) {
    this.sql.exec("INSERT INTO allow (entry, added) VALUES (?, ?) ON CONFLICT(entry) DO NOTHING", entry, Date.now());
  }

  // убираем доступ и гасим ключ, чтобы расширение тоже перестало работать
  allowRemove(entry) {
    this.sql.exec("DELETE FROM allow WHERE entry = ?", entry);
    const u = /^\d+$/.test(entry)
      ? this.sql.exec("SELECT user_id FROM users WHERE user_id = ?", +entry).toArray()[0]
      : this.sql.exec("SELECT user_id FROM users WHERE username = ?", entry).toArray()[0];
    if (u) {
      this.sql.exec("DELETE FROM allow WHERE entry = ?", String(u.user_id));
      this.sql.exec("UPDATE users SET api_key = NULL WHERE user_id = ?", u.user_id);
    }
  }

  allowList() {
    const rows = this.sql.exec("SELECT entry FROM allow ORDER BY added").toArray();
    return rows.map(({ entry }) => {
      const u = /^\d+$/.test(entry) ? this.sql.exec("SELECT username, name FROM users WHERE user_id = ?", +entry).toArray()[0]
        : this.sql.exec("SELECT user_id, name FROM users WHERE username = ?", entry).toArray()[0];
      return { entry, ...(u || {}) };
    });
  }

  // один раз сообщаем админу о новом человеке
  firstAsk(userId) {
    const k = `asked:${userId}`;
    if (this.sql.exec("SELECT 1 FROM meta WHERE k = ?", k).toArray().length) return false;
    this.sql.exec("INSERT INTO meta (k, v) VALUES (?, '1')", k);
    return true;
  }

  setDialog(userId, dialog) {
    this.sql.exec("UPDATE users SET dialog = ? WHERE user_id = ?", dialog ? JSON.stringify(dialog) : null, userId);
  }

  ensureKey(userId) {
    const u = this.getUser(userId);
    if (u?.api_key) return u.api_key;
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    const key = btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" }[c]));
    this.sql.exec("UPDATE users SET api_key = ? WHERE user_id = ?", key, userId);
    return key;
  }

  resetKey(userId) {
    this.sql.exec("UPDATE users SET api_key = NULL WHERE user_id = ?", userId);
    return this.ensureKey(userId);
  }

  userByKey(key) {
    if (!key || key.length < 16) return null;
    return this.sql.exec("SELECT user_id, chat_id, username FROM users WHERE api_key = ?", key).toArray()[0] || null;
  }

  // последний поиск, который бот выдал ссылкой: его фильтры применяются, если сайт потерял их из адреса
  setLast(userId, q) {
    this.sql.exec("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", `last:${userId}`, JSON.stringify(q));
  }

  getLast(userId) {
    const row = this.sql.exec("SELECT v FROM meta WHERE k = ?", `last:${userId}`).toArray()[0];
    return row ? JSON.parse(row.v) : null;
  }

  clearSessions(userId) {
    this.sql.exec("DELETE FROM sessions WHERE user_id = ?", userId);
  }

  getSessions(userId) {
    const now = Date.now();
    this.sql.exec("DELETE FROM sessions WHERE updated < ?", now - SESSION_TTL);
    return this.sql.exec("SELECT * FROM sessions WHERE user_id = ? ORDER BY updated DESC", userId).toArray()
      .map((r) => ({ ...r, query: JSON.parse(r.query), listings: JSON.parse(r.listings) }));
  }

  setSessionMsg(userId, skey, msg) {
    this.sql.exec("UPDATE sessions SET msg = ? WHERE user_id = ? AND skey = ?", msg, userId, skey);
  }

  saveSession(userId, s) {
    const listings = Object.fromEntries(Object.entries(s.listings).slice(-MAX_LISTINGS));
    this.sql.exec(`INSERT INTO sessions (user_id, skey, site, query, listings, pages, updated) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, skey) DO UPDATE SET site = excluded.site, query = excluded.query, listings = excluded.listings,
      pages = excluded.pages, updated = excluded.updated`,
      userId, s.skey, s.site, JSON.stringify(s.query), JSON.stringify(listings), s.pages, Date.now());
  }
}
