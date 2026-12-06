"""Vocabulary helpers of the mbdb models.

The search mapping for vocabulary custom fields (VOCABULARIES_CF) and the
marshmallow schema mixins registered in the model YAML through
``marshmallow_schema_mixins``.
"""

from __future__ import annotations

import re
import uuid
from typing import TYPE_CHECKING, Any

import marshmallow
from flask import current_app
from invenio_rdm_records.services.schemas.metadata import FundingSchema
from invenio_search import current_search_client
from invenio_search.utils import build_alias_name
from invenio_vocabularies.records.api import Vocabulary

if TYPE_CHECKING:
    from collections.abc import Callable


def init_vocabularies_custom_fields_mapping() -> None:
    """Add VOCABULARIES_CF fields to the (strict) vocabularies index mapping.

    Neither invenio nor oarepo creates this mapping, so without it indexing of any
    vocabulary item with custom_fields (e.g. chemicals) fails. Registered as an
    ``oarepo.cli.search.init`` entry point, so it runs on ``invenio index init``.
    """
    custom_fields = current_app.config.get("VOCABULARIES_CF", [])
    if not custom_fields:
        return
    current_search_client.indices.put_mapping(
        index=build_alias_name(Vocabulary.index._name),  # noqa: SLF001
        body={
            "properties": {
                "custom_fields": {
                    "type": "object",
                    "properties": {cf.name: cf.mapping for cf in custom_fields},
                }
            }
        },
    )


def ensure_affiliation_id(value: dict[str, Any]) -> dict[str, Any]:
    """Return ``value`` with an ``id`` that resolves as an ``affiliations`` vocabulary item.

    The deposit form's affiliation picker searches the live ROR API, so a picked organization
    may not be in the local vocabulary dump yet. If the id does not resolve, the organization is
    fetched from ROR (``common.ror.get_ror``) and created, in the same shape the dump loads.
    The input dict is not modified.
    """
    if not value.get("id"):
        return value

    # Imported here, like everything below that needs the application context.
    from common.ror import RORError, RORNotFoundError, get_ror

    vocabulary_id = value["id"]
    try:
        _ensure_vocabulary_item("affiliations", vocabulary_id, get_ror)
    except RORNotFoundError as e:
        raise marshmallow.ValidationError(
            {"affiliations": [f"Affiliation {vocabulary_id} is not in the ROR registry."]}
        ) from e
    except RORError as e:
        raise marshmallow.ValidationError(
            {"affiliations": [f"Could not fetch affiliation {vocabulary_id} from ROR."]}
        ) from e
    return value


def _ensure_vocabulary_item(
    vocabulary: str, item_id: str, fetch: Callable[[str], dict[str, Any]]
) -> None:
    """Create an item of a built-in vocabulary (it has its own service) unless it exists."""
    from invenio_access.permissions import system_identity
    from invenio_pidstore.errors import PIDDoesNotExistError
    from sqlalchemy.exc import NoResultFound

    service = getattr(current_app.extensions["invenio-vocabularies"], f"{vocabulary}_service")
    try:
        service.read(system_identity, item_id)
    except (PIDDoesNotExistError, NoResultFound):
        service.create(system_identity, fetch(item_id))


