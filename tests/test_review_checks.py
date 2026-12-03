"""Reviewer checks (common/review_checks.py): issue locations; run with pytest, no services needed."""

import json
from pathlib import Path

import pytest
from flask import Flask
from mbdb_review_checks import run_checks

from common.review_checks import check_groups, location

SAMPLES = Path(__file__).parent.parent / "common" / "samples"

RECORD = {"metadata": {"general_parameters": {
    "entities_of_interest": [{"name": "Lysozyme"}, {"name": "  "}],
    "record_information": {"title": "A record"},
}}}


def test_location_names_array_items_by_their_name():
    path = "metadata.general_parameters.entities_of_interest[0].sequence"
    assert location(RECORD, path) == "Entities of interest › Lysozyme › Sequence"


def test_location_without_a_name_uses_the_position():
    path = "metadata.general_parameters.entities_of_interest[1].sequence"
    assert location(RECORD, path) == "Entities of interest › #2 › Sequence"


def test_location_of_a_missing_node_still_reads():
    assert location(RECORD, "metadata.general_parameters.results[3].name") == "Results › #4 › Name"
    assert location(RECORD, "") == ""


def test_sample_issues_get_readable_locations():
    record = json.loads((SAMPLES / "bli" / "xffwr-bf334-converted.json").read_text())
    record = {"metadata": record["metadata"]}
    locations = {location(record, issue["path"]) for issue in run_checks(record)}
    assert "Entities of interest › dsDNA20 › Sequence" in locations


@pytest.mark.parametrize(("ai", "groups"), [(False, ["rules"]), (True, ["rules", "text", "numeric"])])
def test_check_groups_list_the_llm_checks_only_when_enabled(ai, groups):
    app = Flask(__name__)
    app.config["MBDB_REVIEW_CHECKS_AI"] = ai
    with app.app_context():
        ids = [group["id"] for group in check_groups()]
    assert ids[: len(groups)] == groups
    assert len(ids) == (6 if ai else 1)
