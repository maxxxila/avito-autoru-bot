"""Авито: страница выдачи /{регион}/avtomobili/{марка}/{модель}.

Разметка Авито меняется. Основной способ: карточки с data-marker="item".
Запасной: JSON, который страница кладёт в window.__initialData__.
Год фильтруем у себя (на Авито он зашит в закодированную часть адреса).
"""
from __future__ import annotations

import json
import re
from urllib.parse import unquote

from selectolax.lexbor import LexborHTMLParser as HTMLParser

from .condition import detect
from .http import fetcher, page_summary
from .models import Listing, Query
from .query import REGIONS
from .util import digits, dig, generic_cards, mileage_from_text, walk, year_from_text

BASE = "https://www.avito.ru"


def build_url(q: Query) -> tuple[str, dict]:
    region = REGIONS.get(q.region, ("all", ""))[0]
    url = f"{BASE}/{region}/avtomobili/{q.brand}/{q.model}"
    params = {"pmin": q.price_from, "pmax": q.price_to, "s": 104}  # s=104: сначала новые
    return url, params


def _text(node, selector: str) -> str:
    found = node.css_first(selector)
    return found.text(separator=" ", strip=True) if found else ""


def parse_html(html: str) -> list[Listing]:
    tree = HTMLParser(html)
    out: list[Listing] = []
    for card in tree.css('[data-marker="item"]'):
        title_node = card.css_first('[data-marker="item-title"]')
        if not title_node:
            continue
        href = title_node.attributes.get("href") or ""
        if not href:
            a = title_node.css_first("a") or card.css_first("a[href]")
            href = a.attributes.get("href", "") if a else ""
        title = title_node.text(separator=" ", strip=True) or (title_node.attributes.get("title") or "")
        price_meta = card.css_first('meta[itemprop="price"]')
        price = digits(price_meta.attributes.get("content")) if price_meta else digits(_text(card, '[data-marker="item-price"]'))
        params = _text(card, '[data-marker="item-specific-params"]')
        desc_meta = card.css_first('meta[itemprop="description"]')
        description = (desc_meta.attributes.get("content") or "") if desc_meta else _text(card, '[class*="descriptionStep"]')
        city = _text(card, '[data-marker="item-address"]') or _text(card, '[class*="geo-root"]')
        url_id = re.search(r"_(\d{6,})(?:[/?#]|$)", href)
        item_id = (url_id.group(1) if url_id else None) or card.attributes.get("data-item-id") or href
        if not description:
            # описания в карточке может не быть: берём весь текст карточки без заголовка
            description = card.text(separator=" ", strip=True).replace(title, " ")
        out.append(_finish(Listing(
            source="avito", id=str(item_id), url=href if href.startswith("http") else BASE + href,
            title=title, price=price, city=city or None, description=description, params=params,
        )))
    if not out:
        out = parse_initial_data(html)
    return out


def parse_initial_data(html: str) -> list[Listing]:
    m = re.search(r'window\.__initialData__\s*=\s*"(.*?)"\s*;?\s*</script>', html, re.S)
    if not m:
        return []
    try:
        data = json.loads(unquote(m.group(1)))
    except ValueError:
        return []
    out: list[Listing] = []
    seen = set()
    for d in walk(data):
        if "urlPath" not in d or not ("priceDetailed" in d or "price" in d) or "title" not in d:
            continue
        item_id = str(d.get("id") or d["urlPath"])
        if item_id in seen:
            continue
        seen.add(item_id)
        price = dig(d, "priceDetailed", "value")
        if not isinstance(price, int):
            price = digits(str(dig(d, "priceDetailed", "string") or d.get("price") or ""))
        out.append(_finish(Listing(
            source="avito", id=item_id, url=BASE + d["urlPath"], title=str(d.get("title", "")),
            price=price, city=dig(d, "location", "name") or dig(d, "geo", "formattedAddress"),
            description=str(d.get("description") or ""),
        )))
    return out


def _finish(item: Listing) -> Listing:
    blob = f"{item.title} {item.params}"
    item.year = item.year or year_from_text(item.title) or year_from_text(item.params)
    item.mileage = item.mileage or mileage_from_text(blob)
    damaged, painted, notes = detect(f"{item.title}. {item.params}. {item.description}")
    item.damaged, item.painted = damaged, painted
    item.notes.extend(notes)
    return item


ITEM_URL = re.compile(r"/avtomobili/[^/?#]*_(\d{6,})(?:[/?#]|$)")

