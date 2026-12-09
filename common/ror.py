#
# SPDX-FileCopyrightText: 2026 CESNET z.s.p.o.
# SPDX-License-Identifier: MIT
#
"""Live ROR (Research Organization Registry) API: affiliation suggestions.

The affiliations vocabulary keeps a small local dump; the deposit form's
affiliation picker searches the live ROR API instead (parity with
mbdb-app-rdm-12). The blueprint below proxies the search and the read of one
organization (schema/API v2), so the browser never talks to api.ror.org directly — one place converts
the records, and the network stays server-side.

An affiliation picked this way is created in the local vocabulary when the
record is saved (``common.vocabularies.AutoCreateAffiliationsMixin``), so the
pid relation resolves and later reads show its title.

An organization that is not in ROR is added by the user ("Add new ...") and
stored right away as a custom item of the affiliations or funders vocabulary:
a uuid id and no ror identifier (the shape rdm-12's made-up affiliations are
imported in). The suggest endpoints offer these custom items before the ROR hits.
"""

from __future__ import annotations

import uuid
from typing import TYPE_CHECKING, Any

import requests
from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user

if TYPE_CHECKING:
    from flask import Flask

ROR_SEARCH_URL = "https://api.ror.org/v2/organizations"
ROR_NOT_FOUND = 404

# The affiliations vocabulary is Invenio's built-in one, so items created from
# ROR must match its record shape (see app_data/vocabularies/affiliations.yaml
# and its converter): name and title from the ROR display name, city/country
# into location_name/country_name, the ROR id as a ror-scheme identifier.
ROR_IDENTIFIER_SCHEME = "ror"

CUSTOM_HITS = 10
NAME_MAX_LENGTH = 250


class RORError(Exception):
    """The ROR API could not be reached or answered with an error."""


class RORNotFoundError(RORError):
    """The ROR API answered 404: no organization with the given id."""


