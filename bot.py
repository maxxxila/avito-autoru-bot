"""Telegram-бот: пишешь «hyundai solaris 2017-2020 до 900к москва», получаешь ссылку на выдачу.
Открываешь её в своём браузере, жмёшь кнопку расширения «В бота», и бот присылает подборку.

Бот сам на сайты не ходит (они блокируют автоматические запросы). Страницы открываешь ты,
расширение передаёт боту только то, что открыто у тебя, и только по нажатию кнопки.
"""
from __future__ import annotations

import asyncio
import html
import json
import logging
import os
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import Command
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import BotCommand, CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from aiohttp import web
from dotenv import load_dotenv

from carscan import dialog, texts, updater
from carscan.inbox import ingest, search_links
from carscan.search import Result, format_item, format_result, run_search

load_dotenv()
log = logging.getLogger("bot")

TOKEN = os.getenv("BOT_TOKEN", "")
PAGES = int(os.getenv("PAGES_PER_SITE", "2"))
TOP = int(os.getenv("TOP_RESULTS", "10"))
PORT = int(os.getenv("INBOX_PORT", "8765"))
DIRECT_FETCH = os.getenv("DIRECT_FETCH", "0") == "1"  # старый режим: бот сам ходит на сайты
STATE_FILE = Path(__file__).resolve().parent / "data" / "state.json"
UPDATE_EVERY = int(os.getenv("UPDATE_CHECK_MINUTES", "15")) * 60  # 0 = не проверять самому


def _parse_allowed(raw: str) -> tuple[set[int], set[str]]:
    """Принимаем и числовые id, и @username через запятую."""
    ids, names = set(), set()
    for part in raw.replace(";", ",").replace(" ", ",").split(","):
        part = part.strip()
        if not part:
            continue
        if part.lstrip("-").isdigit():
            ids.add(int(part))
        else:
            names.add(part.lstrip("@").lower())
    return ids, names


ALLOWED_IDS, ALLOWED_NAMES = _parse_allowed(os.getenv("ALLOWED_USER_IDS", ""))

HELP = texts.WELCOME

dp = Dispatcher()
_busy = asyncio.Lock()


