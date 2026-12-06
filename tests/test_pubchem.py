"""Live PubChem lookup of chemicals (common.pubchem) and their creation on save; no network or services needed."""

from types import SimpleNamespace

import marshmallow as ma
import pytest
import requests
from flask import Flask
from invenio_pidstore.errors import PIDDoesNotExistError

from common import pubchem
from common.vocabularies import AutoCreateChemicalMixin, ensure_pubchem_chemical

DMSO = {
    "CID": 679,
    "MolecularFormula": "C2H6OS",
    "MolecularWeight": "78.14",
    "InChIKey": "IAZDPXIOMUYVGZ-UHFFFAOYSA-N",
    "Title": "Dimethyl Sulfoxide",
}
DMSO_ITEM = {
    "id": "inchikey:IAZDPXIOMUYVGZ-UHFFFAOYSA-N",
    "type": "chemicals",
    "title": {"en": "Dimethyl Sulfoxide"},
    "custom_fields": {
        "additional_identifiers": ["cid:679"],
        "chemical_formula": "C2H6OS",
        "molecular_weight": {"value": 78.14, "unit": "g/mol"},
    },
}
DMSO_SUGGESTION = {
    "id": DMSO_ITEM["id"],
    "title_l10n": "Dimethyl Sulfoxide",
    "custom_fields": DMSO_ITEM["custom_fields"],
}
SULFONE = {**DMSO, "CID": 6213, "InChIKey": "HHVIBTZHLRERCL-UHFFFAOYSA-N", "Title": "Dimethyl Sulfone"}


def properties(*compounds):
    return {"PropertyTable": {"Properties": list(compounds)}}


@pytest.fixture
def pubchem_api(monkeypatch):
    """PubChem answering from a {path fragment: (status, json)} table; collects the requested urls."""
    answers, calls = {}, []

    def get(url, params=None, timeout=None):
        calls.append(url)
        status, json = next((a for key, a in answers.items() if key in url), (404, {}))
        response = requests.Response()
        response.status_code = status
        response.json = lambda: json
        return response

    monkeypatch.setattr(pubchem.requests, "get", get)
    return answers, calls


def test_converts_a_compound_to_a_vocabulary_item():
    assert pubchem.chemical_payload(DMSO) == DMSO_ITEM


def test_reads_by_inchikey_with_or_without_prefix(pubchem_api):
    answers, _ = pubchem_api
    answers["inchikey/IAZDPXIOMUYVGZ-UHFFFAOYSA-N"] = (200, properties(DMSO))
    assert pubchem.get_pubchem("inchikey:IAZDPXIOMUYVGZ-UHFFFAOYSA-N") == DMSO_ITEM
    assert pubchem.get_pubchem("IAZDPXIOMUYVGZ-UHFFFAOYSA-N") == DMSO_ITEM


def test_unknown_inchikey_and_non_inchikey_are_not_found(pubchem_api):
    with pytest.raises(pubchem.PubChemNotFoundError):
        pubchem.get_pubchem("inchikey:AAAAAAAAAAAAAA-BBBBBBBBBB-C")
    with pytest.raises(pubchem.PubChemNotFoundError):
        pubchem.get_pubchem("ins:1")
    assert pubchem_api[1] == [
        "https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchikey/AAAAAAAAAAAAAA-BBBBBBBBBB-C/property/Title,MolecularFormula,MolecularWeight,InChIKey/JSON"
    ]


def test_incomplete_duplicates_are_skipped(pubchem_api):
    answers, _ = pubchem_api
    answers["inchikey/"] = (200, properties({**DMSO, "Title": None}, DMSO))
    assert pubchem.get_pubchem(DMSO_ITEM["id"])["title"] == {"en": "Dimethyl Sulfoxide"}


def test_search_looks_up_the_autocomplete_names(pubchem_api):
    answers, _ = pubchem_api
    answers["autocomplete/compound/dimethyl%20sulf/"] = (
        200,
        {"dictionary_terms": {"compound": ["dimethyl sulfoxide", "DMSO", "dimethyl sulfone", "no such"]}},
    )
    answers["name/dimethyl%20sulfoxide/"] = (200, properties(DMSO))
    answers["name/DMSO/"] = (200, properties(DMSO))  # the same compound again
    answers["name/dimethyl%20sulfone/"] = (200, properties(SULFONE))
    hits = pubchem.search_pubchem("dimethyl sulf")
    assert [h["title_l10n"] for h in hits] == ["Dimethyl Sulfoxide", "Dimethyl Sulfone"]
    assert hits[0] == DMSO_SUGGESTION


def test_search_by_inchikey_reads_the_compound(pubchem_api):
    answers, calls = pubchem_api
    answers["inchikey/IAZDPXIOMUYVGZ-UHFFFAOYSA-N"] = (200, properties(DMSO))
    assert pubchem.search_pubchem("IAZDPXIOMUYVGZ-UHFFFAOYSA-N") == [DMSO_SUGGESTION]
    assert not any("autocomplete" in url for url in calls)


