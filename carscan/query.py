"""Разбор запроса из Telegram: «хендай солярис 2017-2020 до 900к пробег до 120 тыс москва»."""
from __future__ import annotations

import re

from .models import Query

# регион -> (часть адреса на Авито, часть адреса на Авто.ру)
REGIONS: dict[str, tuple[str, str]] = {
    "rossiya": ("all", "rossiya"),
    "moskva": ("moskva", "moskva"),
    "moskovskaya_oblast": ("moskovskaya_oblast", "moskovskaya_oblast"),
    "sankt-peterburg": ("sankt-peterburg", "sankt-peterburg"),
    "ekaterinburg": ("ekaterinburg", "ekaterinburg"),
    "kazan": ("kazan", "kazan"),
    "novosibirsk": ("novosibirsk", "novosibirsk"),
    "krasnodar": ("krasnodar", "krasnodar"),
    "nizhniy_novgorod": ("nizhniy_novgorod", "nizhniy_novgorod"),
    "samara": ("samara", "samara"),
    "rostov-na-donu": ("rostov-na-donu", "rostov-na-donu"),
    "chelyabinsk": ("chelyabinsk", "chelyabinsk"),
    "omsk": ("omsk", "omsk"),
    "ufa": ("ufa", "ufa"),
    "perm": ("perm", "perm"),
    "volgograd": ("volgograd", "volgograd"),
    "voronezh": ("voronezh", "voronezh"),
    "krasnoyarsk": ("krasnoyarsk", "krasnoyarsk"),
    "saratov": ("saratov", "saratov"),
    "tyumen": ("tyumen", "tyumen"),
    "tolyatti": ("tolyatti", "tolyatti"),
    "izhevsk": ("izhevsk", "izhevsk"),
    "barnaul": ("barnaul", "barnaul"),
    "ulyanovsk": ("ulyanovsk", "ulyanovsk"),
    "irkutsk": ("irkutsk", "irkutsk"),
    "habarovsk": ("habarovsk", "habarovsk"),
    "yaroslavl": ("yaroslavl", "yaroslavl"),
    "vladivostok": ("vladivostok", "vladivostok"),
    "mahachkala": ("mahachkala", "mahachkala"),
    "tomsk": ("tomsk", "tomsk"),
    "orenburg": ("orenburg", "orenburg"),
    "kemerovo": ("kemerovo", "kemerovo"),
    "novokuznetsk": ("novokuznetsk", "novokuznetsk"),
    "ryazan": ("ryazan", "ryazan"),
    "astrahan": ("astrahan", "astrahan"),
    "penza": ("penza", "penza"),
    "lipetsk": ("lipetsk", "lipetsk"),
    "kirov": ("kirov", "kirov"),
    "cheboksary": ("cheboksary", "cheboksary"),
    "tula": ("tula", "tula"),
    "kaliningrad": ("kaliningrad", "kaliningrad"),
    "kursk": ("kursk", "kursk"),
    "stavropol": ("stavropol", "stavropol"),
    "sochi": ("sochi", "sochi"),
    "tver": ("tver", "tver"),
    "magnitogorsk": ("magnitogorsk", "magnitogorsk"),
    "ivanovo": ("ivanovo", "ivanovo"),
    "bryansk": ("bryansk", "bryansk"),
    "belgorod": ("belgorod", "belgorod"),
    "surgut": ("surgut", "surgut"),
    "vladimir": ("vladimir", "vladimir"),
    "arhangelsk": ("arhangelsk", "arhangelsk"),
    "chita": ("chita", "chita"),
    "kaluga": ("kaluga", "kaluga"),
    "smolensk": ("smolensk", "smolensk"),
    "volzhskiy": ("volzhskiy", "volzhskiy"),
    "kurgan": ("kurgan", "kurgan"),
    "vologda": ("vologda", "vologda"),
    "orel": ("orel", "orel"),
    "saransk": ("saransk", "saransk"),
    "yakutsk": ("yakutsk", "yakutsk"),
    "murmansk": ("murmansk", "murmansk"),
    "tambov": ("tambov", "tambov"),
    "sterlitamak": ("sterlitamak", "sterlitamak"),
    "kostroma": ("kostroma", "kostroma"),
    "petrozavodsk": ("petrozavodsk", "petrozavodsk"),
    "novorossiysk": ("novorossiysk", "novorossiysk"),
    "naberezhnye_chelny": ("naberezhnye_chelny", "naberezhnye_chelny"),
    "pskov": ("pskov", "pskov"),
    "ulan-ude": ("ulan-ude", "ulan-ude"),
    "nizhniy_tagil": ("nizhniy_tagil", "nizhniy_tagil"),
    "yoshkar-ola": ("yoshkar-ola", "yoshkar-ola"),
    "syktyvkar": ("syktyvkar", "syktyvkar"),
    "nalchik": ("nalchik", "nalchik"),
    "vladikavkaz": ("vladikavkaz", "vladikavkaz"),
    "grozny": ("grozny", "grozny"),
    "novgorod": ("novgorod", "novgorod"),
    "simferopol": ("simferopol", "simferopol"),
    "sevastopol": ("sevastopol", "sevastopol"),
    "leningradskaya_oblast": ("leningradskaya_oblast", "leningradskaya_oblast"),
}