def _load_state() -> dict:
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save_state(**changes) -> None:
    state = _load_state()
    state.update(changes)
    STATE_FILE.parent.mkdir(exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")


def _save_chat(chat_id: int) -> None:
    _save_state(chat_id=chat_id)


def allowed(msg: Message) -> bool:
    if not ALLOWED_IDS and not ALLOWED_NAMES:
        return True
    user = msg.from_user
    if user is None:
        return False
    return user.id in ALLOWED_IDS or (user.username or "").lower() in ALLOWED_NAMES


@dp.message(Command("id"))
async def my_id(msg: Message) -> None:
    await msg.answer(f"Твой Telegram id: <code>{msg.from_user.id}</code>. "
                     f"Впиши это число в ALLOWED_USER_IDS в файле .env.")


@dp.message(Command("start", "help"))
async def start(msg: Message) -> None:
    if not allowed(msg):
        await msg.answer(f"Нет доступа. Твой id: {msg.from_user.id}")
        return
    _save_chat(msg.chat.id)
    await msg.answer(HELP)


class Setup(StatesGroup):
    filling = State()


def _kb(field: str) -> InlineKeyboardMarkup:
    if field == "damaged":
        rows = [[InlineKeyboardButton(text="Показывать", callback_data="dmg:1"),
                 InlineKeyboardButton(text="Без битых", callback_data="dmg:0")]]
    elif field == "model":
        rows = []
    else:
        rows = [[InlineKeyboardButton(text="Любой", callback_data="skip"),
                 InlineKeyboardButton(text="Искать сразу", callback_data="go")]]
    return InlineKeyboardMarkup(inline_keyboard=rows)


async def _ask_next(msg: Message, state: FSMContext) -> None:
    data = await state.get_data()
    q = dialog.from_dict(data["q"])
    todo = dialog.missing_fields(q, set(data.get("given", [])))
    if not todo:
        await state.clear()
        await _finish(msg, q)
        return
    field = todo[0]
    await state.update_data(field=field)
    await msg.answer(dialog.QUESTIONS[field], reply_markup=_kb(field))


async def _finish(msg: Message, q) -> None:
    note = ""
    if q.unknown:
        note = f"\nНе понял: «{html.escape(' '.join(q.unknown))}»."
    if DIRECT_FETCH:
        if _busy.locked():
            await msg.answer("Уже ищу по прошлому запросу, подожди, пожалуйста.")
            return
        async with _busy:
            await msg.answer(f"Ищу: {html.escape(q.describe())}. Это займёт пару минут.{note}")
            res = await run_search(q, pages=PAGES)
            for text in format_result(res, top=TOP):
                await msg.answer(text, disable_web_page_preview=True)
        return
    links = search_links(q)
    await msg.answer(
        f"<b>{html.escape(q.describe())}</b>{note}\n\n"
        f'Открой <a href="{html.escape(links["avito"], quote=True)}">выдачу Авито</a> и нажми «В бота». '
        f"Больше страниц = точнее сравнение.\n"
        f'Авто.ру (пробно): <a href="{html.escape(links["autoru"], quote=True)}">выдача</a>',
        disable_web_page_preview=True,
    )


# ---------- обновления ----------

_stop = asyncio.Event()
EXIT_CODE = 0


async def _apply_update(bot: Bot, info: dict) -> None:
    global EXIT_CODE
    text = "Обновляюсь, через минуту вернусь.\n" + "\n".join("• " + html.escape(x) for x in info["subjects"])
    after = "Обновился, всё работает."
    if info["extension"]:
        after += " Расширение тоже поменялось: на chrome://extensions нажми у него ⟳."
    chat_id = _load_state().get("chat_id")
    if chat_id:
        await bot.send_message(chat_id, text)
    _save_state(after_update=after)
    EXIT_CODE = updater.RESTART_CODE
    _stop.set()


async def _update_loop(bot: Bot) -> None:
    if not UPDATE_EVERY or not updater.available():
        return
    while not _stop.is_set():
        await asyncio.sleep(UPDATE_EVERY)
        if _busy.locked():
            continue
        info = await updater.check()
        if info:
            await _apply_update(bot, info)
            return


@dp.message(Command("update"))
async def update_cmd(msg: Message) -> None:
    if not allowed(msg):
        return
    if not updater.available():
        await msg.answer("Автообновление работает, только если бот скачан через git clone (см. README).")
        return
    info = await updater.check()
    if not info:
        await msg.answer("Обновлений нет, у тебя последняя версия.")
        return
    await _apply_update(msg.bot, info)


@dp.message(Command("new", "cancel"))
async def new_search(msg: Message, state: FSMContext) -> None:
    await state.clear()
    await msg.answer(dialog.QUESTIONS["model"])


@dp.message(Setup.filling, F.text & ~F.text.startswith("/"))
async def on_answer(msg: Message, state: FSMContext) -> None:
    data = await state.get_data()
    field = data.get("field")
    if field == "model":
        q, err = dialog.start(msg.text)
        if err:
            await msg.answer(err)
            return
        await state.update_data(q=dialog.to_dict(q), given=[])
        await _ask_next(msg, state)
        return
    q = dialog.from_dict(data["q"])
    err = dialog.apply_answer(q, field, msg.text)
    if err:
        await msg.answer(err, reply_markup=_kb(field))
        return
    await state.update_data(q=dialog.to_dict(q), given=data.get("given", []) + [field])
    await _ask_next(msg, state)


@dp.callback_query(Setup.filling)
async def on_button(cb: CallbackQuery, state: FSMContext) -> None:
    data = await state.get_data()
    field = data.get("field")
    q = dialog.from_dict(data["q"])
    await cb.answer()
    if cb.message:
        await cb.message.edit_reply_markup(reply_markup=None)
    if cb.data == "go":
        await state.clear()
        await _finish(cb.message, q)
        return
    if cb.data in ("dmg:0", "dmg:1"):
        q.include_damaged = cb.data == "dmg:1"
    await state.update_data(q=dialog.to_dict(q), given=data.get("given", []) + [field])
    await _ask_next(cb.message, state)


@dp.message(F.text & ~F.text.startswith("/"))
async def on_query(msg: Message, state: FSMContext) -> None:
    if not allowed(msg):
        await msg.answer(f"Нет доступа. Твой id: {msg.from_user.id}")
        return
    _save_chat(msg.chat.id)
    q, err = dialog.start(msg.text)
    await state.set_state(Setup.filling)
    if err:
        await state.update_data(field="model")
        await msg.answer(err)
        return
    await state.update_data(q=dialog.to_dict(q), given=[])
    await _ask_next(msg, state)


# ---------- приём страниц от расширения ----------

def make_app(bot: Bot) -> web.Application:
    app = web.Application(client_max_size=40 * 1024 * 1024)

    async def handle(request: web.Request) -> web.Response:
        origin = request.headers.get("Origin", "")
        # принимаем только от расширения браузера, не от сайтов
        if origin and not origin.startswith(("chrome-extension://", "moz-extension://")):
            return web.json_response({"error": "запрещено"}, status=403)
        if request.headers.get("X-Carscan") != "1":
            return web.json_response({"error": "запрещено"}, status=403)
        try:
            data = await request.json()
            url, page = str(data["url"]), str(data["html"])
        except (ValueError, KeyError):
            return web.json_response({"ok": False, "error": "пустой запрос"}, status=400)
        chat_id = _load_state().get("chat_id")
        if not chat_id:
            return web.json_response({"ok": False, "error": "Сначала напиши боту /start в Telegram"}, status=409)
        try:
            res = ingest(url, page)
        except ValueError as e:
            return web.json_response({"ok": False, "error": str(e)}, status=400)
        sess = res.session
        site = "Авито" if sess.site == "avito" else "Авто.ру"
        if res.item is not None:
            item = next((i for i in res.kept if i.id == res.item.id), res.item)
            text = format_item(None, item)
            if item.damaged is None and item.painted is None:
                text += "\nВ объявлении про ДТП и окрасы ничего не сказано, спроси продавца."
            if len(res.kept) == 1:
                text += "\nЭтой машины нет в присланной выдаче, поэтому сравнить с рынком не с чем."
            await bot.send_message(chat_id, text, disable_web_page_preview=True)
            return web.json_response({"ok": True, "found": 1, "total": len(sess.listings), "item": True})
        if res.found_on_page == 0:
            path = Path(__file__).resolve().parent / "debug"
            path.mkdir(exist_ok=True)
            (path / f"{sess.site}_page.html").write_text(page, encoding="utf-8")
            await bot.send_message(chat_id, f"{site}: на присланной странице не нашёл объявлений. "
                                            f"Сохранил её в debug/{sess.site}_page.html, пришли файл, поправлю разбор.")
            return web.json_response({"ok": True, "found": 0, "total": len(sess.listings)})
        result = Result(sess.query, res.kept, [], {sess.site: len(sess.listings)})
        msgs = format_result(result, top=TOP)
        msgs[0] += (f"\nСтраниц прислано: {sess.pages}, новых объявлений с этой: {res.new}, "
                    f"после фильтров осталось {len(res.kept)}.")
        for text in msgs:
            await bot.send_message(chat_id, text, disable_web_page_preview=True)
        return web.json_response({"ok": True, "found": res.found_on_page, "total": len(sess.listings)})

    app.router.add_post("/ingest", handle)
    return app


async def _setup_profile(bot: Bot) -> None:
    """Описание, короткое описание и меню команд ставим сами. Аватарку и картинку меняют в @BotFather."""
    try:
        await bot.set_my_description(texts.DESCRIPTION)
        await bot.set_my_short_description(texts.SHORT_DESCRIPTION)
        await bot.set_my_commands([BotCommand(command=c, description=d) for c, d in texts.COMMANDS])
    except Exception as e:  # не критично, бот работает и без этого
        log.warning("Не получилось обновить описание бота: %s", e)


async def main() -> None:
    logging.basicConfig(level=logging.INFO)
    if not TOKEN:
        raise SystemExit("Нет BOT_TOKEN. Скопируй .env.example в .env и впиши токен от @BotFather.")
    if ALLOWED_NAMES:
        log.warning("В ALLOWED_USER_IDS есть @имена %s. Так работает, но надёжнее числовой id: напиши боту /id.",
                    ", ".join(sorted(ALLOWED_NAMES)))
    if not ALLOWED_IDS and not ALLOWED_NAMES:
        log.warning("ALLOWED_USER_IDS пустой: ботом может пользоваться любой, кто его найдёт.")
    bot = Bot(TOKEN, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    runner = web.AppRunner(make_app(bot))
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", PORT).start()  # только этот ПК, снаружи недоступно
    log.info("Жду страницы от расширения на http://127.0.0.1:%s", PORT)
    await _setup_profile(bot)
    note = _load_state().get("after_update")
    if note and _load_state().get("chat_id"):
        _save_state(after_update=None)
        await bot.send_message(_load_state()["chat_id"], note)
    polling = asyncio.create_task(dp.start_polling(bot, handle_signals=False))
    checker = asyncio.create_task(_update_loop(bot))
    stopper = asyncio.create_task(_stop.wait())
    try:
        await asyncio.wait({polling, stopper}, return_when=asyncio.FIRST_COMPLETED)
    finally:
        if not polling.done():
            try:
                await dp.stop_polling()
            except RuntimeError:
                pass
        for t in (checker, stopper, polling):
            t.cancel()
        await runner.cleanup()
        await bot.session.close()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
    raise SystemExit(EXIT_CODE)
