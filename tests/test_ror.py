"""Conversion of ROR organizations (from mbdb-app-rdm-12); run with pytest, no network or services needed."""

import pytest
import requests
from flask import Flask
from flask_login import LoginManager, UserMixin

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


CUSTOM = {"id": "87935ca9-c364-48d2-b623-5308ec7324b9", "title_l10n": "Custom Institute", "props": {}}


@pytest.fixture
def custom_items(monkeypatch):
    """The custom vocabulary items the suggest endpoint finds; collects the searches."""
    found, calls = [], []

    def search(vocabulary, query):
        calls.append((vocabulary, query))
        return found

    monkeypatch.setattr(ror, "search_custom", search)
    return found, calls


@pytest.fixture
def client(custom_items):
    app = Flask(__name__)
    login_manager = LoginManager(app)
    app.config["LOGGED_IN"] = False
    login_manager.request_loader(lambda _request: UserMixin() if app.config["LOGGED_IN"] else None)
    app.register_blueprint(ror.create_blueprint(app))
    client = app.test_client()
    client.app = app
    return client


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


def test_match_takes_only_the_chosen_hit(ror_api):
    calls = ror_api(
        {"items": [{"chosen": False, "organization": {}}, {"chosen": True, "organization": organization()}]}
    )
    assert ror.match_ror("STMicro UK") == SUGGESTION
    assert calls == [(ror.ROR_SEARCH_URL, {"affiliation": "STMicro UK"})]
    ror_api({"items": [{"chosen": False, "organization": organization()}]})
    assert ror.match_ror("Department of Chemistry") is None


@pytest.mark.parametrize(("chosen", "status", "expected"), [(True, 200, 200), (False, 200, 404), (True, 500, 502)])
def test_match_endpoint(ror_api, client, chosen, status, expected):
    ror_api({"items": [{"chosen": chosen, "organization": organization()}]}, status=status)
    assert client.get("/ror/match?affiliation=st").status_code == expected
    assert client.get("/ror/match?affiliation=").status_code == 404


@pytest.mark.parametrize(("status", "expected"), [(200, 200), (404, 404), (500, 502)])
def test_read_endpoint(ror_api, client, status, expected):
    ror_api(organization(), status=status)
    assert client.get(f"/ror/affiliations/{ROR_ID}").status_code == expected


@pytest.mark.parametrize("vocabulary", ["affiliations", "funders"])
def test_suggest_endpoint_offers_custom_items_first(ror_api, client, custom_items, vocabulary):
    found, calls = custom_items
    found.append(CUSTOM)
    ror_api({"items": [organization()]})
    assert client.get(f"/ror/{vocabulary}?q=st").json == {"hits": {"hits": [CUSTOM, SUGGESTION]}}
    assert calls == [(vocabulary, "st")]


def test_suggest_endpoint_has_custom_items_when_ror_is_down(ror_api, client, custom_items):
    custom_items[0].append(CUSTOM)
    ror_api(status=500)
    assert client.get("/ror/affiliations?q=st").json == {"hits": {"hits": [CUSTOM]}}


def test_create_needs_login(client):
    assert client.post("/ror/affiliations", json={"name": "X"}).status_code == 401


@pytest.mark.parametrize("name", ["", "   ", None, "x" * 251])
def test_create_needs_a_name(client, name):
    client.app.config["LOGGED_IN"] = True
    assert client.post("/ror/funders", json={"name": name}).status_code == 400


def test_create_endpoint(client, monkeypatch):
    client.app.config["LOGGED_IN"] = True
    calls = []
    monkeypatch.setattr(ror, "create_custom", lambda *args: calls.append(args) or CUSTOM)
    response = client.post("/ror/funders", json={"name": "  Custom \n Institute "})
    assert (response.status_code, response.json) == (201, CUSTOM)
    assert calls == [("funders", "Custom Institute")]


class FakeService:
    def __init__(self):
        self.created = []

    def create(self, identity, data):
        self.created.append(data)
        return type("Item", (), {"to_dict": lambda _self: {**data, "identifiers": []}})()


@pytest.fixture
def service(monkeypatch):
    fake = FakeService()
    monkeypatch.setattr(ror, "_vocabulary_service", lambda vocabulary: fake)
    return fake


def test_create_custom_reuses_an_item_of_the_same_name(custom_items, service):
    custom_items[0].append(CUSTOM)
    assert ror.create_custom("affiliations", "custom INSTITUTE") == CUSTOM
    assert service.created == []


def test_create_custom_creates_an_item(custom_items, service):
    custom_items[0].append(CUSTOM)  # a similar name is not the same one
    item = ror.create_custom("affiliations", "Custom Institute Brno")
    [data] = service.created
    assert data == {"id": data["id"], "name": "Custom Institute Brno", "title": {"en": "Custom Institute Brno"}}
    assert item == {"id": data["id"], "title_l10n": "Custom Institute Brno", "props": {}}


def test_custom_items_are_the_ones_without_a_ror_id(monkeypatch):
    hits = [
        {"id": "01pv73b02", "name": "GACR", "identifiers": [{"identifier": "01pv73b02", "scheme": "ror"}]},
        {"id": "u-1", "name": "Own", "identifiers": []},
        {"id": "u-2", "name": "Own 2"},
    ]
    result = type("Result", (), {"hits": hits})()
    monkeypatch.setattr(ror, "_vocabulary_service", lambda v: type("S", (), {"search": lambda *a, **k: result})())
    assert [h["id"] for h in ror.search_custom("funders", "own")] == ["u-1", "u-2"]