REGION_ALIASES = {
    "россия": "rossiya", "рф": "rossiya", "везде": "rossiya", "вся россия": "rossiya",
    "москва": "moskva", "мск": "moskva",
    "подмосковье": "moskovskaya_oblast", "мо": "moskovskaya_oblast",
    "спб": "sankt-peterburg", "питер": "sankt-peterburg", "петербург": "sankt-peterburg",
    "санкт-петербург": "sankt-peterburg",
    "екатеринбург": "ekaterinburg", "екб": "ekaterinburg",
    "казань": "kazan", "новосибирск": "novosibirsk", "нск": "novosibirsk",
    "краснодар": "krasnodar", "нижний": "nizhniy_novgorod", "нн": "nizhniy_novgorod",
    "самара": "samara", "ростов": "rostov-na-donu",
    "челябинск": "chelyabinsk",
    "омск": "omsk",
    "уфа": "ufa",
    "пермь": "perm",
    "волгоград": "volgograd",
    "воронеж": "voronezh",
    "красноярск": "krasnoyarsk",
    "саратов": "saratov",
    "тюмень": "tyumen",
    "тольятти": "tolyatti",
    "ижевск": "izhevsk",
    "барнаул": "barnaul",
    "ульяновск": "ulyanovsk",
    "иркутск": "irkutsk",
    "хабаровск": "habarovsk",
    "ярославль": "yaroslavl",
    "владивосток": "vladivostok",
    "махачкала": "mahachkala",
    "томск": "tomsk",
    "оренбург": "orenburg",
    "кемерово": "kemerovo",
    "новокузнецк": "novokuznetsk",
    "рязань": "ryazan",
    "астрахань": "astrahan",
    "пенза": "penza",
    "липецк": "lipetsk",
    "киров": "kirov",
    "чебоксары": "cheboksary",
    "тула": "tula",
    "калининград": "kaliningrad",
    "курск": "kursk",
    "ставрополь": "stavropol",
    "сочи": "sochi",
    "тверь": "tver",
    "магнитогорск": "magnitogorsk",
    "иваново": "ivanovo",
    "брянск": "bryansk",
    "белгород": "belgorod",
    "сургут": "surgut",
    "владимир": "vladimir",
    "архангельск": "arhangelsk",
    "чита": "chita",
    "калуга": "kaluga",
    "смоленск": "smolensk",
    "волжский": "volzhskiy",
    "курган": "kurgan",
    "вологда": "vologda",
    "орел": "orel",
    "саранск": "saransk",
    "якутск": "yakutsk",
    "мурманск": "murmansk",
    "тамбов": "tambov",
    "стерлитамак": "sterlitamak",
    "кострома": "kostroma",
    "петрозаводск": "petrozavodsk",
    "новороссийск": "novorossiysk",
    "набережные челны": "naberezhnye_chelny",
    "псков": "pskov",
    "улан-удэ": "ulan-ude",
    "нижний тагил": "nizhniy_tagil",
    "йошкар-ола": "yoshkar-ola",
    "сыктывкар": "syktyvkar",
    "нальчик": "nalchik",
    "владикавказ": "vladikavkaz",
    "грозный": "grozny",
    "великий новгород": "novgorod",
    "симферополь": "simferopol",
    "севастополь": "sevastopol",
    "ленобласть": "leningradskaya_oblast",
    "челяба": "chelyabinsk", "чел": "chelyabinsk", "нижний новгород": "nizhniy_novgorod", "ростов-на-дону": "rostov-na-donu",
    "орёл": "orel", "челны": "naberezhnye_chelny", "тагил": "nizhniy_tagil", "лен область": "leningradskaya_oblast", "ло": "leningradskaya_oblast",
    "владимир": "vladimir",
}

