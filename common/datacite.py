"""DataCite metadata and DOI registration for the MBDB models.

MBDB records keep their citation metadata under ``metadata.general_parameters``, not in the
RDM fields (``metadata.title``, ``metadata.creators``, ...) that invenio-rdm-records' DataCite
serializer and provider read.
"""

from __future__ import annotations

from typing import Any

from flask_resources import BaseListSchema, MarshmallowSerializer
from flask_resources.serializers import BaseSerializerSchema, JSONSerializer
from invenio_i18n import lazy_gettext as _
from marshmallow import fields
from oarepo_doi.services.providers.client import DataCiteRecordAwareClient
from oarepo_doi.services.providers.provider import DataCiteRecordAwareProvider

ORCID_URL = "https://orcid.org/"
ROR_URL = "https://ror.org/"


def _general(obj: Any) -> dict[str, Any]:
    # obj is a record, a dumped record dict, or (for the concept DOI) a ChainObject over parent and record
    return (obj.get("metadata") or {}).get("general_parameters") or {}


def _record_information(obj: Any) -> dict[str, Any]:
    return _general(obj).get("record_information") or {}


def _orcids(person: dict[str, Any]) -> list[str]:
    """ORCIDs of a person; identifiers are stored as ``orcid:<id>``."""
    orcids = []
    for identifier in person.get("identifiers") or []:
        scheme, _sep, value = identifier.partition(":")
        if scheme.lower() == "orcid" and value:
            orcids.append(value)
    return orcids


def _affiliation(affiliation: dict[str, Any]) -> dict[str, Any]:
    result = {"name": affiliation.get("name") or affiliation.get("id")}
    # identifiers come from the dereferenced vocabulary item; auto-created ones may have no ROR id
    ror = next(
        (i["identifier"] for i in affiliation.get("identifiers") or [] if i.get("scheme") == "ror"),
        None,
    )
    if ror:
        result.update(
            affiliationIdentifier=f"{ROR_URL}{ror}",
            affiliationIdentifierScheme="ROR",
            schemeUri=ROR_URL,
        )
    return result


def _creator(person: dict[str, Any]) -> dict[str, Any]:
    family, given = person.get("family_name", ""), person.get("given_name", "")
    return {
        "name": f"{family}, {given}",
        "nameType": "Personal",
        "givenName": given,
        "familyName": family,
        "nameIdentifiers": [
            {"nameIdentifier": f"{ORCID_URL}{orcid}", "nameIdentifierScheme": "ORCID", "schemeUri": ORCID_URL}
            for orcid in _orcids(person)
        ],
        "affiliation": [_affiliation(a) for a in person.get("affiliations") or []],
    }


class DataCiteSchema(BaseSerializerSchema):
    """DataCite 4 JSON (REST API attributes) of an MBDB record.

    Matches what the production MBDB DOIs carry, plus the funding references.
    """

    types = fields.Method("get_types")
    titles = fields.Method("get_titles")
    creators = fields.Method("get_creators")
    publisher = fields.Method("get_publisher")
    publicationYear = fields.Method("get_publication_year")
    subjects = fields.Method("get_subjects")
    rightsList = fields.Method("get_rights")
    fundingReferences = fields.Method("get_funding")
    schemaVersion = fields.Constant("http://datacite.org/schema/kernel-4")

    def get_types(self, obj: Any) -> dict[str, Any]:
        info = _record_information(obj)
        return {"resourceTypeGeneral": info.get("resource_type_general"), "resourceType": info.get("resource_type")}

    def get_titles(self, obj: Any) -> list[dict[str, Any]]:
        return [{"title": _record_information(obj).get("title")}]

    def get_creators(self, obj: Any) -> list[dict[str, Any]]:
        """The depositor, principal contact and contributors, each person once."""
        depositors = _general(obj).get("depositors") or {}
        people = [depositors.get("depositor"), depositors.get("principal_contact"), *(depositors.get("contributors") or [])]
        creators, seen = [], set()
        for person in filter(None, people):
            key = tuple(_orcids(person)) or (person.get("family_name"), person.get("given_name"))
            if key not in seen:
                seen.add(key)
                creators.append(_creator(person))
        return creators

    def get_publisher(self, obj: Any) -> str | None:
        return _record_information(obj).get("publisher")

    def get_publication_year(self, obj: Any) -> str | None:
        info = _record_information(obj)
        date = info.get("date_available") or info.get("deposition_date")
        return date[:4] if date else None

    def get_subjects(self, obj: Any) -> list[dict[str, Any]]:
        subject = _record_information(obj).get("subject_category")
        return [{"subject": subject}] if subject else []

    def get_rights(self, obj: Any) -> list[dict[str, Any]]:
        info = _record_information(obj)
        license_ = info.get("license") or {}
        if license_.get("url"):
            return [{"rights": license_.get("name"), "rightsUri": license_["url"]}]
        return [{"rights": info["copyright"]}] if info.get("copyright") else []

    def get_funding(self, obj: Any) -> list[dict[str, Any]]:
        references = []
        for funding in _general(obj).get("funding_references") or []:
            funder, award = funding.get("funder") or {}, funding.get("award") or {}
            if not funder.get("id") and not funder.get("name"):
                continue  # funderName is required by DataCite
            reference = {"funderName": funder.get("name") or funder["id"]}
            if funder.get("id"):  # funder ids are ROR ids
                reference.update(funderIdentifier=f"{ROR_URL}{funder['id']}", funderIdentifierType="ROR")
            if award.get("number"):
                reference["awardNumber"] = award["number"]
            title = (award.get("title") or {}).get("en")
            if title:
                reference["awardTitle"] = title
            references.append(reference)
        return references


