"""Короткий диалог настройки поиска: бот спрашивает только то, чего не было в первом сообщении."""
from __future__ import annotations

import re
from dataclasses import asdict

from .models import Query
from .query import QueryError, parse_query

SKIP_WORDS = {"-", "—", "любой", "любая", "любые", "не важно", "неважно", "нет", "пропустить", "пропуск", "все", "всё"}

# поле -> вопрос (пример ответа в скобках)
QUESTIONS: dict[str, str] = {
    "model": "Какая машина? (hyundai solaris)",
    "year": "Год? (2017-2020, от 2018, 2019)",
    "price": "Бюджет? (до 900к, от 700 тыс до 1.2 млн)",
    "mileage": "Пробег до? (120 тыс)",
    "region": "Город? (москва, спб, челябинск)",
    "damaged": "Битые показывать? (да / нет)",
}
ORDER = ["year", "price", "mileage", "region", "damaged"]


def missing_fields(q: Query, given: set[str]) -> list[str]:
    """Какие поля ещё спросить. given: поля, которые человек уже назвал или пропустил."""
    have = {
        "year": q.year_from is not None or q.year_to is not None,
        "price": q.price_from is not None or q.price_to is not None,
        "mileage": q.mileage_to is not None,
        "region": q.region != "rossiya",
        "damaged": not q.include_damaged,
    }
    return [f for f in ORDER if not have[f] and f not in given]


def start(text: str) -> tuple[Query | None, str | None]:
    """Первое сообщение. Вернёт (запрос, ошибка)."""
    try:
        return parse_query(text), None
    except QueryError as e:
        return None, str(e)


def to_dict(q: Query) -> dict:
    return asdict(q)


def from_dict(d: dict) -> Query:
    return Query(**d)


def apply_answer(q: Query, field: str, text: str) -> str | None:
    """Применить ответ на вопрос. Вернёт текст ошибки или None, если всё понятно."""
    t = text.strip().lower().replace("ё", "е")
    if field == "damaged":
        # «нет» здесь значит «не показывать», а не «пропустить вопрос»
        if t in ("-", "—", "любые", "все", "всё", "не важно", "неважно", "пропустить"):
            q.include_damaged = True
            return None
        if re.search(r"\b(нет|без|не надо|не показ|убери|скрой|только целые|no)\b|^н$", t):
            q.include_damaged = False
            return None
        if re.search(r"\b(да|показ|покажи|можно|ок|ага|yes)\w*|^д$", t):
            q.include_damaged = True
            return None
        return "Не понял. Битые показывать? (да / нет)"
    if t in SKIP_WORDS:
        return None
    probe = None
    try:
        if field == "year":
            probe = parse_query(f"zz zz {t if any(w in t for w in ('от', 'до', 'с ', 'по')) else t}")
            if probe.year_from is None and probe.year_to is None:
                return "Не понял год. Пример: 2017-2020 или от 2018"
            q.year_from, q.year_to = probe.year_from, probe.year_to
        elif field == "price":
            line = t if ("до" in t or "от" in t) else f"до {t}"
            probe = parse_query(f"zz zz {line}")
            if probe.price_from is None and probe.price_to is None:
                return "Не понял цену. Пример: до 900к"
            if probe.price_to and probe.price_to < 10_000:   # «900» скорее всего тысячи
                probe.price_to *= 1000
            q.price_from, q.price_to = probe.price_from, probe.price_to
        elif field == "mileage":
            line = t if "пробег" in t else f"пробег {t if t.startswith('до') else 'до ' + t}"
            probe = parse_query(f"zz zz {line}")
            if probe.mileage_to is None:
                return "Не понял пробег. Пример: 120 тыс"
            if probe.mileage_to < 1000:                      # «120» скорее всего тысячи км
                probe.mileage_to *= 1000
            q.mileage_to = probe.mileage_to
        elif field == "region":
            probe = parse_query(f"zz zz {t}")
            if probe.region == "rossiya" and probe.unknown:
                return "Не знаю такой город. Напиши иначе (екб, спб) или «-» для всей России"
            q.region = probe.region
    except QueryError:
        return "Не понял. " + QUESTIONS[field]
    return None