def test_server_error_is_a_pubchem_error(pubchem_api):
    pubchem_api[0]["autocomplete"] = (503, {})
    with pytest.raises(pubchem.PubChemError):
        pubchem.search_pubchem("water")


@pytest.fixture
def client(monkeypatch):
    local = []
    monkeypatch.setattr(pubchem, "search_local", lambda query: local)
    app = Flask(__name__)
    app.register_blueprint(pubchem.create_blueprint(app))
    return app.test_client(), local


def test_suggest_puts_the_vocabulary_first_and_drops_its_duplicates(client, monkeypatch):
    test_client, local = client
    local.append({"id": DMSO_ITEM["id"], "title_l10n": "DMSO (local)", "custom_fields": {}})
    other = {"id": "inchikey:HHVIBTZHLRERCL-UHFFFAOYSA-N", "title_l10n": "Dimethyl Sulfone", "custom_fields": {}}
    monkeypatch.setattr(pubchem, "search_pubchem", lambda query: [DMSO_SUGGESTION, other])
    hits = test_client.get("/pubchem/chemicals?q=dimethyl").get_json()["hits"]["hits"]
    assert [h["title_l10n"] for h in hits] == ["DMSO (local)", "Dimethyl Sulfone"]


def test_suggest_without_query_lists_the_vocabulary_only(client, monkeypatch):
    test_client, local = client
    local.append(DMSO_SUGGESTION)
    monkeypatch.setattr(pubchem, "search_pubchem", lambda query: pytest.fail("PubChem asked"))
    assert test_client.get("/pubchem/chemicals?q=").get_json()["hits"]["hits"] == [DMSO_SUGGESTION]


def test_suggest_survives_a_down_pubchem(client, monkeypatch):
    test_client, local = client
    local.append(DMSO_SUGGESTION)

    def down(query):
        raise pubchem.PubChemError("down")

    monkeypatch.setattr(pubchem, "search_pubchem", down)
    assert test_client.get("/pubchem/chemicals?q=dmso").get_json()["hits"]["hits"] == [DMSO_SUGGESTION]


def test_read_endpoint(client, pubchem_api):
    test_client, _ = client
    pubchem_api[0]["inchikey/IAZDPXIOMUYVGZ-UHFFFAOYSA-N"] = (200, properties(DMSO))
    assert test_client.get(f"/pubchem/chemicals/{DMSO_ITEM['id']}").get_json() == DMSO_SUGGESTION
    assert test_client.get("/pubchem/chemicals/inchikey:AAAAAAAAAAAAAA-BBBBBBBBBB-C").status_code == 404


class FakeService:
    def __init__(self, existing=()):
        self.existing, self.created = set(existing), []
        self.indexer = SimpleNamespace(refresh=lambda: None)

    def read(self, identity, id_):
        if id_ not in self.existing:
            raise PIDDoesNotExistError("v", id_[1])

    def create(self, identity, data):
        self.created.append(data)


@pytest.fixture
def service(monkeypatch):
    fake = FakeService()
    monkeypatch.setattr("invenio_vocabularies.proxies.current_service", fake)
    return fake


def test_creates_a_missing_pubchem_chemical(service, monkeypatch):
    monkeypatch.setattr(pubchem, "get_pubchem", lambda inchikey: DMSO_ITEM)
    ensure_pubchem_chemical(DMSO_ITEM["id"])
    assert service.created == [DMSO_ITEM]


def test_leaves_existing_and_non_inchikey_chemicals(service, monkeypatch):
    monkeypatch.setattr(pubchem, "get_pubchem", lambda inchikey: pytest.fail("PubChem asked"))
    service.existing.add(("chemicals", DMSO_ITEM["id"]))
    ensure_pubchem_chemical(DMSO_ITEM["id"])
    ensure_pubchem_chemical("87935ca9-c364-48d2-b623-5308ec7324b9")  # a manual chemical
    assert service.created == []


def test_unknown_chemical_is_reported(service, monkeypatch):
    def missing(inchikey):
        raise pubchem.PubChemNotFoundError(inchikey)

    monkeypatch.setattr(pubchem, "get_pubchem", missing)
    with pytest.raises(ma.ValidationError, match="is not in PubChem"):
        ensure_pubchem_chemical(DMSO_ITEM["id"])


class Chemical(AutoCreateChemicalMixin):
    basic_information = ma.fields.Dict(required=True)
    name = ma.fields.String()


def test_a_chemical_that_can_not_be_created_keeps_the_rest_of_the_entity(service, monkeypatch):
    def down(inchikey):
        raise pubchem.PubChemError("down")

    monkeypatch.setattr(pubchem, "get_pubchem", down)
    with pytest.raises(ma.ValidationError) as error:
        Chemical().load({"basic_information": {"id": DMSO_ITEM["id"]}, "name": "DMSO"})
    assert error.value.messages["basic_information"] == [f"Could not fetch chemical {DMSO_ITEM['id']} from PubChem."]
    assert error.value.valid_data == {"name": "DMSO"}