BRAND_ALIASES = {
    "хендай": "hyundai", "хундай": "hyundai", "хёндай": "hyundai", "хендэ": "hyundai",
    "киа": "kia", "тойота": "toyota", "фольксваген": "volkswagen", "фольц": "volkswagen",
    "vw": "volkswagen", "шкода": "skoda", "лада": "vaz", "ваз": "vaz", "lada": "vaz",
    "рено": "renault", "ниссан": "nissan", "мазда": "mazda", "мицубиси": "mitsubishi",
    "митсубиси": "mitsubishi", "шевроле": "chevrolet", "форд": "ford", "бмв": "bmw",
    "мерседес": "mercedes", "мерс": "mercedes", "ауди": "audi", "хонда": "honda",
    "субару": "subaru", "лексус": "lexus", "опель": "opel", "пежо": "peugeot",
    "ситроен": "citroen", "джили": "geely", "чери": "chery", "хавал": "haval",
}

MODEL_ALIASES = {
    "солярис": "solaris", "крета": "creta", "туксон": "tucson", "элантра": "elantra",
    "рио": "rio", "сид": "ceed", "спортейдж": "sportage", "оптима": "optima",
    "гранта": "granta", "веста": "vesta", "приора": "priora", "калина": "kalina",
    "нива": "niva", "ларгус": "largus", "иксрей": "xray",
    "поло": "polo", "джетта": "jetta", "тигуан": "tiguan", "пассат": "passat",
    "рапид": "rapid", "октавия": "octavia", "кодиак": "kodiaq",
    "логан": "logan", "дастер": "duster", "сандеро": "sandero", "каптюр": "kaptur",
    "камри": "camry", "королла": "corolla", "рав4": "rav_4", "rav4": "rav_4",
    "кашкай": "qashqai", "икстрейл": "x-trail", "альмера": "almera",
    "фокус": "focus", "мондео": "mondeo", "лансер": "lancer", "аутлендер": "outlander",
    "мазда3": "3", "мазда6": "6", "сх5": "cx-5", "cx5": "cx-5",
}

# модель -> марка, чтобы можно было написать просто «солярис»
MODEL_BRAND = {
    "solaris": "hyundai", "creta": "hyundai", "tucson": "hyundai", "elantra": "hyundai",
    "rio": "kia", "ceed": "kia", "sportage": "kia", "optima": "kia",
    "granta": "vaz", "vesta": "vaz", "priora": "vaz", "kalina": "vaz", "largus": "vaz", "xray": "vaz",
    "polo": "volkswagen", "jetta": "volkswagen", "tiguan": "volkswagen", "passat": "volkswagen",
    "rapid": "skoda", "octavia": "skoda", "kodiaq": "skoda",
    "logan": "renault", "duster": "renault", "sandero": "renault", "kaptur": "renault",
    "camry": "toyota", "corolla": "toyota", "rav_4": "toyota",
    "qashqai": "nissan", "x-trail": "nissan", "almera": "nissan",
    "focus": "ford", "mondeo": "ford", "lancer": "mitsubishi", "outlander": "mitsubishi",
}

_NUM = r"(\d+(?:[.,]\d+)?)\s*(млн|м|тыс|т|к)?"


def _to_int(num: str, unit: str | None) -> int:
    value = float(num.replace(",", "."))
    unit = (unit or "").lower()
    if unit in ("млн", "м"):
        value *= 1_000_000
    elif unit in ("тыс", "т", "к"):
        value *= 1_000
    return int(value)


class QueryError(ValueError):
    pass


