from __future__ import annotations

import re
from typing import Any, Iterator


def walk(obj: Any) -> Iterator[dict]:
    """Обойти вложенный JSON и выдать все словари."""
    stack = [obj]
    while stack:
        cur = stack.pop()
        if isinstance(cur, dict):
            yield cur
            stack.extend(cur.values())
        elif isinstance(cur, list):
            stack.extend(cur)


def dig(obj: Any, *path: str, default: Any = None) -> Any:
    for key in path:
        if not isinstance(obj, dict) or key not in obj:
            return default
        obj = obj[key]
    return obj


def digits(text: str | None) -> int | None:
    if not text:
        return None
    d = re.sub(r"\D", "", text)
    return int(d) if d else None


def year_from_text(text: str) -> int | None:
    m = re.search(r"(?<!\d)((?:19[89]|20[0-4])\d)(?!\d)", text)
    return int(m.group(1)) if m else None


def mileage_from_text(text: str) -> int | None:
    m = re.search(r"(?<![\d\s\u00a0\u202f])(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d+)\s*км", text) \
        or re.search(r"(?<!\d)(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d+)\s*км", text)
    return digits(m.group(1)) if m else None


PRICE_RE = re.compile(r"(?<!\d)(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{4,})\s*₽")


def generic_cards(html: str, href_re: str, base: str, source: str):
    """Запасной разбор, если сайт поменял классы: ищем ссылки на объявления
    и поднимаемся к ближайшему блоку, где есть цена в рублях."""
    from selectolax.lexbor import LexborHTMLParser

    from .condition import detect
    from .models import Listing

    tree = LexborHTMLParser(html)
    pattern = re.compile(href_re)
    out, seen = [], set()
    for a in tree.css("a[href]"):
        href = a.attributes.get("href") or ""
        m = pattern.search(href)
        if not m or m.group(1) in seen:
            continue
        node, text = a, ""
        for _ in range(8):
            node = node.parent
            if node is None:
                break
            text = node.text(separator=" ", strip=True)
            if PRICE_RE.search(text):
                break
        pm = PRICE_RE.search(text or "")
        if not pm:
            continue
        seen.add(m.group(1))
        title = a.text(separator=" ", strip=True) or a.attributes.get("title") or ""
        item = Listing(source=source, id=m.group(1), url=href if href.startswith("http") else base + href,
                       title=title, price=digits(pm.group(1)), year=year_from_text(title) or year_from_text(text),
                       mileage=mileage_from_text(text), description=text[:600])
        item.damaged, item.painted, notes = detect(text)
        item.notes.extend(notes)
        out.append(item)
    return out
