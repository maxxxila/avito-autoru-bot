import math
import random

from carscan.models import Listing
from carscan.scoring import score


def _car(i, year, km, auto=True, eng=1.6, price=None, dmg=False):
    t = f"Hyundai Solaris {eng} {'AT' if auto else 'MT'}, {year}, {km} км"
    if price is None:
        price = int(1_500_000 * math.exp(-0.09 * (2024 - year)) * math.exp(-0.12 * km / 100_000) * (1.07 if auto else 1))
    return Listing(source="avito", id=str(i), url="u", title=t, price=price, year=year, mileage=km, damaged=dmg)


def _market(seed=1):
    rnd = random.Random(seed)
    cars = []
    for i in range(48):
        year = rnd.randint(2014, 2022)
        km = max(10_000, int((2025 - year) * 17_000 * rnd.uniform(0.7, 1.3)))
        c = _car(i, year, km, auto=rnd.random() < 0.7)
        c.price = int(c.price * rnd.uniform(0.93, 1.07))
        cars.append(c)
    return cars


def test_high_mileage_outlier_gets_no_percent():
    cars = _market()
    odd = _car(900, 2011, 424_107, auto=False, eng=1.4, price=350_000)
    odd2 = _car(901, 2015, 470_000, auto=False, eng=1.4, price=299_900)
    out = score(cars + [odd, odd2])
    for o in (odd, odd2):
        assert o.discount is None and o.comps < 3
    assert out[-1].discount is None  # такие уходят вниз списка


def test_real_bargain_found_and_market_is_close():
    cars = _market()
    fair = _car(0, 2019, 100_000, auto=True)
    bargain = _car(950, 2019, 100_000, auto=True, price=int(fair.price * 0.8))
    out = score(cars + [bargain])
    assert out[0].id == "950"
    assert 0.12 < bargain.discount < 0.28
    assert abs(bargain.market_price - fair.price) / fair.price < 0.1
