"""The awards search's funder facet labels funders without a country or title."""

from common import oarepo_vocabularies_fixes
from common.oarepo_vocabularies_fixes import _funder_label


def test_funder_label(monkeypatch):
    # the real one reads the request locale
    monkeypatch.setattr(oarepo_vocabularies_fixes, "lazy_get_label", lambda title: title["en"])
    assert _funder_label(None, {"id": "x", "title": {"en": "Academy of Finland"}, "country": "FI"}) == "Academy of Finland (FI)"
    assert _funder_label(None, {"id": "x", "title": {"en": "Czech Science Foundation"}}) == "Czech Science Foundation"
    assert _funder_label(None, {"id": "x", "name": "European Commission"}) == "European Commission"
    assert _funder_label(None, {"id": "00k4n6c32"}) == "00k4n6c32"
