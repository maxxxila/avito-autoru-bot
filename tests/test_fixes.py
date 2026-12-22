import asyncio

import httpx
import pytest

from carscan import autoru, avito
from carscan.http import Fetcher, SiteBlocked
from carscan.query import parse_query


@pytest.mark.parametrize("text,years", [
    ("хендай солярис с 2017 по 2020 до 900к", (2017, 2020)),
    ("hyundai solaris 2017г-2020г до 900к", (2017, 2020)),
    ("хендай солярис от 2017 до 2020 до 900к", (2017, 2020)),
    ("хендай солярис 2017 2020 до 900000", (2017, 2020)),
    ("skoda octavia с 2016 до 1.2 млн", (2016, None)),
    ("лада веста до 2021 до 1 млн", (None, 2021)),
    ("kia rio 2019 до 2000к", (2019, 2019)),
])
def test_year_forms(text, years):
    q = parse_query(text)
    assert (q.year_from, q.year_to) == years
    assert q.price_to and q.price_to >= 900_000


def _fetcher(handler):
    f = Fetcher("Тест", delay=(0, 0))
    f._client = httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=True)
    return f


def test_429_blocks_and_cooldown():
    calls = []
    def handler(req):
        calls.append(req.url)
        return httpx.Response(429)
    f = _fetcher(handler)
    with pytest.raises(SiteBlocked, match="429"):
        asyncio.run(f.get("https://example.test/a"))
    with pytest.raises(SiteBlocked, match="Пропускаю"):
        asyncio.run(f.get("https://example.test/a"))
    assert len(calls) == 1  # во время паузы сайт не трогаем


def test_captcha_redirect_detected():
    def handler(req):
        if "showcaptcha" in req.url.path:
            return httpx.Response(200, text="<html>captcha</html>")
        return httpx.Response(302, headers={"Location": "https://example.test/tmgrdfrend/showcaptchafast?d=1"})
    f = _fetcher(handler)
    with pytest.raises(SiteBlocked, match="капчу"):
        asyncio.run(f.get("https://example.test/list"))


def test_generic_fallbacks():
    au = """<div class="NewCard"><a href="https://auto.ru/cars/used/sale/hyundai/solaris/1125-ab12/">Hyundai Solaris 1.6 AT</a>
            <span>2019</span><span>65 000 км</span><span>1 050 000 ₽</span><p>2 элемента в окрасе</p></div>"""
    items = autoru.parse(au)
    assert len(items) == 1 and items[0].price == 1_050_000 and items[0].year == 2019
    assert items[0].mileage == 65_000 and items[0].painted is True
    av = """<div><a href="/moskva/avtomobili/hyundai_solaris_2018_4012345678">Hyundai Solaris, 2018</a>
            <p>890 000 ₽</p><p>110 000 км, битый</p></div>"""
    items = avito.parse_html(av) or __import__("carscan.util", fromlist=["x"]).generic_cards(
        av, r"/avtomobili/[^?#]*_(\d{6,})", avito.BASE, "avito")
    assert items and items[0].price == 890_000 and items[0].damaged is True


@pytest.mark.parametrize("text,region", [
    ("hyundai solaris до 900к пробег до 120 тыс челябинск", "chelyabinsk"),
    ("kia rio в челябинске", "chelyabinsk"),
    ("лада веста по екатеринбургу до 1 млн", "ekaterinburg"),
    ("toyota camry 2018 нижний новгород", "nizhniy_novgorod"),
    ("kia rio", "rossiya"),
])
def test_cities(text, region):
    assert parse_query(text).region == region


def test_unknown_city_reported():
    q = parse_query("kia rio урюпинск")
    assert q.region == "rossiya" and q.unknown == ["урюпинск"]