GEARBOX = {"механика": "MT", "автомат": "AT", "робот": "AMT", "вариатор": "CVT"}


def is_item_page(url: str) -> bool:
    return bool(ITEM_URL.search(url))


def parse_item_page(html: str, url: str) -> Listing:
    """Страница одного объявления: тут видно состояние, владельцев и полное описание."""
    tree = HTMLParser(html)
    m = ITEM_URL.search(url)
    item_id = m.group(1) if m else url

    def first_text(*selectors: str) -> str:
        for sel in selectors:
            node = tree.css_first(sel)
            if node:
                txt = node.attributes.get("content") if node.tag == "meta" else node.text(separator=" ", strip=True)
                if txt:
                    return txt.strip()
        return ""

    title = first_text('[data-marker="item-view/title-info"]', "h1", 'meta[property="og:title"]')
    price = digits(first_text('[data-marker="item-view/item-price"]', 'meta[itemprop="price"]',
                              '[itemprop="price"]')) or None
    price_node = tree.css_first('[itemprop="price"][content]') or tree.css_first('[data-marker="item-view/item-price"][content]')
    if price_node:
        price = digits(price_node.attributes.get("content")) or price
    description = first_text('[data-marker="item-view/item-description"]', '[itemprop="description"]',
                             'meta[property="og:description"]', 'meta[name="description"]')

    # характеристики «Ключ: значение»
    params: dict[str, str] = {}
    containers = tree.css('[data-marker="item-view/item-params"]') or tree.css('[class*="params"]')
    for box in containers:
        for li in box.css("li"):
            text = li.text(separator=" ", strip=True)
            if ":" in text:
                k, v = text.split(":", 1)
                params.setdefault(k.strip().lower(), v.strip())
    for script in tree.css('script[type="application/ld+json"]'):
        try:
            data = json.loads(script.text() or "")
        except ValueError:
            continue
        for d in walk(data):
            if not description and isinstance(d.get("description"), str):
                description = d["description"]
            if not price and isinstance(d.get("price"), (int, float, str)):
                price = digits(str(d["price"]))

    params_line = "; ".join(f"{k}: {v}" for k, v in params.items())
    gearbox = next((code for word, code in GEARBOX.items() if word in params.get("коробка передач", "").lower()), "")
    mod = params.get("модификация", "")
    item = Listing(source="avito", id=str(item_id), url=url.split("#")[0].split("?")[0], title=title,
                   price=price, description=description, params=f"{mod} {gearbox}; {params_line}".strip())
    item.year = digits(params.get("год выпуска")) or year_from_text(title)
    item.mileage = digits(params.get("пробег")) or mileage_from_text(title)
    item.owners = digits(params.get("владельцев по птс"))
    item.checked = True

    state = params.get("состояние", "").lower()
    damaged, painted, notes = detect(description)
    if "не бит" in state:
        damaged = damaged if damaged else False
    elif "бит" in state:
        damaged = True
        notes.append("битая по данным Авито")
    if "дубликат" in params.get("птс", "").lower():
        notes.append("ПТС дубликат")
    if item.owners:
        notes.append(f"владельцев по ПТС: {item.owners}")
    item.damaged, item.painted = damaged, painted
    item.notes.extend(notes)
    return item


def keep(item: Listing, q: Query) -> bool:
    if q.year_from and item.year and item.year < q.year_from:
        return False
    if q.year_to and item.year and item.year > q.year_to:
        return False
    if q.mileage_to and item.mileage and item.mileage > q.mileage_to:
        return False
    if q.price_to and item.price and item.price > q.price_to:
        return False
    if q.price_from and item.price and item.price < q.price_from:
        return False
    if not q.include_damaged and item.damaged:
        return False
    return True


async def search(q: Query, pages: int = 2) -> list[Listing]:
    f = fetcher("Авито", delay=(6.0, 12.0))
    url, params = build_url(q)
    results: list[Listing] = []
    for page in range(1, pages + 1):
        html = await f.get(url, {**params, "p": page if page > 1 else None})
        items = parse_html(html) or generic_cards(html, r"/avtomobili/[^?#]*_(\d{6,})", BASE, "avito")
        if not items:
            if page == 1:
                f.dump("avito_last", html, "не нашёл объявлений на странице (" + page_summary(html) + ").")
            break
        results.extend(i for i in items if keep(i, q))
    return results
