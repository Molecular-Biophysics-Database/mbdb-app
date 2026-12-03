"""Vocabulary items the sample import creates from a record; no services needed."""

from common.samples.upload_data import record_paths, referenced_dedicated_items


def test_affiliation_identifiers_only_for_real_ror_ids():
    record = {
        "affiliations": [
            {"id": "00wzqmx94", "name": "Institute of Biotechnology"},
            # rdm-12 made up affiliations locally, as "ror:<uuid>"
            {"id": "87935ca9-c364-48d2-b623-5308ec7324b9", "name": "Institute of Photonics and Electronics"},
        ]
    }
    identifiers = {item["id"]: item["identifiers"] for _, item in referenced_dedicated_items(record)}
    assert identifiers == {
        "00wzqmx94": [{"identifier": "00wzqmx94", "scheme": "ror"}],
        "87935ca9-c364-48d2-b623-5308ec7324b9": [],
    }


def test_affiliations_and_funders_get_a_title():
    record = {
        "affiliations": [{"id": "00wzqmx94", "name": "Institute of Biotechnology"}],
        "funding": [{"funder": {"id": "01pv73b02", "name": "Czech Science Foundation"}}],
    }
    titles = {item["id"]: item["title"] for _, item in referenced_dedicated_items(record)}
    assert titles == {
        "00wzqmx94": {"en": "Institute of Biotechnology"},
        "01pv73b02": {"en": "Czech Science Foundation"},
    }


def test_record_paths(tmp_path):
    (tmp_path / "mp").mkdir()
    for name in ("a-converted.json", "a.json", "mp/b-converted.json"):
        (tmp_path / name).write_text("{}")
    # a folder: its converted records and below, not the production copies
    assert record_paths([tmp_path]) == [tmp_path / "a-converted.json", tmp_path / "mp/b-converted.json"]
    # a file is taken as given
    assert record_paths([str(tmp_path / "a.json")]) == [tmp_path / "a.json"]
    # nothing given: all samples
    assert all(p.name.endswith("-converted.json") for p in record_paths([]))