def _ror_request(url: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    try:
        response = requests.get(url, params=params, timeout=10)
        if response.status_code == ROR_NOT_FOUND:
            raise RORNotFoundError(f"ROR API has no record for {url}")
        response.raise_for_status()
        return response.json()
    except requests.RequestException as e:
        raise RORError(f"ROR API request failed: {e}") from e


def ror_display_name(record: dict[str, Any]) -> str | None:
    """Return the display name of a ROR record: the ror_display name, else a label."""
    names = record.get("names") or []
    for name in names:
        if "ror_display" in (name.get("types") or []):
            return name.get("value")
    for name in names:
        if "label" in (name.get("types") or []):
            return name.get("value")
    return None


def _geonames(record: dict[str, Any]) -> dict[str, Any]:
    return (record.get("locations") or [{}])[0].get("geonames_details") or {}


def _ror_id(record: dict[str, Any]) -> str:
    """Return the bare ROR id of a record ('https://ror.org/02j46qs45' → '02j46qs45')."""
    return (record.get("id") or "").rstrip("/").rsplit("/", 1)[-1]


def _ror_suggestion(record: dict[str, Any]) -> dict[str, Any] | None:
    """Return a ROR record as a serialized vocabulary suggestion, or None without name/id."""
    name = ror_display_name(record)
    ror_id = _ror_id(record)
    if not name or not ror_id:
        return None
    geonames = _geonames(record)
    return {
        "id": ror_id,
        "title_l10n": name,
        "props": {
            "city": geonames.get("name"),
            "state": geonames.get("country_subdivision_name"),
            "country": geonames.get("country_name"),
        },
    }


def search_ror(query: str) -> list[dict[str, Any]]:
    """Search organizations by query, as serialized vocabulary suggestions."""
    data = _ror_request(ROR_SEARCH_URL, params={"query": query})
    return [hit for record in data.get("items") or [] if (hit := _ror_suggestion(record))]


def match_ror(name: str) -> dict[str, Any] | None:
    """Match a free-text organization name to ROR, as a suggestion; None unless ROR is confident.

    ROR's affiliation matching marks one hit ``chosen`` only when it is sure, so an ambiguous
    name ("Department of Chemistry") matches nothing rather than a wrong organization.
    """
    data = _ror_request(ROR_SEARCH_URL, params={"affiliation": name})
    for item in data.get("items") or []:
        if item.get("chosen"):
            return _ror_suggestion(item.get("organization") or {})
    return None


def read_ror(ror_id: str) -> dict[str, Any] | None:
    """Fetch one organization by its bare id, as a serialized vocabulary suggestion."""
    return _ror_suggestion(_ror_request(f"{ROR_SEARCH_URL}/{ror_id}"))


def get_ror(ror_id: str) -> dict[str, Any]:
    """Fetch one ROR organization by its bare id, as an affiliations vocabulary payload."""
    record = _ror_request(f"{ROR_SEARCH_URL}/{ror_id}")
    name = ror_display_name(record)
    if not name:
        raise RORError(f"ROR record {ror_id} has no display name")
    geonames = _geonames(record)
    payload: dict[str, Any] = {
        "id": _ror_id(record) or ror_id,
        "name": name,
        "title": {"en": name},
        "identifiers": [{"identifier": _ror_id(record) or ror_id, "scheme": ROR_IDENTIFIER_SCHEME}],
        "status": "active",
    }
    if geonames.get("name"):
        payload["location_name"] = geonames["name"]
    if geonames.get("country_name"):
        payload["country_name"] = geonames["country_name"]
    return payload


def _vocabulary_service(vocabulary: str) -> Any:
    return getattr(current_app.extensions["invenio-vocabularies"], f"{vocabulary}_service")


def _is_custom(item: dict[str, Any]) -> bool:
    return not any(i.get("scheme") == ROR_IDENTIFIER_SCHEME for i in item.get("identifiers") or [])


def _custom_suggestion(item: dict[str, Any]) -> dict[str, Any]:
    return {"id": item["id"], "title_l10n": item["name"], "props": {}}


def search_custom(vocabulary: str, query: str) -> list[dict[str, Any]]:
    """Search the custom (not from ROR) items of a vocabulary, as suggestions."""
    from invenio_access.permissions import system_identity

    result = _vocabulary_service(vocabulary).search(
        system_identity, params={"suggest": query, "size": CUSTOM_HITS}
    )
    return [_custom_suggestion(item) for item in result.hits if _is_custom(item)]


def create_custom(vocabulary: str, name: str) -> dict[str, Any]:
    """Create a custom item of a vocabulary, or return the custom item of the same name."""
    from invenio_access.permissions import system_identity

    for hit in search_custom(vocabulary, name):
        if hit["title_l10n"].casefold() == name.casefold():
            return hit
    item = _vocabulary_service(vocabulary).create(
        system_identity, {"id": str(uuid.uuid4()), "name": name, "title": {"en": name}}
    )
    return _custom_suggestion(item.to_dict())


def create_blueprint(
    app: Flask,  # noqa: ARG001 -- part of the entry-point signature, the route needs no app state
) -> Blueprint:
    """Create the /api/ror/affiliations and /api/ror/funders endpoints (RemoteSelectField shape).

    Registered under ``invenio_base.api_blueprints``: the WSGI dispatcher serves
    that app under ``/api``, so the rule itself carries only ``/ror/affiliations``.
    """
    blueprint = Blueprint("mbdb_ror", __name__)

    @blueprint.get("/ror/<any(affiliations, funders):vocabulary>")
    def suggest(vocabulary: str) -> Any:
        """Search the custom items and ROR by the dropdown's ?q=, return invenio-style hits."""
        query = (request.args.get("q") or "").strip()
        if not query:
            return jsonify({"hits": {"hits": []}})
        try:
            custom = search_custom(vocabulary, query)
        except Exception:  # noqa: BLE001 -- a broken index must not hide the ROR hits
            current_app.logger.exception("Custom %s suggest failed", vocabulary)
            custom = []
        try:
            hits = search_ror(query)
        except RORError:
            # A down ROR must not break the form: the dropdown shows no
            # ROR results, the error stays in the server log.
            current_app.logger.exception("ROR affiliation suggest failed")
            hits = []
        return jsonify({"hits": {"hits": custom + hits}})

    @blueprint.get("/ror/match")
    def match() -> Any:
        """Return the ROR organization a free-text ?affiliation= name surely is (ORCID prefill), else 404."""
        name = (request.args.get("affiliation") or "").strip()
        try:
            item = match_ror(name) if name else None
        except RORError:
            current_app.logger.exception("ROR affiliation match failed")
            return jsonify({"message": "ROR is unavailable"}), 502
        if item is None:
            return jsonify({"message": "No confident ROR match"}), ROR_NOT_FOUND
        return jsonify(item)

    @blueprint.post("/ror/<any(affiliations, funders):vocabulary>")
    def create(vocabulary: str) -> Any:
        """Add an organization that is not in ROR to the vocabulary; returns it as a suggestion."""
        if not current_user.is_authenticated:
            return jsonify({"message": "Log in to add an organization."}), 401
        name = " ".join(str((request.get_json(silent=True) or {}).get("name") or "").split())
        if not name or len(name) > NAME_MAX_LENGTH:
            return jsonify({"message": f"The name must have 1 to {NAME_MAX_LENGTH} characters."}), 400
        return jsonify(create_custom(vocabulary, name)), 201

    @blueprint.get("/ror/<any(affiliations, funders):vocabulary>/<ror_id>")
    def read_affiliation(vocabulary: str, ror_id: str) -> Any:  # noqa: ARG001 -- one ROR for both
        """Return one ROR organization (title_l10n, props) by its bare id.

        The form's title lookup falls back here when an affiliation id is not
        in the local vocabulary yet (picked from ROR, prefilled from ORCID, or
        sample data), so the name shows instead of the id.
        """
        try:
            item = read_ror(ror_id)
        except RORNotFoundError:
            item = None
        except RORError:
            current_app.logger.exception("ROR affiliation read failed")
            return jsonify({"message": "ROR is unavailable"}), 502
        if item is None:
            return jsonify({"message": f"No ROR organization {ror_id}"}), ROR_NOT_FOUND
        return jsonify(item)

    return blueprint
