"""Conversion of ROR organizations (from mbdb-app-rdm-12); run with pytest, no network or services needed."""

import pytest
import requests
from flask import Flask

from common import ror

ROR_ID = "0442wxc77"
NAME = "STMicroelectronics (United Kingdom)"


def organization(**kwargs):
    return {
        "id": f"https://ror.org/{ROR_ID}",
        # the display name is not the first one
        "names": [
            {"types": ["acronym"], "value": "ST"},
            {"types": ["ror_display", "label"], "value": NAME},
        ],
        "locations": [
            {
                "geonames_details": {
                    "name": "Marlow",
                    "country_name": "United Kingdom",
                    "country_subdivision_name": "England",
                }
            }
        ],
        **kwargs,
    }


SUGGESTION = {
    "id": ROR_ID,
    "title_l10n": NAME,
    "props": {"city": "Marlow", "state": "England", "country": "United Kingdom"},
}


@pytest.fixture
def ror_api(monkeypatch):
    """Answer requests to ROR with the given status and JSON; collects the requests."""

    def answer(json=None, status=200):
        calls = []

        def get(url, params=None, timeout=None):
            calls.append((url, params))
            response = requests.Response()
            response.status_code = status
            response.json = lambda: json
            return response

        monkeypatch.setattr(ror.requests, "get", get)
        return calls

    return answer


@pytest.fixture
def client():
    app = Flask(__name__)
    app.register_blueprint(ror.create_blueprint(app))
    return app.test_client()


def test_search(ror_api):
    unusable = organization(names=[])
    calls = ror_api({"items": [organization(), unusable]})
    assert ror.search_ror("st") == [SUGGESTION]
    assert calls == [(ror.ROR_SEARCH_URL, {"query": "st"})]


def test_read(ror_api):
    calls = ror_api(organization())
    assert ror.read_ror(ROR_ID) == SUGGESTION
    assert calls == [(f"{ror.ROR_SEARCH_URL}/{ROR_ID}", None)]


def test_get_returns_vocabulary_item(ror_api):
    ror_api(organization())
    assert ror.get_ror(ROR_ID) == {
        "id": ROR_ID,
        "name": NAME,
        "title": {"en": NAME},
        "identifiers": [{"identifier": ROR_ID, "scheme": "ror"}],
        "status": "active",
        "location_name": "Marlow",
        "country_name": "United Kingdom",
    }


def test_get_without_location(ror_api):
    ror_api(organization(locations=[]))
    assert not {"location_name", "country_name"} & ror.get_ror(ROR_ID).keys()


def test_get_without_name(ror_api):
    ror_api(organization(names=[]))
    with pytest.raises(ror.RORError):
        ror.get_ror(ROR_ID)


def test_label_is_used_without_display_name():
    names = [{"types": ["acronym"], "value": "ST"}, {"types": ["label"], "value": "Label"}]
    assert ror.ror_display_name({"names": names}) == "Label"


def test_not_found(ror_api):
    ror_api(status=404)
    with pytest.raises(ror.RORNotFoundError):
        ror.get_ror("unknown")


def test_server_error(ror_api):
    ror_api(status=500)
    with pytest.raises(ror.RORError) as error:
        ror.search_ror("st")
    assert not isinstance(error.value, ror.RORNotFoundError)


def test_connection_error(monkeypatch):
    def get(*args, **kwargs):
        raise requests.ConnectionError

    monkeypatch.setattr(ror.requests, "get", get)
    with pytest.raises(ror.RORError):
        ror.search_ror("st")


def test_suggest_endpoint(ror_api, client):
    ror_api({"items": [organization()]})
    assert client.get("/ror/affiliations?q=st").json == {"hits": {"hits": [SUGGESTION]}}


def test_suggest_endpoint_does_not_ask_ror_without_query(ror_api, client):
    calls = ror_api()
    assert client.get("/ror/affiliations?q=%20").json == {"hits": {"hits": []}}
    assert calls == []


def test_suggest_endpoint_has_no_hits_when_ror_is_down(ror_api, client):
    ror_api(status=500)
    response = client.get("/ror/affiliations?q=st")
    assert (response.status_code, response.json) == (200, {"hits": {"hits": []}})


@pytest.mark.parametrize(("status", "expected"), [(200, 200), (404, 404), (500, 502)])
def test_read_endpoint(ror_api, client, status, expected):
    ror_api(organization(), status=status)
    assert client.get(f"/ror/affiliations/{ROR_ID}").status_code == expected
