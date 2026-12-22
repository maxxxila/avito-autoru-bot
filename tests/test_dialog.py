from carscan import dialog


def test_dialog_asks_only_missing_and_applies_answers():
    q, err = dialog.start("солярис москва")
    assert not err and (q.brand, q.model, q.region) == ("hyundai", "solaris", "moskva")
    assert dialog.missing_fields(q, set()) == ["year", "price", "mileage", "damaged"]
    assert dialog.apply_answer(q, "year", "2017-2020") is None
    assert dialog.apply_answer(q, "price", "900") is None and q.price_to == 900_000
    assert dialog.apply_answer(q, "mileage", "120") is None and q.mileage_to == 120_000
    assert dialog.apply_answer(q, "year", "абв")
    assert dialog.missing_fields(q, {"damaged"}) == []
    q2 = dialog.from_dict(dialog.to_dict(q))
    assert q2.describe() == q.describe()


def test_skip_and_bad_city():
    q, _ = dialog.start("kia rio")
    assert dialog.apply_answer(q, "region", "-") is None and q.region == "rossiya"
    assert "город" in dialog.apply_answer(q, "region", "урюпинск").lower()
    assert dialog.apply_answer(q, "region", "в челябинске") is None and q.region == "chelyabinsk"


def test_one_line_query_skips_dialog():
    q, _ = dialog.start("солярис 2017-2020 до 900к пробег до 120 тыс москва без битых")
    assert dialog.missing_fields(q, set()) == []


def test_damaged_answers():
    from carscan.inbox import query_from_url, search_links
    for answer, expected in (("НЕТ", False), ("нет", False), ("без битых", False), ("не надо", False),
                             ("да", True), ("Показывать", True), ("-", True)):
        q, _ = dialog.start("солярис")
        assert dialog.apply_answer(q, "damaged", answer) is None, answer
        assert q.include_damaged is expected, answer
    q, _ = dialog.start("солярис")
    dialog.apply_answer(q, "damaged", "нет")
    assert "без битых" in q.describe()
    assert query_from_url(search_links(q)["avito"])[1].include_damaged is False
    assert dialog.apply_answer(q, "damaged", "абв")
