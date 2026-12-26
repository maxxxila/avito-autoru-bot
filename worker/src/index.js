// Telegram-бот «Тачки ниже рынка» на Cloudflare Workers.
// /tg      вебхук Telegram (проверяется секрет в заголовке)
// /ingest  страницы от расширения (проверяется личный ключ пользователя)
// /setup   после деплоя ставит вебхук, описание и меню (проверяется секрет)
import { Store } from "./store.js";
import * as dialog from "./dialog.js";
import { searchLinks } from "./links.js";
import { ingest } from "./ingest.js";
import { formatItem, formatResult, esc, describe } from "./format.js";
import { PRIVACY_HTML } from "./privacy.js";
import * as texts from "./texts.js";

export { Store };

const TOP = 10;
const MAX_BODY = 3 * 1024 * 1024;

// Секрет вебхука выводим из токена бота, чтобы не заводить отдельный секрет.
// Деплой из GitHub считает его так же: sha256("<токен>:carscan-webhook"), первые 48 символов.
async function webhookSecret(env) {
  if (env.WEBHOOK_SECRET) return env.WEBHOOK_SECRET;
  const data = new TextEncoder().encode(`${env.BOT_TOKEN}:carscan-webhook`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return [...hash].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}

function store(env) { return env.STORE.get(env.STORE.idFromName("main")); }

async function tg(env, method, payload) {
  const r = await fetch(`${env.TG_API || "https://api.telegram.org"}/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
  return r.json().catch(() => ({}));
}
const send = (env, chatId, text, extra = {}) =>
  tg(env, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra });

// Доступ. Если задан ADMIN_ID, бот закрыт: пускает админа, людей из списка /allow и из ALLOWED_USER_IDS.
// Без ADMIN_ID и с пустым ALLOWED_USER_IDS бот открыт для всех.
const isAdmin = (env, id) => !!env.ADMIN_ID && String(env.ADMIN_ID) === String(id);
async function allowed(env, user) {
  const list = (env.ALLOWED_USER_IDS || "").split(/[\s,;]+/).filter(Boolean).map((x) => x.replace(/^@/, "").toLowerCase());
  const uname = (user.username || "").toLowerCase();
  if (!env.ADMIN_ID && !list.length) return true;
  if (isAdmin(env, user.id)) return true;
  if (list.includes(String(user.id)) || (uname && list.includes(uname))) return true;
  return env.ADMIN_ID ? store(env).isAllowed(user.user_id ?? user.id, uname || null) : false;
}

const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ") || (u.username ? `@${u.username}` : String(u.id));

async function denyAccess(env, user, chatId) {
  await send(env, chatId, `Бот закрыт. Отправь свой id владельцу бота, чтобы он тебя добавил:\n<code>${user.id}</code>${env.SUPPORT_EMAIL ? `\n\nВопросы: /support` : ""}`);
  if (env.ADMIN_ID && (await store(env).firstAsk(user.id))) {
    await send(env, env.ADMIN_ID, `Просит доступ: <b>${esc(fullName(user))}</b>${user.username ? ` (@${esc(user.username)})` : ""}\nДобавить: <code>/allow ${user.id}</code>`);
  }
}

async function adminCommand(env, st, chatId, cmd, arg) {
  const entry = (arg || "").trim().replace(/^@/, "").toLowerCase();
  if (cmd === "/users") {
    const rows = await st.allowList();
    if (!rows.length) return send(env, chatId, "В списке пока никого. Добавить: <code>/allow id</code> или <code>/allow @username</code>");
    return send(env, chatId, "<b>Доступ есть у:</b>\n" + rows.map((r) =>
      `• ${esc(r.name || (r.username ? "@" + r.username : r.entry))}${r.username && r.name ? ` (@${esc(r.username)})` : ""} · <code>${esc(r.entry)}</code>`).join("\n")
      + "\n\nУбрать: <code>/deny id</code>");
  }
  if (!entry || !/^(\d{3,15}|[a-z0-9_]{4,32})$/.test(entry)) {
    return send(env, chatId, `Напиши так: <code>${cmd} 123456789</code> или <code>${cmd} @username</code>`);
  }
  if (cmd === "/allow") {
    await st.allowAdd(entry);
    // в личке id чата равен id человека: если он уже писал боту, сообщим ему сам
    if (/^\d+$/.test(entry)) await send(env, entry, "Доступ открыт 🎉 Жми /start");
    return send(env, chatId, `Добавил <code>${esc(entry)}</code>. Теперь ему можно в бота.`);
  }
  await st.allowRemove(entry);
  return send(env, chatId, `Убрал <code>${esc(entry)}</code>. Его ключ для расширения больше не работает.`);
}

function keyboard(field) {
  if (field === "damaged") return { inline_keyboard: [[{ text: "Показывать", callback_data: "dmg:1" }, { text: "Без битых", callback_data: "dmg:0" }]] };
  if (field === "model") return undefined;
  return { inline_keyboard: [[{ text: "Любой", callback_data: "skip" }, { text: "Искать сразу", callback_data: "go" }]] };
}

// Под вопросом пишем, что бот понял: «Год? → 2017–2020». Так ответы кнопками тоже видно.
async function confirmAnswer(env, chatId, state, label) {
  if (!state.msg) return;
  await tg(env, "editMessageText", { chat_id: chatId, message_id: state.msg, parse_mode: "HTML",
    text: `${dialog.questionTitle(state.field)} → <b>${esc(label ?? dialog.answerLabel(state.q, state.field))}</b>`,
    reply_markup: { inline_keyboard: [] } });
}

async function askNext(env, st, userId, chatId, state) {
  const todo = dialog.missingFields(state.q, state.given || []);
  if (!todo.length) {
    await st.setDialog(userId, null);
    return finish(env, st, userId, chatId, state.q);
  }
  state.field = todo[0];
  const sent = await send(env, chatId, dialog.QUESTIONS[state.field], { reply_markup: keyboard(state.field) });
  state.msg = sent?.result?.message_id ?? null;
  await st.setDialog(userId, state);
  return sent;
}

async function finish(env, st, userId, chatId, q) {
  // новый поиск начинается с чистого листа и запоминает фильтры
  await st.clearSessions(userId);
  await st.setLast(userId, q);
  const note = q.unknown?.length ? `\n<i>не понял: ${esc(q.unknown.join(" "))}</i>` : "";
  const l = searchLinks(q);
  return send(env, chatId,
    `🔎 <b>${esc(describe(q))}</b>${note}\n\nОткрой выдачу и жми синюю кнопку «В бота». Чем больше страниц, тем точнее сравнение.`,
    { reply_markup: { inline_keyboard: [[{ text: "Выдача Авито", url: l.avito }, { text: "Авто.ру (бета)", url: l.autoru }]] } });
}

async function onMessage(env, msg, origin) {
  const user = msg.from; const chatId = msg.chat.id; const text = (msg.text || "").trim();
  if (!user || !text) return;
  const st = store(env);
  const cmd = text.startsWith("/") ? text.split(/[\s@]/)[0].toLowerCase() : null;
  if (cmd === "/id") return send(env, chatId, `Твой Telegram id: <code>${user.id}</code>`);
  if (cmd === "/support") return env.SUPPORT_EMAIL ? send(env, chatId, texts.supportText(env.SUPPORT_EMAIL)) : send(env, chatId, "Поддержка пока не настроена.");
  if (!(await allowed(env, user))) return denyAccess(env, user, chatId);
  await st.touchUser(user.id, chatId, user.username || null, fullName(user));
  if (["/allow", "/deny", "/users"].includes(cmd)) {
    if (!isAdmin(env, user.id)) return send(env, chatId, "Это команда владельца бота.");
    return adminCommand(env, st, chatId, cmd, text.split(/\s+/)[1]);
  }
  if (cmd === "/debug") {
    // что бот прочитал из последних присланных объявлений: помогает понять, почему фильтр не сработал
    const sess = (await st.getSessions(user.id))[0];
    if (!sess) return send(env, chatId, "Пока нет присланных страниц. Открой выдачу и нажми «В бота».");
    const rows = Object.values(sess.listings).slice(-5).map((i) =>
      `• ${esc((i.title || "").slice(0, 60))}\n  год ${i.year ?? "?"} · пробег ${i.mileage ?? "?"} · цена ${i.price ?? "?"} · ${i.damaged ? "битая" : "не битая"}\n  <i>${esc((i.params || "").slice(0, 120))}</i>`);
    return send(env, chatId, `<b>${esc(describe(sess.query))}</b>\nФильтры: ${esc(JSON.stringify({ год: [sess.query.year_from, sess.query.year_to], цена: [sess.query.price_from, sess.query.price_to], пробег: sess.query.mileage_to, битые: sess.query.include_damaged }))}\n\n${rows.join("\n")}`);
  }
  if (cmd === "/start" || cmd === "/help") {
    await st.setDialog(user.id, null);
    return send(env, chatId, texts.WELCOME, env.SUPPORT_EMAIL
      ? { reply_markup: { inline_keyboard: [[{ text: "💬 Поддержка", callback_data: "support" }]] } } : {});
  }
  if (cmd === "/key" || cmd === "/newkey") {
    const key = cmd === "/newkey" ? await st.resetKey(user.id) : await st.ensureKey(user.id);
    return send(env, chatId, "Ключ для расширения:\n"
      + `<code>${key}</code>\n\nНажми на значок расширения «Тачки ниже рынка» в браузере, вставь ключ и нажми «Сохранить».\nНет расширения? <a href="${texts.STORE_URL}">Установить</a>\n\n`
      + `Ключ личный, никому не отправляй. Новый ключ: /newkey`);
  }
  if (cmd === "/new" || cmd === "/cancel") {
    await st.setDialog(user.id, { field: "model", given: [] });
    return send(env, chatId, dialog.QUESTIONS.model);
  }
  if (cmd) return send(env, chatId, "Не знаю такой команды. /help");

  const u = await st.getUser(user.id);
  const state = u?.dialog;
  if (state?.field && state.field !== "model" && state.q) {
    const err = dialog.applyAnswer(state.q, state.field, text);
    if (err) return send(env, chatId, err);
    await confirmAnswer(env, chatId, state);
    state.given = [...(state.given || []), state.field];
    return askNext(env, st, user.id, chatId, state);
  }
  const prefix = state?.field === "model" && state.brand ? `${state.brand} ` : "";
  const { q, err, brand } = dialog.start(prefix + text);
  if (err && brand) {
    const mq = dialog.modelQuestion(brand);
    const sent = await send(env, chatId, mq.text, mq.keyboard ? { reply_markup: mq.keyboard } : {});
    await st.setDialog(user.id, { field: "model", brand, given: [], msg: sent?.result?.message_id ?? null });
    return sent;
  }
  if (err) {
    await st.setDialog(user.id, { field: "model", given: [] });
    return send(env, chatId, esc(err));
  }
  if (prefix && state.msg) {
    await tg(env, "editMessageText", { chat_id: chatId, message_id: state.msg, parse_mode: "HTML",
      text: `Модель? → <b>${esc(describe(q).split(" · ")[0])}</b>`, reply_markup: { inline_keyboard: [] } });
  }
  return askNext(env, st, user.id, chatId, { q, given: [] });
}

async function onCallback(env, cb) {
  const user = cb.from; const chatId = cb.message?.chat?.id;
  await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  if (cb.data === "support" && chatId && env.SUPPORT_EMAIL) return send(env, chatId, texts.supportText(env.SUPPORT_EMAIL));
  if (!chatId || !(await allowed(env, user))) return;
  const st = store(env);
  const u = await st.getUser(user.id);
  const state = u?.dialog;
  // кнопка с моделью после «Mercedes»
  if (cb.data.startsWith("model:") && state?.field === "model" && state.brand && state.msg === cb.message.message_id) {
    const { q } = dialog.start(`${state.brand} ${cb.data.slice(6)}`);
    if (!q) return;
    await tg(env, "editMessageText", { chat_id: chatId, message_id: state.msg, parse_mode: "HTML",
      text: `Модель? → <b>${esc(describe(q).split(" · ")[0])}</b>`, reply_markup: { inline_keyboard: [] } });
    return askNext(env, st, user.id, chatId, { q, given: [] });
  }
  // кнопка от старого вопроса: просто убираем её
  if (!state?.q || !state.field || (state.msg && state.msg !== cb.message.message_id)) {
    return tg(env, "editMessageReplyMarkup", { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
  }
  state.msg = cb.message.message_id;
  if (cb.data === "go") {
    await confirmAnswer(env, chatId, state, "искать сразу");
    await st.setDialog(user.id, null);
    return finish(env, st, user.id, chatId, state.q);
  }
  if (cb.data === "dmg:0" || cb.data === "dmg:1") state.q.include_damaged = cb.data === "dmg:1";
  await confirmAnswer(env, chatId, state);
  state.given = [...(state.given || []), state.field];
  return askNext(env, st, user.id, chatId, state);
}

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });

async function onIngest(request, env) {
  const origin = request.headers.get("Origin") || "";
  if (origin && !/^(chrome|moz)-extension:\/\//.test(origin)) return json({ ok: false, error: "запрещено" }, 403);
  const st = store(env);
  const user = await st.userByKey(request.headers.get("X-Carscan-Key") || "");
  if (!user) return json({ ok: false, error: "Неверный ключ. Возьми ключ у бота командой /key" }, 401);
  if (!(await allowed(env, { id: user.user_id, username: user.username }))) return json({ ok: false, error: "Нет доступа к боту" }, 403);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: "Слишком большая страница" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: "пустой запрос" }, 400); }
  const sessions = await st.getSessions(user.user_id);
  const r = ingest(sessions, body, await st.getLast(user.user_id));
  if (r.error) return json({ ok: false, error: r.error }, 400);
  const chatId = user.chat_id;
  if (r.item) {
    const item = r.kept.find((i) => i.id === r.item.id) || r.item;
    let text = formatItem(null, item);
    if (item.damaged == null && item.painted == null) text += "\n<i>Про ДТП и окрасы в объявлении ни слова, спроси продавца.</i>";
    if (!r.session) text += "\n<i>Сравнить не с чем: сначала пришли выдачу по этой модели.</i>";
    else await st.saveSession(user.user_id, r.session);
    await send(env, chatId, text);
    return json({ ok: true, found: 1, total: r.session ? Object.keys(r.session.listings).length : 1, item: true });
  }
  await st.saveSession(user.user_id, r.session);
  const total = Object.keys(r.session.listings).length;
  if (!r.found) {
    await send(env, chatId, "На присланной странице не нашёл объявлений. Возможно, сайт поменял разметку: напиши разработчику бота.");
    return json({ ok: true, found: 0, total });
  }
  const msgs = formatResult(r.session.query, r.kept, total, TOP, r.rejected, r.session.pages);
  // одна подборка = одно сообщение внизу чата: шлём свежую и удаляем прошлую
  let last = null;
  for (const t of msgs) last = await send(env, chatId, t);
  if (r.session.msg) await tg(env, "deleteMessage", { chat_id: chatId, message_id: r.session.msg });
  if (msgs.length === 1 && last?.result?.message_id) await st.setSessionMsg(user.user_id, r.session.skey, last.result.message_id);
  return json({ ok: true, found: r.found, total, added: r.added });
}

async function setupBot(env, origin) {
  const secret = await webhookSecret(env);
  const results = {
    webhook: await tg(env, "setWebhook", { url: `${origin}/tg`, secret_token: secret, allowed_updates: ["message", "callback_query"], drop_pending_updates: false }),
    description: await tg(env, "setMyDescription", { description: texts.DESCRIPTION }),
    short: await tg(env, "setMyShortDescription", { short_description: texts.SHORT_DESCRIPTION }),
    commands: await tg(env, "setMyCommands", { commands: [...texts.COMMANDS, ...(env.SUPPORT_EMAIL ? [texts.SUPPORT_COMMAND] : [])].map(([command, description]) => ({ command, description })) }),
  };
  return { ok: Object.values(results).every((r) => r.ok), results: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.ok ? "ok" : v.description || "ошибка"])) };
}

async function onSetup(request, env) {
  const secret = await webhookSecret(env);
  if (!env.BOT_TOKEN || request.headers.get("X-Admin") !== secret) return json({ ok: false }, 403);
  return json(await setupBot(env, new URL(request.url).origin));
}

// После каждого деплоя при первом открытии адреса бота ставим вебхук, описание и меню.
// Адрес вебхука всегда свой же, так что чужой вызов ничего не сломает.
async function autoSetup(env, origin) {
  if (!env.BOT_TOKEN) return { ok: false, note: "Нет секрета BOT_TOKEN: добавь его в настройках воркера (Variables and Secrets)." };
  const version = env.CF_VERSION_METADATA?.id || "dev";
  const st = store(env);
  if (!(await st.claimSetup(version))) return { ok: true, note: "уже настроено" };
  let r;
  try { r = await setupBot(env, origin); } catch (e) { r = { ok: false, note: `Telegram не ответил (${e.message})` }; }
  if (!r.ok) await st.forgetSetup();
  return r;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/tg") {
      if (!env.BOT_TOKEN || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== (await webhookSecret(env))) {
        return new Response("forbidden", { status: 403 });
      }
      const update = await request.json().catch(() => ({}));
      if (await store(env).seenUpdate(update.update_id)) return new Response("ok"); // повтор от Telegram
      const work = update.message ? onMessage(env, update.message, url.origin)
        : update.callback_query ? onCallback(env, update.callback_query) : null;
      if (work) ctx.waitUntil(work.catch((e) => console.error("update failed", e)));
      // после нового деплоя обновим описание и меню при первом же сообщении
      ctx.waitUntil(autoSetup(env, url.origin).catch((e) => console.error("setup failed", e)));
      return new Response("ok");
    }
    if (request.method === "POST" && url.pathname === "/ingest") return onIngest(request, env);
    if (request.method === "POST" && url.pathname === "/setup") return onSetup(request, env);
    if (url.pathname === "/privacy") {
      return new Response(PRIVACY_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    if (url.pathname === "/") {
      const r = await autoSetup(env, url.origin);
      const text = r.ok ? `Тачки ниже рынка: бот работает.\nАдрес для расширения: ${url.origin}`
        : `Бот не настроен: ${r.note || JSON.stringify(r.results)}`;
      return new Response(text, { status: r.ok ? 200 : 500, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    return new Response("not found", { status: 404 });
  },
};
