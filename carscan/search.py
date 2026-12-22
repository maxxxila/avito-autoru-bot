"""Поиск по обоим сайтам сразу, склейка дублей, сравнение с рынком."""
from __future__ import annotations

import asyncio
import time
import html
import logging
from dataclasses import dataclass, field

import httpx

from . import autoru, avito
from .http import _FETCHERS, SiteBlocked
from .models import Listing, Query, fmt_rub
from .scoring import dedupe, score

log = logging.getLogger(__name__)


@dataclass
class Result:
    query: Query
    listings: list[Listing]
    problems: list[str] = field(default_factory=list)  # что пошло не так по сайтам
    counts: dict[str, int] = field(default_factory=dict)


async def _run(name: str, coro, problems: list[str]) -> list[Listing]:
    try:
        return await coro
    except SiteBlocked as e:
        problems.append(f"{name}: {e.reason}. Попробуй позже, я не обхожу капчи.")
    except httpx.HTTPError as e:
        problems.append(f"{name}: не открылся ({type(e).__name__}).")
    except Exception as e:  # чтобы один сайт не ронял весь поиск
        log.exception("ошибка на %s", name)
        problems.append(f"{name}: ошибка разбора ({type(e).__name__}). Возможно, сайт поменял разметку.")
    return []


async def run_search(q: Query, pages: int = 2) -> Result:
    problems: list[str] = []
    started = time.time()
    av, au = await asyncio.gather(
        _run("Авито", avito.search(q, pages), problems),
        _run("Авто.ру", autoru.search(q, pages), problems),
    )
    for f in _FETCHERS.values():
        if f.last_dump and f.last_dump[0] >= started:
            problems.append(f"{f.site}: страница открылась, но объявлений я в ней не нашёл. "
                            f"Сохранил её в папку debug ({f.last_dump[1].name}), пришли этот файл, поправлю разбор.")
    listings = score(dedupe(av + au))
    return Result(q, listings, problems, {"avito": len(av), "autoru": len(au)})


def _flags(item: Listing) -> str:
    flags = []
    if item.damaged:
        flags.append("битая")
    elif item.damaged is False:
        flags.append("не битая")
    if item.painted:
        flags.append("крашеная")
    elif item.painted is False:
        flags.append("без окрасов")
    flags += item.notes
    if item.checked:
        flags.append("проверено по объявлению")
    return ", ".join(flags)


def deal_text(item: Listing) -> str:
    if item.discount is None:
        return f"мало похожих для сравнения ({item.comps})"
    pct = abs(item.discount) * 100
    word = "дешевле" if item.discount >= 0 else "дороже"
    return f"на {pct:.0f}% {word} похожих (~{fmt_rub(item.market_price)}, похожих: {item.comps})"


def format_item(i: int | None, item: Listing) -> str:
    site = "Авито" if item.source == "avito" else "Авто.ру"
    parts = [str(item.year or "—")]
    if item.mileage:
        parts.append(f"{item.mileage:,} км".replace(",", " "))
    if item.city:
        parts.append(item.city)
    flags = _flags(item)
    num = f"{i}. " if i else ""
    return (
        f"<b>{num}{fmt_rub(item.price)}</b> · {html.escape(deal_text(item))}\n"
        f"{html.escape(item.title)}\n"
        f"{html.escape(' · '.join(parts))}\n"
        + (f"{html.escape(flags)}\n" if flags else "")
        + f'<a href="{html.escape(item.url, quote=True)}">{site}</a>'
    )


def format_result(res: Result, top: int = 10) -> list[str]:
    head = (f"<b>{html.escape(res.query.describe())}</b>\n"
            f"Объявлений: {sum(res.counts.values())}. Сверху самые выгодные относительно похожих "
            f"(тот же год ±2, похожий пробег и коробка).")
    if any(i.damaged is None and not i.checked for i in res.listings[:top]):
        head += "\nСостояние в выдаче видно не всегда: открой объявление и нажми там «В бота», я уточню."
    msgs = [head]
    if res.problems:
        msgs.append("\n".join("⚠️ " + html.escape(p) for p in res.problems))
    if not res.listings:
        msgs.append("Ничего не нашлось. Попробуй шире: без года или с бóльшей ценой.")
        return msgs
    chunk = []
    for n, item in enumerate(res.listings[:top], 1):
        chunk.append(format_item(n, item))
    # Telegram режет сообщения длиннее 4096 символов, шлём по 5 машин
    for k in range(0, len(chunk), 5):
        msgs.append("\n\n".join(chunk[k:k + 5]))
    return msgs
