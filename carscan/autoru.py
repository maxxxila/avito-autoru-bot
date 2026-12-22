"""Авто.ру: страница выдачи /{регион}/cars/{марка}/{модель}/used/.

Основной способ: JSON с объявлениями, который страница кладёт в скрипт
(ищем словари с id, hash и price_info). Запасной: HTML-карточки ListingItem.
damage_group=ANY, чтобы битые тоже попали в выдачу.
"""
from __future__ import annotations

import json
import re

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from .condition import detect
from .http import fetcher, page_summary
from .models import Listing, Query
from .query import REGIONS
from .util import digits, dig, generic_cards, mileage_from_text, walk, year_from_text

BASE = "https://auto.ru"


def build_url(q: Query) -> tuple[str, dict]:
    region = REGIONS.get(q.region, ("", "rossiya"))[1]
    url = f"{BASE}/{region}/cars/{q.brand}/{q.model}/used/"
    params = {
        "year_from": q.year_from, "year_to": q.year_to,
        "price_from": q.price_from, "price_to": q.price_to,
        "km_age_to": q.mileage_to,
        "damage_group": "ANY" if q.include_damaged else "NOT_BEATEN",
        "customs_state_group": "DOESNT_MATTER",
        "sort": "cr_date-desc",
    }
    return url, params


def _json_blobs(html: str):
    tree = HTMLParser(html)
    for script in tree.css("script"):
        body = script.text() or ""
        if "price_info" not in body:
            continue
        body = body.strip()
        m = re.search(r"=\s*(\{.*\})\s*;?\s*$", body, re.S)
        raw = body if body.startswith("{") else (m.group(1) if m else None)
        if not raw:
            continue
        try:
            yield json.loads(raw)
        except ValueError:
            continue


def parse_json(html: str) -> list[Listing]:
    out: list[Listing] = []
    seen = set()
    for blob in _json_blobs(html):
        for d in walk(blob):
            if not {"id", "hash", "price_info"} <= d.keys():
                continue
            if d["id"] in seen:
                continue
            seen.add(d["id"])
            mark = dig(d, "vehicle_info", "mark_info", "code", default="") or ""
            model = dig(d, "vehicle_info", "model_info", "code", default="") or ""
            mark_name = dig(d, "vehicle_info", "mark_info", "name", default=mark)
            model_name = dig(d, "vehicle_info", "model_info", "name", default=model)
            tech = dig(d, "vehicle_info", "tech_param", "human_name", default="")
            price = dig(d, "price_info", "RUR") or dig(d, "price_info", "price")
            not_beaten = dig(d, "state", "state_not_beaten")
            description = str(d.get("description") or "")
            item = Listing(
                source="autoru", id=str(d["id"]),
                url=f"{BASE}/cars/used/sale/{mark.lower()}/{model.lower()}/{d['id']}-{d['hash']}/",
                title=" ".join(x for x in (mark_name, model_name, tech) if x),
                price=int(price) if isinstance(price, (int, float)) else digits(str(price or "")),
                year=dig(d, "documents", "year"),
                mileage=dig(d, "state", "mileage"),
                city=dig(d, "seller", "location", "region_info", "name") or dig(d, "seller", "location", "address"),
                description=description,
            )
            dmg, painted, notes = detect(description)
            if not_beaten is False:
                dmg = True
                notes.append("битая по данным Авто.ру")
            elif not_beaten is True and dmg is None:
                dmg = False
            item.damaged, item.painted = dmg, painted
            item.notes.extend(notes)
            out.append(item)
    return out


def parse_html(html: str) -> list[Listing]:
    tree = HTMLParser(html)
    out: list[Listing] = []
    for card in tree.css(".ListingItem"):
        link = card.css_first("a.ListingItemTitle__link") or card.css_first('a[href*="/sale/"]')
        if not link:
            continue
        href = link.attributes.get("href") or ""
        def t(sel: str) -> str:
            n = card.css_first(sel)
            return n.text(separator=" ", strip=True) if n else ""
        title = link.text(strip=True)
        description = t(".ListingItem__description") or t('[class*="description"]')
        m = re.search(r"/(\d+-[0-9a-f]+)/?", href)
        item = Listing(
            source="autoru", id=m.group(1) if m else href, url=href if href.startswith("http") else BASE + href,
            title=title, price=digits(t(".ListingItemPrice__content") or t('[class*="Price"]')),
            year=year_from_text(t(".ListingItem__year")) or year_from_text(title),
            mileage=mileage_from_text(t(".ListingItem__kmAge")) or digits(t(".ListingItem__kmAge")),
            city=t(".MetroListPlace__regionName") or None, description=description,
        )
        item.damaged, item.painted, notes = detect(f"{title}. {description}")
        item.notes.extend(notes)
        out.append(item)
    return out


def parse(html: str) -> list[Listing]:
    return (parse_json(html) or parse_html(html)
            or generic_cards(html, r"/cars/used/sale/[^/]+/[^/]+/(\d+-[0-9a-f]+)", BASE, "autoru"))


async def search(q: Query, pages: int = 2) -> list[Listing]:
    f = fetcher("Авто.ру", delay=(6.0, 12.0))
    url, params = build_url(q)
    results: list[Listing] = []
    for page in range(1, pages + 1):
        html = await f.get(url, {**params, "page": page if page > 1 else None})
        items = parse(html)
        if not items:
            if page == 1:
                f.dump("autoru_last", html, "не нашёл объявлений на странице (" + page_summary(html) + ").")
            break
        results.extend(i for i in items if q.include_damaged or not i.damaged)
    return results