def parse_query(text: str) -> Query:
    s = " " + text.lower().replace("ё", "е").strip() + " "
    s = re.sub(r"\s+", " ", s)

    include_damaged = True
    if re.search(r"\bбез (битых|бит|дтп)\b|\bне ?битые\b|\bтолько целые\b", s):
        include_damaged = False
        s = re.sub(r"\bбез (битых|бит|дтп)\b|\bне ?битые\b|\bтолько целые\b", " ", s)

    mileage_to = None
    m = re.search(r"пробег(?:ом)? до " + _NUM + r"\s*(?:км)?", s)
    if m:
        mileage_to = _to_int(m.group(1), m.group(2))
        s = s.replace(m.group(0), " ")

    # годы разбираем раньше цены, чтобы «до 2020» не стало ценой
    year_from = year_to = None
    y = r"((?:19[89]|20[0-4])\d)"
    g = r"\s*(?:гг?\.?|года?)?"
    for pattern, kind in (
        (rf"(?<!\w)(?:с|от)\s*{y}{g}\s*(?:по|до|[-–—])\s*{y}{g}(?![\d.,]*\s*(?:к|т|тыс|млн|м)\b)", "range"),
        (rf"(?<![\d.,]){y}{g}\s*[-–—]\s*{y}{g}", "range"),
        (rf"(?<![\d.,]){y}{g}\s+{y}{g}(?![\d.,])", "range"),
    ):
        m = re.search(pattern, s)
        if m:
            year_from, year_to = sorted((int(m.group(1)), int(m.group(2))))
            s = s.replace(m.group(0), " ")
            break
    if year_from is None:
        m = re.search(rf"(?<!\w)(?:с|от)\s*{y}{g}(?![\d.,]*\s*(?:к|т|тыс|млн|м)\b)", s)
        if m:
            year_from = int(m.group(1))
            s = s.replace(m.group(0), " ")
        m = re.search(rf"(?<!\w)(?:по|до)\s*{y}{g}(?![\d.,]*\s*(?:к|т|тыс|млн|м)\b)(?!\d)", s)
        if m:
            year_to = int(m.group(1))
            s = s.replace(m.group(0), " ")
        if year_from is None and year_to is None:
            m = re.search(rf"(?<![\d.,]){y}{g}(?![\d.,])", s)
            if m:
                year_from = year_to = int(m.group(1))
                s = s.replace(m.group(0), " ")

    price_from = price_to = None
    m = re.search(r"от " + _NUM + r"\s*(?:р|руб|₽)?\s*до " + _NUM, s)
    if m:
        price_from = _to_int(m.group(1), m.group(2))
        price_to = _to_int(m.group(3), m.group(4))
        s = s.replace(m.group(0), " ")
    else:
        m = re.search(r"до " + _NUM + r"\s*(?:р|руб|₽)?", s)
        if m:
            price_to = _to_int(m.group(1), m.group(2))
            s = s.replace(m.group(0), " ")

    region = "rossiya"
    for alias in sorted(REGION_ALIASES, key=len, reverse=True):
        # «челябинск», «в челябинске», «по челябинску»: допускаем окончание до 2 букв
        stem = alias[:-1] if len(alias) > 5 and alias[-1] in "аеиоуыяьй" else alias
        pat = rf"(?<!\w)(?:в |по )?{re.escape(stem)}\w{{0,2}}(?!\w)" if len(alias) > 4 else rf"(?<!\w){re.escape(alias)}(?!\w)"
        if re.search(pat, s):
            region = REGION_ALIASES[alias]
            s = re.sub(pat, " ", s, count=1)
            break

    words = [w for w in re.split(r"[\s,]+", s) if w and w not in ("г", "года", "год", "км")]
    if words:
        only_model = MODEL_ALIASES.get(words[0], words[0])
        if only_model in MODEL_BRAND and BRAND_ALIASES.get(words[0], words[0]) not in MODEL_BRAND.values():
            words = [MODEL_BRAND[only_model], only_model] + words[1:]
    if len(words) < 2:
        raise QueryError("Нужны марка и модель, например: hyundai solaris 2017-2020 до 900к москва")
    brand = BRAND_ALIASES.get(words[0], words[0])
    model = MODEL_ALIASES.get(words[1], words[1])
    if not re.fullmatch(r"[a-z0-9_\-]+", brand) or not re.fullmatch(r"[a-z0-9_\-]+", model):
        raise QueryError(
            f"Не узнал марку или модель «{words[0]} {words[1]}». Напиши латиницей, как в адресе на сайте: hyundai solaris"
        )
    unknown = [w for w in words[2:] if w not in ("в", "по", "с", "до", "от", "и")]
    return Query(brand=brand, model=model, year_from=year_from, year_to=year_to,
                 price_from=price_from, price_to=price_to, mileage_to=mileage_to,
                 region=region, include_damaged=include_damaged, unknown=unknown)


def _fill_region_names() -> None:
    from .models import REGION_NAMES
    for alias, slug in REGION_ALIASES.items():
        if slug not in REGION_NAMES and len(alias) > 4:
            REGION_NAMES[slug] = " ".join(w.capitalize() for w in alias.split()).replace("-на-", "-на-")


_fill_region_names()
