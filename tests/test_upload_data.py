"""Vocabulary items the sample import creates from a record; no services needed."""

from common.samples.upload_data import referenced_dedicated_items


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
