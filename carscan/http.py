"""Вежливые запросы к сайтам: паузы между страницами и честная остановка при блокировке.

Капчи и защиту от ботов НЕ обходим: если сайт попросил капчу или ограничил доступ,
поиск по нему останавливается на время (COOLDOWN), а бот пишет, что случилось.
Клиент на каждый сайт один на всё время работы бота, поэтому куки сохраняются
между поисками, как в обычном браузере.
"""
from __future__ import annotations

import asyncio
import logging
import random
import time
from pathlib import Path

import httpx

log = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.6",
}

BLOCK_MARKERS = ("showcaptcha", "smartcaptcha", "доступ ограничен", "access denied",
                 "проблема с ip", "подтвердите, что вы не робот", "вы не робот")

COOLDOWN = 30 * 60          # после блокировки не трогаем сайт полчаса
MAX_RETRY_AFTER = 60        # если сайт просит подождать не дольше минуты, ждём один раз
DEBUG_DIR = Path(__file__).resolve().parent.parent / "debug"


class SiteBlocked(RuntimeError):
    def __init__(self, site: str, reason: str):
        super().__init__(f"{site}: {reason}")
        self.site = site
        self.reason = reason


class Fetcher:
    def __init__(self, site: str, delay: tuple[float, float], timeout: float = 25.0):
        self.site = site
        self.delay = delay
        self._client = httpx.AsyncClient(headers=HEADERS, timeout=timeout, follow_redirects=True)
        self._last = 0.0
        self.blocked_until = 0.0
        self.block_reason = ""
        self.last_dump: tuple[float, Path] | None = None

    def check_cooldown(self) -> None:
        left = self.blocked_until - time.time()
        if left > 0:
            raise SiteBlocked(self.site, f"{self.block_reason} Пропускаю его ещё {int(left // 60) + 1} мин.")

    def _block(self, reason: str) -> SiteBlocked:
        self.blocked_until = time.time() + COOLDOWN
        self.block_reason = reason
        return SiteBlocked(self.site, reason + f" Не трогаю его {COOLDOWN // 60} минут.")

    async def _pause(self) -> None:
        wait = random.uniform(*self.delay) - (time.monotonic() - self._last)
        if self._last and wait > 0:
            await asyncio.sleep(wait)
        self._last = time.monotonic()

    async def get(self, url: str, params: dict | None = None) -> str:
        self.check_cooldown()
        params = {k: v for k, v in (params or {}).items() if v is not None}
        for attempt in (1, 2):
            await self._pause()
            resp = await self._client.get(url, params=params)
            if resp.status_code == 429:
                retry = resp.headers.get("Retry-After", "")
                if attempt == 1 and retry.isdigit() and int(retry) <= MAX_RETRY_AFTER:
                    log.info("%s просит подождать %s с", self.site, retry)
                    await asyncio.sleep(int(retry))
                    continue
                raise self._block("сайт ответил 429: слишком много запросов, автоматический доступ ограничен.")
            break
        final = str(resp.url).lower()
        if resp.status_code == 403:
            raise self._block("сайт ответил 403: доступ запрещён.")
        if "captcha" in final:
            raise self._block("сайт показал капчу (проверку «я не робот»).")
        resp.raise_for_status()
        head = resp.text[:30000].lower()
        if any(m in head for m in BLOCK_MARKERS) and 'data-marker="item"' not in head and "price_info" not in head:
            raise self._block("сайт показал капчу или страницу ограничения.")
        return resp.text

    def dump(self, name: str, html: str, note: str) -> Path | None:
        """Сохранить страницу, которую не получилось разобрать, чтобы поправить парсер."""
        try:
            DEBUG_DIR.mkdir(exist_ok=True)
            path = DEBUG_DIR / f"{name}.html"
            path.write_text(html, encoding="utf-8")
            self.last_dump = (time.time(), path)
            log.warning("%s: %s Страница сохранена в %s", self.site, note, path)
            return path
        except OSError:
            log.exception("не смог сохранить страницу")
            return None


_FETCHERS: dict[str, Fetcher] = {}


def fetcher(site: str, delay: tuple[float, float]) -> Fetcher:
    if site not in _FETCHERS:
        _FETCHERS[site] = Fetcher(site, delay)
    return _FETCHERS[site]


def page_summary(html: str) -> str:
    """Короткая сводка страницы для лога: помогает понять, что прислал сайт."""
    low = html.lower()
    title = ""
    i = low.find("<title")
    if i >= 0:
        j = low.find(">", i)
        k = low.find("</title>", j)
        title = html[j + 1:k].strip()[:120] if j > 0 and k > j else ""
    keys = ["data-marker=\"item\"", "__initialdata__", "price_info", "listingitem", "initial-state",
            "captcha", "__next_data__", "/sale/"]
    counts = ", ".join(f"{k}={low.count(k)}" for k in keys)
    return f"длина={len(html)}, title={title!r}, {counts}"
