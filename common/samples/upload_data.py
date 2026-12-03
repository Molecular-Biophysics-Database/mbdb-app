"""Upload sample records (MST, BLI, MP, ...; the model is taken from each one's "$schema") as drafts:

    invenio shell common/samples/upload_data.py <record.json or folder>... [owner email]

A folder means the ``*-converted.json`` files in it and below; without any record, all of
common/samples. Each run creates new drafts. Without an owner email the drafts belong to the
system user, so nobody can edit them in the UI. A record that fails is reported and skipped.

Invenio never creates vocabulary items on its own, so vocabulary items the record references
but that do not exist yet are created first, from the data embedded in the record:
affiliations, funders and awards (id, name/number/title), chemicals (title, formula,
weight, ...) and organisms (title, rank).
"""

import json
import sys
from pathlib import Path

import idutils

from invenio_access.permissions import system_identity
from invenio_accounts.models import User
from invenio_db import db
from invenio_pidstore.errors import PIDDoesNotExistError
from invenio_records_resources.proxies import current_service_registry
from invenio_vocabularies.proxies import current_service as vocabulary_service
from invenio_vocabularies.records.api import Vocabulary
from oarepo_runtime import current_runtime
from oarepo_runtime.typing import record_from_result
from sqlalchemy.orm.exc import NoResultFound


def _chemical(item):
    custom_fields = {
        key: item[key]
        for key in ("chemical_formula", "molecular_weight", "additional_identifiers")
        if key in item
    }
    return {"id": item["id"], "title": item["title"], "custom_fields": custom_fields}


def _organism(item):
    vocabulary_item = {"id": item["id"], "title": item["title"]}
    if item.get("rank"):
        vocabulary_item["props"] = {"rank": item["rank"].lower()}
    return vocabulary_item


# vocabulary type and converter from embedded record data, by vocabulary item id prefix
VOCABULARY_ITEM_BUILDERS = {
    "inchikey:": ("chemicals", _chemical),
    "taxid:": ("organisms", _organism),
}


def referenced_vocabulary_items(data):
    """Yield (vocabulary type, vocabulary item) for every chemical/organism in the record."""
    if isinstance(data, dict):
        item_id = data.get("id")
        if isinstance(item_id, str) and "title" in data:
            for prefix, (vocabulary_type, build) in VOCABULARY_ITEM_BUILDERS.items():
                if item_id.startswith(prefix):
                    yield vocabulary_type, build(data)
        for value in data.values():
            yield from referenced_vocabulary_items(value)
    elif isinstance(data, list):
        for value in data:
            yield from referenced_vocabulary_items(value)


def create_missing_vocabulary_items(data, uow=None):
    """Create referenced chemicals/organisms that are not in the vocabularies yet."""
    created = []
    seen = set()
    for vocabulary_type, item in referenced_vocabulary_items(data):
        key = (vocabulary_type, item["id"])
        if key in seen:
            continue
        seen.add(key)
        try:
            Vocabulary.pid.resolve(key)
        except PIDDoesNotExistError:
            vocabulary_service.create(system_identity, {**item, "type": vocabulary_type}, uow=uow)
            created.append(key)
    return created


def _ror(ror_id):
    # rdm-12 also had affiliations made up locally, with a uuid written as "ror:<uuid>"
    return [{"identifier": ror_id, "scheme": "ror"}] if idutils.is_ror(ror_id) else []


def _organization(item):
    # the vocabulary pages list items by title, as common.ror.get_ror writes it
    return {"id": item["id"], "name": item["name"], "title": {"en": item["name"]}, "identifiers": _ror(item["id"])}


def referenced_dedicated_items(data, parent_key=None):
    """Yield (service id, item) for affiliations, funders and awards referenced by the record.

    These are Invenio's dedicated vocabularies (own services), referenced as
    {"id", "name"} in "affiliations" lists, and as "funder" / "award" in funding.
    """
    if isinstance(data, dict):
        if parent_key == "affiliations" and "id" in data and "name" in data:
            yield "affiliations", _organization(data)
        if "funder" in data and "id" in data["funder"]:
            funder = data["funder"]
            yield "funders", _organization(funder)
            award = data.get("award")
            if award and "id" in award:
                yield "awards", {
                    "id": award["id"],
                    "number": award["number"],
                    "title": award["title"],
                    "funder": {"id": funder["id"]},
                }
        for key, value in data.items():
            yield from referenced_dedicated_items(value, key)
    elif isinstance(data, list):
        for value in data:
            yield from referenced_dedicated_items(value, parent_key)


def create_missing_dedicated_items(data, uow=None):
    """Create referenced affiliations, funders and awards that do not exist yet."""
    created = []
    items = {}
    for service_id, item in referenced_dedicated_items(data):
        items.setdefault((service_id, item["id"]), item)
    # funders before awards: an award must reference an existing funder
    for service_id in ("affiliations", "funders", "awards"):
        service = current_service_registry.get(service_id)
        for (item_service_id, item_id), item in items.items():
            if item_service_id != service_id:
                continue
            try:
                service.read(system_identity, item_id)
            except (PIDDoesNotExistError, NoResultFound):
                service.create(system_identity, item, uow=uow)
                created.append((service_id, item_id))
    return created


def upload(path, owner_email=None, uow=None):
    with open(path) as f:
        data = json.load(f)
    created = create_missing_dedicated_items(data, uow=uow) + create_missing_vocabulary_items(data, uow=uow)
    for vocabulary_type, item_id in created:
        print(f"created {vocabulary_type} vocabulary item {item_id}")
    # "local://bli-1.0.0.json" -> "bli"
    service = current_runtime.models[data["$schema"].removeprefix("local://").split("-")[0]].service
    # created by the system (users need a community/workflow to create records),
    # then handed over to the owner so they can edit it in the UI
    result = service.create(system_identity, data, uow=uow)
    if owner_email:
        owner = User.query.filter_by(email=owner_email).one()
        draft = record_from_result(result)
        draft.parent.access.owned_by = owner
        draft.parent.commit()
        db.session.commit()
        service.indexer.index(draft)
    return result


def record_paths(args):
    """The record files: the given ones, the converted records in given folders, or all samples."""
    paths = []
    for arg in args or [Path(__file__).parent]:
        path = Path(arg)
        paths.extend(sorted(path.rglob("*-converted.json")) if path.is_dir() else [path])
    return paths


if __name__ == "__main__":
    owners = [arg for arg in sys.argv[1:] if "@" in arg]
    paths = record_paths([arg for arg in sys.argv[1:] if "@" not in arg])
    failed = []
    for path in paths:
        print(f"== {path}")
        try:
            result = upload(path, owner_email=owners[0] if owners else None)
        except Exception as e:  # report and go on with the other records
            db.session.rollback()
            failed.append(path)
            print(f"FAILED: {type(e).__name__}: {e}")
            continue
        links = result.data["links"]
        print(f"record:  {result.id}")
        print(f"edit:    {links['self_html']}")
        print(f"preview: {links['preview_html']}")
        print(f"API:     {links['self']}")
    print(f"{len(paths) - len(failed)} of {len(paths)} records uploaded")
    if failed:
        sys.exit(1)
