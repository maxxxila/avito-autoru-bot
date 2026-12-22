import json

from carscan import autoru, avito
from carscan.condition import detect
from carscan.models import Listing
from carscan.query import parse_query
from carscan.scoring import dedupe, score
from carscan.search import Result, format_result


def test_query_russian():
    q = parse_query("хендай солярис 2017-2020 до 900к пробег до 120 тыс москва")
    assert (q.brand, q.model) == ("hyundai", "solaris")
    assert (q.year_from, q.year_to) == (2017, 2020)
    assert q.price_to == 900_000 and q.mileage_to == 120_000 and q.region == "moskva"


def test_query_latin_mln_spb_no_damaged():
    q = parse_query("Kia Rio 2019 от 700 тыс до 1.1 млн спб без битых")
    assert (q.brand, q.model, q.year_from, q.year_to) == ("kia", "rio", 2019, 2019)
    assert (q.price_from, q.price_to) == (700_000, 1_100_000)
    assert q.region == "sankt-peterburg" and q.include_damaged is False


def test_query_default_region():
    q = parse_query("лада веста")
    assert (q.brand, q.model, q.region) == ("vaz", "vesta", "rossiya")


def test_condition():
    assert detect("Не бит, не крашен, родная краска")[:2] == (False, False)
    assert detect("Машина после ДТП, 2 элемента в окрасе") [:2] == (True, True)
    assert detect("2 элемента в окрасе")[2] == ["в окрасе 2 эл."]
    assert detect("Без ДТП, крашеный бампер")[:2] == (False, True)
    assert detect("Отличное состояние, один владелец")[:2] == (None, None)
    assert detect("ЛКП не родная краска на двери")[1] is True


def _l(i, price, year=2018, km=90_000, dmg=False):
    return Listing(source="avito", id=str(i), url="u", title="t", price=price, year=year, mileage=km, damaged=dmg)


def test_score_sorts_cheapest_first_and_ignores_damaged_comps():
    items = [_l(1, 1_000_000), _l(2, 1_050_000), _l(3, 950_000), _l(4, 1_000_000), _l(5, 700_000, dmg=True), _l(6, 800_000)]
    out = score(items)
    assert out[0].id == "5" and out[0].market_price == 1_000_000
    assert round(out[0].discount, 2) == 0.30
    assert out[1].id == "6"


def test_dedupe():
    a = _l(1, 900_000); b = _l(2, 900_000); b.source = "autoru"
    out = dedupe([a, b])
    assert len(out) == 1 and "также на Авто.ру" in out[0].notes


AVITO_HTML = """
<div data-marker="item" data-item-id="111">
  <a data-marker="item-title" href="/moskva/avtomobili/hyundai_solaris_2018_111" title="Hyundai Solaris 1.6 AT, 2018, 98 000 км">Hyundai Solaris 1.6 AT, 2018, 98 000 км</a>
  <meta itemprop="price" content="850000">
  <p data-marker="item-specific-params">98 000 км, 1.6 AT (123 л.с.), седан, передний, бензин</p>
  <meta itemprop="description" content="Не бит, один элемент в окрасе">
  <div data-marker="item-address">Москва</div>
</div>
<div data-marker="item" data-item-id="222">
  <a data-marker="item-title" href="/moskva/avtomobili/hyundai_solaris_2015_222">Hyundai Solaris 1.4 MT, 2015, 160 000 км</a>
  <meta itemprop="price" content="600000">
  <p data-marker="item-specific-params">Битый, 160 000 км</p>
</div>
"""


def test_avito_parse_and_filter():
    items = avito.parse_html(AVITO_HTML)
    assert [i.id for i in items] == ["111", "222"]
    a = items[0]
    assert (a.price, a.year, a.mileage, a.city) == (850_000, 2018, 98_000, "Москва")
    assert (a.damaged, a.painted) == (False, True)
    assert a.url == "https://www.avito.ru/moskva/avtomobili/hyundai_solaris_2018_111"
    assert items[1].damaged is True
    q = parse_query("hyundai solaris 2017-2020")
    assert [i.id for i in items if avito.keep(i, q)] == ["111"]


def test_autoru_parse_json():
    state = {"listing": {"offers": [{
        "id": "1120000000", "hash": "ab12cd", "price_info": {"RUR": 910000},
        "documents": {"year": 2019}, "state": {"mileage": 70000, "state_not_beaten": False},
        "vehicle_info": {"mark_info": {"code": "HYUNDAI", "name": "Hyundai"},
                          "model_info": {"code": "SOLARIS", "name": "Solaris"},
                          "tech_param": {"human_name": "1.6 AT (123 л.с.)"}},
        "seller": {"location": {"region_info": {"name": "Москва"}}},
        "description": "Родная краска",
    }]}}
    html = f'<script id="initial-state" type="application/json">{json.dumps(state)}</script>'
    items = autoru.parse(html)
    assert len(items) == 1
    i = items[0]
    assert i.url == "https://auto.ru/cars/used/sale/hyundai/solaris/1120000000-ab12cd/"
    assert (i.price, i.year, i.mileage, i.damaged, i.painted) == (910_000, 2019, 70_000, True, False)


def test_urls():
    q = parse_query("хендай солярис 2017-2020 до 900к москва")
    assert avito.build_url(q)[0] == "https://www.avito.ru/moskva/avtomobili/hyundai/solaris"
    url, params = autoru.build_url(q)
    assert url == "https://auto.ru/moskva/cars/hyundai/solaris/used/"
    assert params["damage_group"] == "ANY" and params["price_to"] == 900_000


def test_format_fits_telegram():
    items = score([_l(i, 900_000 + i * 10_000) for i in range(12)])
    msgs = format_result(Result(parse_query("kia rio"), items, ["Авито: тест"], {"avito": 12}))
    assert all(len(m) < 4096 for m in msgs)
    assert "Авито: тест" in msgs[1]