ROR_ID = re.compile(r"^0[a-z0-9]{6}[0-9]{2}$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def organization_reference(value: dict[str, Any]) -> dict[str, Any]:
    """Return ``{ id }`` of an ``affiliations`` vocabulary item for an organization: from ROR, an
    existing item, or a new custom item (``common.ror.create_custom``) for a name not in ROR.

    A ``name`` that is a ROR id or an item's uuid is taken as the id: invenio's community settings form
    sends what it did not suggest itself as ``{ name }`` (ui: mbdb/communities/MetadataOrganizations).
    """
    from common.ror import create_custom

    item_id = value.get("id")
    name = " ".join(str(value.get("name") or "").split())
    if not item_id and (ROR_ID.match(name) or UUID.match(name)):
        item_id = name
    if item_id:
        try:
            ensure_affiliation_id({"id": item_id})
            return {"id": item_id}
        except marshmallow.ValidationError:
            if not name or name == item_id:
                raise
    if not name:
        raise marshmallow.ValidationError({"organizations": ["An organization needs a name."]})
    return {"id": create_custom("affiliations", name)["id"]}


class AutoCreateAffiliationsMixin(marshmallow.Schema):
    """Schema mixin for a person: creates missing affiliations from ROR.

    The affiliation picker writes ``{ id }`` references to ROR organizations that may not be in the
    local ``affiliations`` vocabulary yet. Before loading, this mixin creates each missing item
    from the ROR API (see ``ensure_affiliation_id``), so the pid relation that follows in the
    MRO resolves like any dumped affiliation.

    A saved affiliation comes back from the API dereferenced (``id``, ``name``, ``identifiers``),
    and the deposit form sends it back as it got it. Invenio's ``AffiliationRelationSchema``
    declares ``identifiers`` dump-only, so loading it fails with "Unknown field."; an affiliation
    with an ``id`` is therefore reduced to ``{ id }`` (the relation dereferences the rest again).
    """

    def load(self, data: Any, **kwargs: Any) -> Any:
        """Create every missing affiliation before the relation schema loads.

        An affiliation that can not be created is reported and left out; without ``valid_data``
        on the error, marshmallow would drop the whole person from a saved draft.
        """
        errors: list[str] = []
        if isinstance(data, dict) and isinstance(data.get("affiliations"), list):
            affiliations = []
            for affiliation in data["affiliations"]:
                if not isinstance(affiliation, dict):
                    affiliations.append(affiliation)
                    continue
                try:
                    affiliations.append(_affiliation_reference(ensure_affiliation_id(affiliation)))
                except marshmallow.ValidationError as e:
                    errors += e.normalized_messages()["affiliations"]
            data = {**data, "affiliations": affiliations}
            if errors and not affiliations:
                del data["affiliations"]
        try:
            loaded = super().load(data, **kwargs)
        except marshmallow.ValidationError as e:
            if not errors:
                raise
            messages = e.normalized_messages()
            messages.setdefault("affiliations", errors)
            raise marshmallow.ValidationError(messages, valid_data=e.valid_data) from e
        if errors:
            raise marshmallow.ValidationError({"affiliations": errors}, valid_data=loaded)
        return loaded


CHEMICAL_FACTS = ("chemical_formula", "molecular_weight", "additional_identifiers")


def manual_chemical_reference(value: dict[str, Any]) -> dict[str, Any]:
    """Return ``{ id }`` of a ``chemicals`` item for a chemical entered by hand (a title, no id).

    The deposit form's "Enter manually" writes ``{ title: { en }, chemical_formula, molecular_weight,
    additional_identifiers }`` for a chemical PubChem does not have. As in rdm-12 any depositor may add
    a chemical: the item is created (as the system) with the facts in its custom_fields, or an existing
    item with the same title and facts is reused, so a chemical copied within a record is created once.
    """
    from invenio_access.permissions import system_identity
    from invenio_vocabularies.proxies import current_service

    title = " ".join(str((value.get("title") or {}).get("en") or "").split())
    custom_fields = {key: value[key] for key in CHEMICAL_FACTS if value.get(key) not in (None, "", [], {})}
    hits = current_service.search(
        system_identity, type="chemicals", params={"q": f'title.en:"{title}"', "size": 100}
    ).hits
    for hit in hits:
        if hit["title"].get("en", "").casefold() == title.casefold() and (hit.get("custom_fields") or {}) == custom_fields:
            return {"id": hit["id"]}
    item = current_service.create(
        system_identity,
        {"id": str(uuid.uuid4()), "type": "chemicals", "title": {"en": title}, "custom_fields": custom_fields},
    )
    current_service.indexer.refresh()  # the next copy of the chemical in the same record finds it
    return {"id": item.id}


def ensure_pubchem_chemical(chemical_id: str) -> None:
    """Create a ``chemicals`` item from PubChem for an InChIKey id that is not in the vocabulary yet.

    The chemical picker offers PubChem's compounds next to the vocabulary's (``common.pubchem``);
    other ids (the vocabulary's, a manual chemical's uuid) are left to the relation.
    """
    from invenio_access.permissions import system_identity
    from invenio_pidstore.errors import PIDDoesNotExistError
    from invenio_vocabularies.proxies import current_service

    from common.pubchem import INCHIKEY, PubChemError, PubChemNotFoundError, get_pubchem

    if not chemical_id.startswith("inchikey:") or not INCHIKEY.match(chemical_id):
        return
    try:
        current_service.read(system_identity, ("chemicals", chemical_id))
        return
    except PIDDoesNotExistError:
        pass
    try:
        current_service.create(system_identity, get_pubchem(chemical_id))
    except PubChemNotFoundError as e:
        raise marshmallow.ValidationError(f"Chemical {chemical_id} is not in PubChem.") from e
    except PubChemError as e:
        raise marshmallow.ValidationError(f"Could not fetch chemical {chemical_id} from PubChem.") from e
    current_service.indexer.refresh()  # the next copy of the chemical in the same record finds it


class AutoCreateChemicalMixin(marshmallow.Schema):
    """Schema mixin for a chemical: makes its ``basic_information`` a ``chemicals`` item.

    A chemical picked from PubChem (an ``inchikey:`` id not in the vocabulary yet) is created from
    PubChem; one entered by hand (a title, no id) is created from what was entered. Without it the
    vocabulary relation can not load either. A value without a title is left to the relation, which
    reports it as before. A chemical that can not be created is reported and left out, the rest of
    the entity still loads (without ``valid_data`` marshmallow would drop it from a saved draft).
    """

    def load(self, data: Any, **kwargs: Any) -> Any:
        """Create the chemical's vocabulary item before the relation loads it."""
        value = data.get("basic_information") if isinstance(data, dict) else None
        try:
            if isinstance(value, dict) and value.get("id"):
                ensure_pubchem_chemical(value["id"])
            elif isinstance(value, dict) and (value.get("title") or {}).get("en", "").strip():
                data = {**data, "basic_information": manual_chemical_reference(value)}
        except marshmallow.ValidationError as e:
            messages = {"basic_information": e.messages}
            rest = {key: v for key, v in data.items() if key != "basic_information"}
            try:
                loaded = super().load(rest, **kwargs)
            except marshmallow.ValidationError as rest_error:
                raise marshmallow.ValidationError(
                    {**rest_error.normalized_messages(), **messages}, valid_data=rest_error.valid_data
                ) from e
            raise marshmallow.ValidationError(messages, valid_data=loaded) from e
        return super().load(data, **kwargs)


def _affiliation_reference(value: dict[str, Any]) -> dict[str, Any]:
    """Return ``{ id }`` for a vocabulary affiliation; a free-text one (no id) unchanged."""
    return {"id": value["id"]} if value.get("id") else value


def _ensure_funder(funder_id: str) -> None:
    from common.ror import RORError, RORNotFoundError, get_ror

    try:
        _ensure_vocabulary_item("funders", funder_id, get_ror)
    except RORNotFoundError as e:
        raise marshmallow.ValidationError(f"Funder {funder_id} is not in the ROR registry.") from e
    except RORError as e:
        raise marshmallow.ValidationError(f"Could not fetch funder {funder_id} from ROR.") from e


def _ensure_award(award_id: str) -> None:
    from common.openaire import OpenAIREError, OpenAIRENotFoundError, get_award

    def fetch(item_id: str) -> dict[str, Any]:
        payload = get_award(item_id)
        _ensure_funder(payload["funder"]["id"])  # the award refers to it
        return payload

    try:
        _ensure_vocabulary_item("awards", award_id, fetch)
    except OpenAIRENotFoundError as e:
        raise marshmallow.ValidationError(f"Award {award_id} is not in OpenAIRE.") from e
    except OpenAIREError as e:
        raise marshmallow.ValidationError(f"Could not fetch award {award_id} from OpenAIRE.") from e


class AutoCreateFundingSchema(FundingSchema):
    """Funding reference: creates a missing funder (from ROR) and award (from OpenAIRE).

    A custom award (number and title, no id) is loaded as it is.
    """

    def load(self, data: Any, **kwargs: Any) -> Any:
        """Create the missing items before the relations load; the unavailable ones are left out."""
        errors: dict[str, list[str]] = {}
        if isinstance(data, dict):
            data = dict(data)
            for key, ensure in (("funder", _ensure_funder), ("award", _ensure_award)):
                value = data.get(key)
                if not isinstance(value, dict) or not value.get("id"):
                    continue
                try:
                    ensure(value["id"])
                    # a saved reference comes back dereferenced, its other keys are not loadable
                    data[key] = {"id": value["id"]}
                except marshmallow.ValidationError as e:
                    errors[key] = e.messages
                    del data[key]
        try:
            loaded = super().load(data, **kwargs)
        except marshmallow.ValidationError as e:
            if not errors:
                raise
            messages = {**e.normalized_messages(), **errors}
            raise marshmallow.ValidationError(messages, valid_data=e.valid_data) from e
        if errors:
            raise marshmallow.ValidationError(errors, valid_data=loaded)
        return loaded
