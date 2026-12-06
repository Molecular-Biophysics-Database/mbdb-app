"""A chemical entered by hand becomes a chemicals vocabulary item (common.vocabularies); no services needed."""

from types import SimpleNamespace

import marshmallow as ma
import pytest

from common.vocabularies import AutoCreateChemicalMixin, manual_chemical_reference

MANUAL = {
    "title": {"en": " my  lipid mix "},
    "chemical_formula": "C42H82NO8P",
    "molecular_weight": {"value": 760.1, "unit": "g/mol"},
    "additional_identifiers": [],
}
FACTS = {"chemical_formula": "C42H82NO8P", "molecular_weight": {"value": 760.1, "unit": "g/mol"}}


class FakeService:
    def __init__(self, hits=()):
        self.hits, self.created = list(hits), []
        self.indexer = SimpleNamespace(refresh=lambda: None)

    def search(self, identity, type, params):
        assert type == "chemicals"
        return SimpleNamespace(hits=self.hits)

    def create(self, identity, data):
        self.created.append(data)
        return SimpleNamespace(id=data["id"])


@pytest.fixture
def service(monkeypatch):
    fake = FakeService()
    monkeypatch.setattr("invenio_vocabularies.proxies.current_service", fake)
    return fake


def test_creates_an_item_with_the_facts_in_custom_fields(service):
    ref = manual_chemical_reference(MANUAL)
    (item,) = service.created
    assert ref == {"id": item["id"]}
    assert item["type"] == "chemicals"
    assert item["title"] == {"en": "my lipid mix"}  # whitespace normalized
    assert item["custom_fields"] == FACTS  # empty facts left out


def test_reuses_an_item_with_the_same_title_and_facts(service):
    service.hits = [{"id": "abc", "title": {"en": "My Lipid Mix"}, "custom_fields": FACTS}]
    assert manual_chemical_reference(MANUAL) == {"id": "abc"}
    assert service.created == []


def test_same_title_other_facts_is_a_new_item(service):
    service.hits = [{"id": "abc", "title": {"en": "my lipid mix"}, "custom_fields": {"chemical_formula": "X"}}]
    assert manual_chemical_reference(MANUAL)["id"] != "abc"
    assert len(service.created) == 1


class Base(ma.Schema):
    basic_information = ma.fields.Dict()


class Schema(AutoCreateChemicalMixin, Base):
    pass


@pytest.mark.parametrize(
    "value",
    [{"id": "inchikey:WATER"}, {"chemical_formula": "X"}, {"title": {"en": "  "}}],
)
def test_picked_or_untitled_values_are_left_to_the_relation(service, value):
    assert Schema().load({"basic_information": value}) == {"basic_information": value}
    assert service.created == []


def test_the_mixin_stores_only_the_reference(service):
    loaded = Schema().load({"basic_information": MANUAL})
    assert loaded == {"basic_information": {"id": service.created[0]["id"]}}
