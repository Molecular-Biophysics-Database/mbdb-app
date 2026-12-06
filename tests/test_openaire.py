"""Conversion of OpenAIRE projects to awards; run with pytest, no network or services needed."""

import pytest
from flask import Flask

from common import openaire


@pytest.fixture(autouse=True)
def app_context():
    app = Flask(__name__)
    app.config["VOCABULARIES_AWARDS_OPENAIRE_FUNDERS"] = openaire.CZECH_FUNDERS
    app.config["VOCABULARIES_AWARDS_EC_ROR_ID"] = "00k4n6c32"
    with app.app_context():
        yield


def project(**kwargs):
    return {
        "id": "ga0_________::abc",
        "code": "GA1",
        "title": "A &amp; B",
        "acronym": None,
        "fundings": [{"fundingStream": {"id": None}}],
        **kwargs,
    }


def test_award():
    assert openaire._award(project()) == {
        "id": "01pv73b02::GA1",
        "number": "GA1",
        "title": {"en": "A & B"},
        "funder": {"id": "01pv73b02"},
    }


@pytest.mark.parametrize(
    "unusable", [{"id": "unknown_____::abc"}, {"code": "unidentified"}, {"title": None}]
)
def test_unusable_project_is_left_out(unusable):
    assert openaire._award(project(**unusable)) is None


def test_search_terms_have_no_operators():
    assert openaire._search_terms('protein AND ("IF/1-2: kinase') == "protein IF/1-2 kinase"


def test_get_award_of_the_right_funder(monkeypatch):
    other = project(id="ta0_________::abc")
    monkeypatch.setattr(openaire, "_projects", lambda params: [other, project()])
    assert openaire.get_award("01pv73b02::GA1")["funder"] == {"id": "01pv73b02"}
    with pytest.raises(openaire.OpenAIRENotFoundError):
        openaire.get_award("05k73zm37::GA1")


def test_search_page_for_the_funding_modal():
    from werkzeug.datastructures import MultiDict

    hits = [
        {"id": f"01pv73b02::GA{i}", "funder": {"id": "01pv73b02", "name": "Czech Science Foundation"}}
        for i in range(7)
    ] + [{"id": "05k73zm37::1", "funder": {"id": "05k73zm37", "name": "Academy of Finland"}}]
    everything = openaire.search_page(hits, MultiDict())
    assert everything["hits"]["total"] == 8 and len(everything["hits"]["hits"]) == 8
    page = openaire.search_page(hits, MultiDict({"page": "2", "size": "5"}))
    assert page["hits"]["total"] == 8
    assert [h["id"] for h in page["hits"]["hits"]] == ["01pv73b02::GA5", "01pv73b02::GA6", "05k73zm37::1"]
    assert page["aggregations"]["funders"]["buckets"] == [
        {"key": "01pv73b02", "label": "Czech Science Foundation"},
        {"key": "05k73zm37", "label": "Academy of Finland"},
    ]
    finnish = openaire.search_page(hits, MultiDict({"funders": "05k73zm37", "size": "5"}))
    assert finnish["hits"]["total"] == 1 and finnish["hits"]["hits"][0]["id"] == "05k73zm37::1"
