"""The record page's Duplicate (as in mbdb-app-rdm-12): the copy's metadata; run with pytest, no services needed."""

from datetime import date

from common.ui import duplicate_metadata


def test_copy_is_deposited_today_without_doi_and_availability():
    original = {
        "general_parameters": {
            "record_information": {
                "title": "Binding of X",
                "deposition_date": "2024-01-02",
                "date_available": "2024-02-03",
                "external_identifier": "10.1234/abc",
            },
            "entities_of_interest": [{"id": "e1", "name": "X"}],
        },
        "method_specific_parameters": {"measurements": [{"id": "m1"}]},
    }
    copy = duplicate_metadata(original, date(2026, 12, 9))

    info = copy["general_parameters"]["record_information"]
    assert info == {"title": "Binding of X", "deposition_date": "2026-12-09"}
    assert copy["general_parameters"]["entities_of_interest"] == original["general_parameters"]["entities_of_interest"]
    assert copy["method_specific_parameters"] == original["method_specific_parameters"]
    # the original is left as it was
    assert original["general_parameters"]["record_information"]["external_identifier"] == "10.1234/abc"


def test_empty_metadata():
    assert duplicate_metadata(None, date(2026, 12, 9)) == {
        "general_parameters": {"record_information": {"deposition_date": "2026-12-09"}}
    }
