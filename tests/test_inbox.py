import asyncio

from aiohttp.test_utils import TestClient, TestServer

import bot as botmod
from carscan import inbox
from carscan.query import parse_query


def _card(i, price, year, km, extra=""):
    return (f'<div data-marker="item" data-item-id="40000{i}">'
            f'<a data-marker="item-title" href="/chelyabinsk/avtomobili/hyundai_solaris_{year}_40000{i}">'
            f'Hyundai Solaris 1.6 AT, {year}, {km:,} км</a>'.replace(",", " ", 1) +
            f'<meta itemprop="price" content="{price}">'
            f'<p data-marker="item-specific-params">{km} км {extra}</p></div>')


PAGE1 = "".join(_card(100 + n, 800_000 + n * 10_000, 2018, 90_000) for n in range(5)) + _card(199, 600_000, 2018, 95_000, "битый")
PAGE2 = "".join(_card(200 + n, 820_000 + n * 10_000, 2018, 92_000) for n in range(4)) + _card(299, 700_000, 2014, 200_000)


class FakeBot:
    def __init__(self):
        self.sent = []

    async def send_message(self, chat_id, text, **kw):
        self.sent.append((chat_id, text))


def test_links_carry_filters():
    links = inbox.search_links(parse_query("хендай солярис 2017-2020 до 900к челябинск"))
    site, q, had = inbox.query_from_url(links["avito"])
    assert site == "avito" and had and (q.year_from, q.year_to, q.price_to, q.region) == (2017, 2020, 900_000, "chelyabinsk")


def test_ingest_accumulates_pages_and_filters(tmp_path, monkeypatch):
    inbox.reset()
    url = inbox.search_links(parse_query("hyundai solaris 2017-2020 челябинск"))["avito"]
    r1 = inbox.ingest(url, PAGE1)
    assert r1.found_on_page == 6 and r1.new == 6
    r2 = inbox.ingest("https://www.avito.ru/chelyabinsk/avtomobili/hyundai/solaris?p=2", PAGE2)
    assert len(r2.session.listings) == 11
    assert all(i.year != 2014 for i in r2.kept)          # фильтр года сохранился со страницы 1
    assert r2.kept[0].id == "40000199" and r2.kept[0].damaged  # битая дешевле всех, но с пометкой


def test_server(tmp_path, monkeypatch):
    inbox.reset()
    monkeypatch.setattr(botmod, "STATE_FILE", tmp_path / "state.json")
    fake = FakeBot()

    async def run():
        client = TestClient(TestServer(botmod.make_app(fake)))
        await client.start_server()
        try:
            url = inbox.search_links(parse_query("hyundai solaris челябинск"))["avito"]
            body = {"url": url, "html": PAGE1}
            r = await client.post("/ingest", json=body, headers={"X-Carscan": "1"})
            assert r.status == 409                        # бот ещё не знает, куда писать
            botmod._save_chat(42)
            r = await client.post("/ingest", json=body, headers={"X-Carscan": "1", "Origin": "https://evil.example"})
            assert r.status == 403                        # сайты не могут слать в бота
            r = await client.post("/ingest", json=body)
            assert r.status == 403                        # без заголовка расширения нельзя
            r = await client.post("/ingest", json=body,
                                  headers={"X-Carscan": "1", "Origin": "chrome-extension://abc"})
            data = await r.json()
            assert r.status == 200 and data["found"] == 6
            assert fake.sent and fake.sent[0][0] == 42 and "Страниц прислано: 1" in fake.sent[0][1]
        finally:
            await client.close()

    asyncio.run(run())


ITEM = """<html><head><meta property="og:title" content="Hyundai Solaris 1.6 AT, 2018, 90 000 км"></head><body>
<h1 data-marker="item-view/title-info">Hyundai Solaris 1.6 AT, 2018, 90 000 км</h1>
<span data-marker="item-view/item-price" content="800000">800 000 ₽</span>
<ul data-marker="item-view/item-params">
 <li>Год выпуска: 2018</li><li>Пробег: 90 000 км</li><li>Владельцев по ПТС: 2</li>
 <li>Состояние: не битый</li><li>Коробка передач: автомат</li><li>Модификация: 1.6 AT (123 л.с.)</li>
</ul>
<div data-marker="item-view/item-description">Один элемент в окрасе, без ДТП.</div>
</body></html>"""


def test_item_page_updates_search():
    inbox.reset()
    url = inbox.search_links(parse_query("hyundai solaris челябинск"))["avito"]
    inbox.ingest(url, PAGE1)
    r = inbox.ingest("https://www.avito.ru/chelyabinsk/avtomobili/hyundai_solaris_2018_40000100", ITEM)
    item = r.item
    assert item.id == "40000100" and item.checked and item.owners == 2
    assert (item.damaged, item.painted) == (False, True)
    assert (item.year, item.mileage, item.automatic, item.engine) == (2018, 90_000, True, 1.6)
    assert r.session.listings["40000100"].checked
    # повторная отправка выдачи не затирает проверенное
    r2 = inbox.ingest(url, PAGE1)
    assert r2.session.listings["40000100"].checked


def test_ingest_drops_damaged_when_asked():
    inbox.reset()
    url = inbox.search_links(parse_query("hyundai solaris челябинск без битых"))["avito"]
    r = inbox.ingest(url, PAGE1)
    assert r.found_on_page == 6 and all(not i.damaged for i in r.kept) and len(r.kept) == 5
