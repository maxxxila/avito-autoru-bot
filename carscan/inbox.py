"""Приём страниц выдачи, которые ты сам открыл в браузере.

Расширение по кнопке присылает HTML открытой страницы. Здесь мы его разбираем,
копим объявления по одной выдаче (одна и та же марка, модель и регион) и
пересчитываем сравнение с рынком по всем присланным страницам.
Сами мы на сайты не ходим.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from urllib.parse import parse_qs, urlencode, urlparse

from . import autoru, avito
from .models import Listing, Query
from .query import REGIONS
from .scoring import dedupe, score
from .util import generic_cards

SESSION_TTL = 2 * 60 * 60  # выдача «живёт» 2 часа с последней страницы

_REGION_BY_AVITO = {v[0]: k for k, v in REGIONS.items()}
_REGION_BY_AUTORU = {v[1]: k for k, v in REGIONS.items()}


def filters_fragment(q: Query) -> str:
    """Фильтры, которых нет в адресе сайта, кладём после #: сайт их не видит, расширение передаёт нам."""
    data = {"carscan": 1, "yf": q.year_from, "yt": q.year_to, "km": q.mileage_to,
            "pf": q.price_from, "pt": q.price_to, "dmg": int(q.include_damaged)}
    return urlencode({k: v for k, v in data.items() if v is not None})


def search_links(q: Query) -> dict[str, str]:
    av_url, av_params = avito.build_url(q)
    au_url, au_params = autoru.build_url(q)
    frag = filters_fragment(q)

    def full(url: str, params: dict) -> str:
        qs = urlencode({k: v for k, v in params.items() if v is not None})
        return f"{url}?{qs}#{frag}" if qs else f"{url}#{frag}"

    return {"avito": full(av_url, av_params), "autoru": full(au_url, au_params)}


def query_from_url(url: str) -> tuple[str, Query, bool] | None:
    if avito.is_item_page(url):
        return None
    """Понять по адресу страницы, что это за выдача. Вернёт (сайт, запрос, были ли фильтры)."""
    u = urlparse(url)
    parts = [p for p in u.path.split("/") if p and p not in ("s_probegom", "novyy", "used_cars")]
    host = u.hostname or ""
    if host.endswith("avito.ru") and len(parts) >= 4 and parts[1] == "avtomobili":
        site, region = "avito", _REGION_BY_AVITO.get(parts[0], parts[0])
        brand, model = parts[2], parts[3]
    elif host.endswith("auto.ru") and len(parts) >= 4 and parts[1] == "cars":
        site, region = "autoru", _REGION_BY_AUTORU.get(parts[0], parts[0])
        brand, model = parts[2], parts[3]
        if model in ("used", "all", "new"):
            return None
    else:
        return None
    q = Query(brand=brand.lower(), model=model.split("-")[0].lower() if site == "avito" and "-AS" in model else model.lower(),
              region=region)
    frag = parse_qs(u.fragment)
    had = "carscan" in frag

    def num(key: str) -> int | None:
        v = frag.get(key, [None])[0]
        return int(v) if v and v.isdigit() else None

    q.year_from, q.year_to, q.mileage_to = num("yf"), num("yt"), num("km")
    q.price_from, q.price_to = num("pf"), num("pt")
    if frag.get("dmg", ["1"])[0] == "0":
        q.include_damaged = False
    if site == "autoru":
        qs = parse_qs(u.query)
        for attr, key in (("year_from", "year_from"), ("year_to", "year_to"), ("mileage_to", "km_age_to"),
                          ("price_from", "price_from"), ("price_to", "price_to")):
            v = qs.get(key, [None])[0]
            if v and v.isdigit() and getattr(q, attr) is None:
                setattr(q, attr, int(v))
    return site, q, had


@dataclass
class Session:
    site: str
    query: Query
    listings: dict[str, Listing] = field(default_factory=dict)
    pages: int = 0
    updated: float = field(default_factory=time.time)


_SESSIONS: dict[tuple, Session] = {}


def _key(site: str, q: Query) -> tuple:
    return (site, q.region, q.brand, q.model)


def parse_page(site: str, html: str) -> list[Listing]:
    if site == "avito":
        return avito.parse_html(html) or generic_cards(html, r"/avtomobili/[^?#]*_(\d{6,})", avito.BASE, "avito")
    return autoru.parse(html)


@dataclass
class IngestResult:
    session: Session
    found_on_page: int
    new: int
    kept: list[Listing]
    item: Listing | None = None   # если прислали страницу одного объявления


def _ingest_item(url: str, html: str) -> IngestResult:
    item = avito.parse_item_page(html, url)
    # находим выдачу, где уже есть это объявление, и обновляем его там
    sess = next((s for s in sorted(_SESSIONS.values(), key=lambda s: -s.updated) if item.id in s.listings), None)
    if sess is None:
        m = re.search(r"avito\.ru/([^/]+)/avtomobili/([a-z0-9-]+)_([a-z0-9-]+)_", url)
        q = Query(brand=m.group(2) if m else "?", model=m.group(3) if m else "?",
                  region=_REGION_BY_AVITO.get(m.group(1), m.group(1)) if m else "rossiya")
        sess = Session("avito", q)
        return IngestResult(sess, 1, 1, [item], item)
    old = sess.listings[item.id]
    item.city = item.city or old.city
    item.price = item.price or old.price
    item.title = item.title or old.title
    sess.listings[item.id] = item
    sess.updated = time.time()
    kept = score(dedupe([i for i in sess.listings.values() if avito.keep(i, sess.query) or i.id == item.id]))
    return IngestResult(sess, 1, 0, kept, item)


def ingest(url: str, html: str) -> IngestResult:
    if avito.is_item_page(url):
        return _ingest_item(url, html)
    parsed = query_from_url(url)
    if not parsed:
        raise ValueError("Это не страница выдачи машин на Авито или Авто.ру. Открой выдачу по марке и модели.")
    site, q, had_filters = parsed
    now = time.time()
    for k in [k for k, s in _SESSIONS.items() if now - s.updated > SESSION_TTL]:
        del _SESSIONS[k]
    key = _key(site, q)
    sess = _SESSIONS.get(key)
    if sess is None:
        sess = _SESSIONS[key] = Session(site, q)
    elif had_filters:
        sess.query = q  # пришли свежие фильтры от бота, берём их
    sess.updated = now
    sess.pages += 1

    items = parse_page(site, html)
    new = 0
    for item in items:
        old = sess.listings.get(item.id)
        if old is None:
            new += 1
        elif old.checked:
            continue  # уже уточнили по странице объявления, не затираем
        sess.listings[item.id] = item
    kept = score(dedupe([i for i in sess.listings.values() if avito.keep(i, sess.query)]))
    return IngestResult(sess, len(items), new, kept)


def reset() -> None:
    _SESSIONS.clear()
