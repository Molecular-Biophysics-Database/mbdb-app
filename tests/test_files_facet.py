"""The "Files" facet: records with uploaded files or metadata only, by the indexed files.count; no services needed."""

from types import SimpleNamespace

import pytest

from models.facets import GENERAL_FACETS, FilesCountDumperExt, HasFilesFacet


def record(enabled, keys=()):
    return SimpleNamespace(files=SimpleNamespace(enabled=enabled, entries={key: {} for key in keys}))


@pytest.mark.parametrize(
    "rec, expected",
    [
        (record(True, ["raw.txt", "fit.csv"]), {"enabled": True, "count": 2}),
        # files enabled, nothing uploaded yet: metadata only
        (record(True), {"enabled": True, "count": 0}),
        # metadata-only record: no count, so the facet counts it as without files
        (record(False), {"enabled": False}),
    ],
)
def test_dumper_indexes_the_number_of_uploaded_files(rec, expected):
    data = {"files": {"enabled": rec.files.enabled}}
    FilesCountDumperExt().dump(rec, data)
    assert data["files"] == expected
    FilesCountDumperExt().load(data, None)
    assert "count" not in data["files"]


def test_filter_by_presence_of_files():
    facet = HasFilesFacet(label="Files")
    has_files = {"range": {"files.count": {"gt": 0}}}
    assert facet.add_filter(["true"]).to_dict() == has_files
    assert facet.add_filter(["false"]).to_dict() == {"bool": {"must_not": [has_files]}}
    # both values: no filter
    assert facet.add_filter(["true", "false"]) is None


def test_files_facet_is_a_general_facet():
    assert dict(GENERAL_FACETS)["files"].__class__ is HasFilesFacet
