from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Query:
    """Что ищем: марка, модель и необязательные фильтры."""

    brand: str                      # латиницей, как в адресе сайта: hyundai
    model: str                      # solaris
    year_from: int | None = None
    year_to: int | None = None
    price_from: int | None = None
    price_to: int | None = None
    mileage_to: int | None = None
    region: str = "rossiya"         # ключ из REGIONS в query.py
    include_damaged: bool = True    # показывать битые и крашеные
    unknown: list[str] = field(default_factory=list)  # слова запроса, которые не понял

    def describe(self) -> str:
        parts = [f"{self.brand.title()} {self.model.title()}"]
        if self.year_from or self.year_to:
            parts.append(f"{self.year_from or '…'}–{self.year_to or '…'} г.")
        if self.price_from or self.price_to:
            parts.append(f"цена {fmt_rub(self.price_from) if self.price_from else '…'}"
                         f"–{fmt_rub(self.price_to) if self.price_to else '…'}")
        if self.mileage_to:
            parts.append(f"пробег до {self.mileage_to:,} км".replace(",", " "))
        parts.append(REGION_NAMES.get(self.region, self.region))
        if not self.include_damaged:
            parts.append("без битых")
        return ", ".join(parts)


@dataclass
class Listing:
    source: str                     # "avito" | "autoru"
    id: str
    url: str
    title: str
    price: int | None
    year: int | None = None
    mileage: int | None = None
    city: str | None = None
    description: str = ""
    params: str = ""                # строка характеристик с сайта
    damaged: bool | None = None     # True битая, False не битая, None неизвестно
    painted: bool | None = None     # True крашеная, False родная краска, None неизвестно
    notes: list[str] = field(default_factory=list)
    owners: int | None = None       # владельцев по ПТС, если видно
    checked: bool = False           # ты открывал страницу объявления и присылал её
    # заполняет scoring.py
    market_price: int | None = None
    discount: float | None = None   # 0.15 = на 15% дешевле рынка
    comps: int = 0                  # сколько похожих машин было в сравнении

    @property
    def engine(self) -> float | None:
        import re
        m = re.search(r"(?<![\d.])(\d\.\d)\s*(?:AT|MT|AMT|CVT|RT|л)", f"{self.title} {self.params}")
        return float(m.group(1)) if m else None

    @property
    def automatic(self) -> bool | None:
        import re
        m = re.search(r"\b(AT|AMT|CVT|RT|MT)\b", f"{self.title} {self.params}")
        return None if not m else m.group(1) != "MT"


REGION_NAMES = {
    "chelyabinsk": "Челябинск",
    "rossiya": "вся Россия", "moskva": "Москва", "moskovskaya_oblast": "Подмосковье",
    "sankt-peterburg": "Санкт-Петербург", "ekaterinburg": "Екатеринбург", "kazan": "Казань",
    "novosibirsk": "Новосибирск", "krasnodar": "Краснодар", "nizhniy_novgorod": "Нижний Новгород",
    "samara": "Самара", "rostov-na-donu": "Ростов-на-Дону",
}


def fmt_rub(value: int | None) -> str:
    if value is None:
        return "—"
    return f"{value:,} ₽".replace(",", " ")
