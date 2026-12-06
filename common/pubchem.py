#
# SPDX-FileCopyrightText: 2026 CESNET z.s.p.o.
# SPDX-License-Identifier: MIT
#
"""Live PubChem lookup of chemicals (parity with mbdb-app-rdm-12's PubChemService).

The chemicals vocabulary keeps only the chemicals already used; the deposit form's chemical
picker searches it and PubChem together through the blueprint below, so the browser never
talks to PubChem directly. A chemical picked from PubChem is created in the vocabulary when the
record is saved (``common.vocabularies.AutoCreateChemicalMixin``), with its title, formula,
molecular weight (g/mol) and CID taken from PubChem.

rdm-12 searched PubChem's ``name_type=word``, which takes half a minute and then fails for
common words ("acid"); here PubChem's autocomplete gives the names, each looked up by its
complete name (both answer in well under a second).
"""

from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING, Any
from urllib.parse import quote

import requests
from flask import Blueprint, current_app, jsonify, request

if TYPE_CHECKING:
    from flask import Flask

PUBCHEM_URL = "https://pubchem.ncbi.nlm.nih.gov/rest"
PROPERTIES = "Title,MolecularFormula,MolecularWeight,InChIKey"
NOT_FOUND = 404
TIMEOUT = 10
# PubChem allows 5 requests per second
SUGGESTIONS = 5
LOCAL_HITS = 20

INCHIKEY = re.compile(r"^(?:inchikey:)?([A-Z]{14}-[A-Z]{10}-[A-Z])$")


class PubChemError(Exception):
    """PubChem could not be reached or answered with an error."""


class PubChemNotFoundError(PubChemError):
    """PubChem has no compound for the given name or InChIKey."""


def _get(path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    try:
        response = requests.get(f"{PUBCHEM_URL}/{path}", params=params, timeout=TIMEOUT)
        if response.status_code == NOT_FOUND:
            raise PubChemNotFoundError(f"PubChem has no compound for {path}")
        response.raise_for_status()
        return response.json()
    except requests.RequestException as e:
        raise PubChemError(f"PubChem request failed: {e}") from e


def _compounds(path: str) -> list[dict[str, Any]]:
    """Return the complete compounds of a property request.

    PubChem marks a non-preferred duplicate compound (e.g. 5'-GMP) by leaving out its title.
    """
    properties = _get(f"pug/compound/{path}/property/{PROPERTIES}/JSON").get("PropertyTable", {})
    return [c for c in properties.get("Properties") or [] if all(c.get(k) for k in ("CID", "Title", "InChIKey"))]


def _facts(compound: dict[str, Any]) -> dict[str, Any]:
    facts: dict[str, Any] = {"additional_identifiers": [f"cid:{compound['CID']}"]}
    if compound.get("MolecularFormula"):
        facts["chemical_formula"] = compound["MolecularFormula"]
    if compound.get("MolecularWeight"):
        facts["molecular_weight"] = {"value": float(compound["MolecularWeight"]), "unit": "g/mol"}
    return facts


def chemical_payload(compound: dict[str, Any]) -> dict[str, Any]:
    """Convert a PubChem compound to a chemicals vocabulary item (the shape of app_data's chemicals.yaml)."""
    return {
        "id": f"inchikey:{compound['InChIKey']}",
        "type": "chemicals",
        "title": {"en": compound["Title"]},
        "custom_fields": _facts(compound),
    }


def _suggestion(item: dict[str, Any]) -> dict[str, Any]:
    """Convert a vocabulary item to a dropdown suggestion (as the vocabulary API's ui serialization)."""
    return {"id": item["id"], "title_l10n": item["title"].get("en"), "custom_fields": item.get("custom_fields") or {}}


def get_pubchem(inchikey: str) -> dict[str, Any]:
    """Fetch one compound by its InChIKey (with or without the ``inchikey:`` prefix), as a vocabulary item."""
    match = INCHIKEY.match(inchikey)
    if not match:
        raise PubChemNotFoundError(f"{inchikey} is not an InChIKey")
    compounds = _compounds(f"inchikey/{match.group(1)}")
    if not compounds:
        raise PubChemNotFoundError(f"PubChem has no compound {inchikey}")
    return chemical_payload(compounds[0])


def _by_name(name: str) -> dict[str, Any] | None:
    try:
        compounds = _compounds(f"name/{quote(name, safe='')}")
    except PubChemNotFoundError:
        return None
    return chemical_payload(compounds[0]) if compounds else None


def search_pubchem(query: str) -> list[dict[str, Any]]:
    """Search PubChem by a (partial) name or an InChIKey, as dropdown suggestions."""
    if INCHIKEY.match(query):
        try:
            return [_suggestion(get_pubchem(query))]
        except PubChemNotFoundError:
            return []
    data = _get(f"autocomplete/compound/{quote(query, safe='')}/json", params={"limit": SUGGESTIONS})
    names = (data.get("dictionary_terms") or {}).get("compound") or []
    with ThreadPoolExecutor(max_workers=SUGGESTIONS) as pool:
        items = [item for item in pool.map(_by_name, names) if item]
    seen: set[str] = set()
    return [_suggestion(i) for i in items if not (i["id"] in seen or seen.add(i["id"]))]


def search_local(query: str) -> list[dict[str, Any]]:
    """Search the chemicals vocabulary, as dropdown suggestions; an empty query lists them all."""
    from invenio_access.permissions import system_identity
    from invenio_vocabularies.proxies import current_service

    params = {"suggest": query, "size": LOCAL_HITS} if query else {"size": LOCAL_HITS}
    return [_suggestion(item) for item in current_service.search(system_identity, type="chemicals", params=params).hits]


def create_blueprint(
    app: Flask,  # noqa: ARG001 -- part of the entry-point signature, the route needs no app state
) -> Blueprint:
    """Create the /api/pubchem/chemicals endpoints (RemoteSelectField shape), served under ``/api``."""
    blueprint = Blueprint("mbdb_pubchem", __name__)

    @blueprint.get("/pubchem/chemicals")
    def suggest() -> Any:
        """Return the vocabulary's chemicals first, then PubChem's that are not in it yet."""
        query = (request.args.get("q") or "").strip()
        local = search_local(query)
        if not query:
            return jsonify({"hits": {"hits": local}})
        try:
            remote = search_pubchem(query)
        except PubChemError:
            # A down PubChem must not break the form: only the vocabulary's chemicals are offered.
            current_app.logger.exception("PubChem chemical suggest failed")
            remote = []
        known = {hit["id"] for hit in local}
        return jsonify({"hits": {"hits": local + [hit for hit in remote if hit["id"] not in known]}})

    @blueprint.get("/pubchem/chemicals/<inchikey>")
    def read(inchikey: str) -> Any:
        """Return one PubChem compound by InChIKey.

        The form's title lookup for a chemical picked from PubChem, not in the vocabulary until the record is saved.
        """
        try:
            return jsonify(_suggestion(get_pubchem(inchikey)))
        except PubChemNotFoundError:
            return jsonify({"message": f"No PubChem compound {inchikey}"}), NOT_FOUND
        except PubChemError:
            current_app.logger.exception("PubChem chemical read failed")
            return jsonify({"message": "PubChem is unavailable"}), 502

    return blueprint
