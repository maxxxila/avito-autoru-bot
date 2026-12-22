"""Пометки «битая» и «крашеная» по тексту объявления.

Сначала вырезаем отрицания («не бит», «без окрасов»), потом ищем признаки.
Это эвристика: продавцы пишут по-разному, поэтому итог всегда проверяй глазами.
"""
from __future__ import annotations

import re

NOT_DAMAGED = [
    r"не\s*бит\w*", r"без\s+дтп", r"дтп\s+не\s+было", r"не\s+участвовал\w*\s+в\s+дтп",
    r"без\s+удар\w*", r"не\s+требует\s+(?:вложений|ремонта)", r"по\s+дтп\s+чист\w*",
]
DAMAGED = [
    r"\bбит\w*", r"после\s+дтп", r"было\s+дтп", r"участвовал\w*\s+в\s+дтп", r"\bдтп\b",
    r"требует\s+ремонта", r"не\s+на\s+ходу", r"под\s+восстановлени\w*", r"тотал\w*",
    r"повреждени\w*\s+кузова", r"после\s+удар\w*", r"\bудар\w*",
]
NOT_PAINTED = [
    r"не\s*крашен\w*", r"без\s+(?:окрас\w*|покрас\w*)", r"в\s+родной\s+краске",
    r"родн\w+\s+краск\w*", r"заводск\w+\s+(?:окрас\w*|краск\w*|лкп)", r"окрас\w*\s+нет",
    r"ни\s+одного\s+(?:крашен\w*|окрашен\w*)",
]
PAINTED = [
    r"крашен\w*", r"окрашен\w*", r"в\s+окрасе", r"\bокрас\w*", r"покрас\w*",
    r"перекрашен\w*", r"не\s+родн\w+\s+краск\w*", r"шпакл\w*",
]


def _strip(text: str, patterns: list[str]) -> tuple[str, bool]:
    found = False
    for p in patterns:
        text, n = re.subn(p, " ", text)
        found = found or n > 0
    return text, found


def _has(text: str, patterns: list[str]) -> bool:
    return any(re.search(p, text) for p in patterns)


def detect(text: str) -> tuple[bool | None, bool | None, list[str]]:
    """Вернёт (битая, крашеная, заметки). None значит «в тексте ничего не сказано»."""
    t = text.lower().replace("ё", "е")
    notes: list[str] = []

    # «не родная краска» значит крашеная, его ловим до вырезания «родной краски»
    painted_hard = bool(re.search(r"не\s+родн\w+\s+краск\w*", t))

    t_no_dmg, says_not_damaged = _strip(t, NOT_DAMAGED)
    damaged: bool | None
    if _has(t_no_dmg, DAMAGED):
        damaged = True
    elif says_not_damaged:
        damaged = False
    else:
        damaged = None

    t_no_paint, says_not_painted = _strip(t, NOT_PAINTED)
    painted: bool | None
    if painted_hard or _has(t_no_paint, PAINTED):
        painted = True
        m = re.search(r"(\d+)\s+(?:элемент\w*|детал\w*)\s+(?:в\s+окрасе|окрашен\w*|крашен\w*)", t)
        if m:
            notes.append(f"в окрасе {m.group(1)} эл.")
    elif says_not_painted:
        painted = False
    else:
        painted = None

    return damaged, painted, notes
