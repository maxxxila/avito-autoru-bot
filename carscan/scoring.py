"""Сравнение с рынком с учётом года, пробега, коробки и объёма двигателя.

1. По не битым машинам из выдачи строим простую модель цены:
   log(цена) ≈ a + b·год + c·пробег + d·автомат + e·объём.
   Она говорит, сколько обычно стоит машина с такими же годом, пробегом и мотором.
2. Похожими считаем машины: год ±2, пробег от 0.65 до 1.5 от нашего, та же коробка.
   Если похожих меньше MIN_COMPS, процент не показываем: «мало похожих».
3. Если данных для модели мало (меньше MIN_FOR_MODEL машин), берём медиану похожих.
"""
from __future__ import annotations

import math
from statistics import median

from .models import Listing

MIN_COMPS = 3
MIN_FOR_MODEL = 10


def _similar(target: Listing, other: Listing) -> bool:
    if other is target or other.price is None or other.damaged:
        return False
    if target.year and other.year and abs(target.year - other.year) > 2:
        return False
    if target.mileage and other.mileage:
        ratio = other.mileage / max(target.mileage, 1)
        if not 0.65 <= ratio <= 1.5:
            # для почти новых машин сравниваем по абсолютной разнице
            if abs(other.mileage - target.mileage) > 25_000:
                return False
    if target.automatic is not None and other.automatic is not None and target.automatic != other.automatic:
        return False
    return True


def _features(item: Listing, fill: dict) -> list[float]:
    year = item.year or fill["year"]
    km = item.mileage if item.mileage is not None else fill["km"]
    auto = item.automatic if item.automatic is not None else fill["auto"]
    eng = item.engine or fill["eng"]
    return [1.0, year - 2000, km / 100_000, 1.0 if auto else 0.0, eng]


def _solve(rows: list[list[float]], ys: list[float], ridge: float = 1e-3) -> list[float] | None:
    """Наименьшие квадраты через нормальные уравнения (без numpy)."""
    n = len(rows[0])
    a = [[sum(r[i] * r[j] for r in rows) + (ridge if i == j and i else 0.0) for j in range(n)] for i in range(n)]
    b = [sum(r[i] * y for r, y in zip(rows, ys)) for i in range(n)]
    for col in range(n):
        piv = max(range(col, n), key=lambda r: abs(a[r][col]))
        if abs(a[piv][col]) < 1e-12:
            return None
        a[col], a[piv] = a[piv], a[col]
        b[col], b[piv] = b[piv], b[col]
        for r in range(n):
            if r != col:
                f = a[r][col] / a[col][col]
                a[r] = [x - f * y for x, y in zip(a[r], a[col])]
                b[r] -= f * b[col]
    return [b[i] / a[i][i] for i in range(n)]


def _model(clean: list[Listing]):
    if len(clean) < MIN_FOR_MODEL:
        return None
    years = [i.year for i in clean if i.year]
    kms = [i.mileage for i in clean if i.mileage is not None]
    engs = [i.engine for i in clean if i.engine]
    autos = [i.automatic for i in clean if i.automatic is not None]
    if len(years) < MIN_FOR_MODEL or len(kms) < MIN_FOR_MODEL:
        return None
    fill = {"year": median(years), "km": median(kms), "eng": median(engs) if engs else 1.6,
            "auto": (sum(autos) / len(autos) >= 0.5) if autos else True}
    rows = [_features(i, fill) for i in clean]
    coef = _solve(rows, [math.log(i.price) for i in clean])
    if not coef:
        return None
    span = {"year": (min(years), max(years)), "km": (min(kms), max(kms))}
    return coef, fill, span


def score(listings: list[Listing]) -> list[Listing]:
    clean = [i for i in listings if i.price and not i.damaged]
    model = _model(clean)
    for item in listings:
        item.market_price = item.discount = None
        item.comps = 0
        if not item.price:
            continue
        similar = [o for o in listings if _similar(item, o)]
        item.comps = len(similar)
        if item.comps < MIN_COMPS:
            continue
        market = None
        if model:
            coef, fill, span = model
            inside = ((not item.year or span["year"][0] <= item.year <= span["year"][1])
                      and (item.mileage is None or span["km"][0] <= item.mileage <= span["km"][1]))
            if inside:
                market = math.exp(sum(c * f for c, f in zip(coef, _features(item, fill))))
        if market is None:
            market = median(o.price for o in similar)
        item.market_price = int(round(market, -3))
        item.discount = (market - item.price) / market
    listings.sort(key=lambda x: (x.discount is None, -(x.discount or 0)))
    return listings


def dedupe(listings: list[Listing]) -> list[Listing]:
    """Одна и та же машина часто висит на обоих сайтах. Склеиваем по году, пробегу и цене."""
    seen: dict[tuple, Listing] = {}
    out = []
    for item in listings:
        key = (item.year, item.mileage, item.price)
        if None not in key and key in seen:
            seen[key].notes.append(f"также на {'Авито' if item.source == 'avito' else 'Авто.ру'}")
            continue
        if None not in key:
            seen[key] = item
        out.append(item)
    return out