class DataCiteJSONSerializer(MarshmallowSerializer):
    """DataCite JSON serializer of MBDB records: the ``datacite`` export and DOI registration."""

    def __init__(self, **options: Any) -> None:
        """Constructor."""
        super().__init__(
            format_serializer_cls=JSONSerializer,
            object_schema_cls=DataCiteSchema,
            list_schema_cls=BaseListSchema,
            schema_kwargs={},
            **options,
        )


def iso690_citation(obj: Any) -> str:
    """ISO 690 citation from the DataCite fields, e.g. on the tombstone of a deleted record.

    FUERTES, Gustavo; PHAM, Phuong Ngoc. Title [dataset]. MBDB, 2026. Available from: https://doi.org/...
    """
    schema = DataCiteSchema()
    authors = "; ".join(
        ", ".join(filter(None, (c["familyName"].upper(), c["givenName"]))) for c in schema.get_creators(obj)
    )
    title = _record_information(obj).get("title") or ""
    published = ", ".join(filter(None, (schema.get_publisher(obj), schema.get_publication_year(obj))))
    citation = " ".join(f"{part}." for part in (authors, f"{title} [dataset]" if title else "", published) if part)
    doi = ((obj.get("pids") or {}).get("doi") or {}).get("identifier")
    return f"{citation} Available from: https://doi.org/{doi}" if doi else citation


class ISO690CitationSerializer:
    """``text/x-iso-690+plain``: oarepo-requests stores it as the tombstone's citation on deletion."""

    def serialize_object(self, obj: Any) -> str:
        return iso690_citation(obj)

    def serialize_object_list(self, obj_list: dict[str, Any]) -> str:
        return "\n".join(iso690_citation(hit) for hit in obj_list["hits"]["hits"])


class MbdbDataCiteProvider(DataCiteRecordAwareProvider):
    """oarepo-doi's provider, reading the MBDB metadata."""

    def validate(self, record: Any = None, identifier: Any = None, provider: Any = None, **kwargs: Any) -> Any:
        """Drop the RDM check of ``metadata.publisher``.

        MBDB's publisher is ``general_parameters.record_information.publisher``, which the model
        already requires.
        """
        _success, errors = super().validate(record, identifier=identifier, provider=provider, **kwargs)
        errors = [e for e in errors if e.get("field") != "metadata.publisher"]
        return not errors, errors


def _provider(**kwargs: Any) -> MbdbDataCiteProvider:
    return MbdbDataCiteProvider(
        "datacite",
        client=DataCiteRecordAwareClient("datacite", config_prefix="DATACITE"),
        **kwargs,
    )


# oarepo-doi adds its own providers only when no "datacite" provider is configured
RDM_PERSISTENT_IDENTIFIER_PROVIDERS = [
    _provider(serializer=DataCiteJSONSerializer(), label=_("DOI")),
]
RDM_PARENT_PERSISTENT_IDENTIFIER_PROVIDERS = [
    _provider(serializer=DataCiteJSONSerializer(), label=_("Concept DOI")),
]
