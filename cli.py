"""Проверка без Telegram: python cli.py "hyundai solaris 2017-2020 до 900к москва"."""
import asyncio
import re
import sys

from carscan.query import parse_query
from carscan.search import format_result, run_search


def main() -> None:
    text = " ".join(sys.argv[1:]) or "hyundai solaris 2017-2020 до 900к москва"
    q = parse_query(text)
    res = asyncio.run(run_search(q, pages=1))
    for msg in format_result(res):
        print(re.sub(r"<[^>]+>", "", msg), end="\n\n")


if __name__ == "__main__":
    main()
