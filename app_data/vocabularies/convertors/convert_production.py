"""Port the vocabularies of production MBDB (rdm-12, mbdb-data.org) to the rdm-14 fixtures.

    .venv/bin/python app_data/vocabularies/convertors/convert_production.py

Overwrites app_data/vocabularies/*.yaml. Needs internet access (mbdb-data.org, api.ror.org).
Ids follow common/samples/convert_production.py, so migrated records reference these items:
affiliations lose the "ror:" prefix, grants become funders (ROR) and awards "<funder ROR id>::<grant number>".
"""

import json
import re
import subprocess
import sys
from pathlib import Path

import idutils
import yaml

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from common.samples.convert_production import SPACED_ID, lookup_funder_ror  # noqa: E402

API = "https://mbdb-data.org/api/vocabularies/"
OUTPUT = ROOT / "app_data" / "vocabularies"

# rdm-12 vocabularies whose items are just id, title and props
PLAIN = ("instruments", "organisms", "products", "body_fluids", "cell_fractions", "environment_types")


def curl_json(url):
    # curl instead of urllib: python.org Python on macOS has no root certificates by default
    return json.loads(subprocess.check_output(["curl", "-sf", "--max-time", "60", url]))


def fetch(vocabulary):
    result = curl_json(f"{API}{vocabulary}?size=10000")
    items = result["hits"]["hits"]
    for item in items:  # as migrated records will reference them: "inchikey: X" -> "inchikey:X"
        item["id"] = SPACED_ID.sub(r"\1:", item["id"])
    assert len(items) == result["hits"]["total"], f"{vocabulary}: not all items fetched"
    # natural order of the ids: ins:2 before ins:10
    return sorted(items, key=lambda i: [int(p) if p.isdigit() else p for p in re.split(r"(\d+)", i["id"])])


def write(name, items):
    with open(OUTPUT / f"{name}.yaml", "w") as f:
        yaml.dump(items, f, sort_keys=False, allow_unicode=True)
    print(f"{name}: {len(items)}")


def plain(item):
    converted = {"id": item["id"], "title": item["title"]}
    if item.get("props"):
        converted["props"] = dict(sorted(item["props"].items()))
    return converted


def affiliation(item):
    affiliation_id = item["id"].removeprefix("ror:")
    name = item["title"]["en"].strip()
    converted = {"id": affiliation_id, "name": name, "title": {"en": name}}
    # rdm-12 also had affiliations made up locally, with a uuid written as "ror:<uuid>"
    if idutils.is_ror(affiliation_id):
        converted["identifiers"] = [{"identifier": affiliation_id, "scheme": "ror"}]
    converted["country_name"] = item["props"]["country"]
    converted["location_name"] = item["props"]["city"]
    converted["status"] = "active"
    return converted


def chemical(item):
    custom_fields = {key: item[key] for key in ("chemical_formula", "molecular_weight", "additional_identifiers") if key in item}
    return {"id": item["id"], "title": item["title"], "custom_fields": custom_fields}


def funders_and_awards(grants):
    funders, awards = {}, {}
    for grant in grants:
        funder_id, funder_name = lookup_funder_ror(grant["props"]["funder_name"])
        if funder_id not in funders:
            country = curl_json(f"https://api.ror.org/v2/organizations/{funder_id}")["locations"][0]
            funders[funder_id] = {
                "id": funder_id,
                "name": funder_name,
                "title": {"en": funder_name},
                "identifiers": [{"identifier": funder_id, "scheme": "ror"}],
                "country": country["geonames_details"]["country_code"],
            }
        number = str(grant["props"]["grant_id"]).strip()  # production has stray spaces (" LM2023042")
        award_id = f"{funder_id}::{number}"
        if award_id in awards:
            print(f"WARNING: grant {grant['id']} is a duplicate of award {award_id}, skipped")
            continue
        awards[award_id] = {
            "id": award_id,
            "number": number,
            "title": grant["title"],
            "funder": {"id": funder_id, "name": funder_name},
        }
    return list(funders.values()), list(awards.values())


if __name__ == "__main__":
    for vocabulary in PLAIN:
        write(vocabulary, [plain(item) for item in fetch(vocabulary)])
    write("affiliations", [affiliation(item) for item in fetch("affiliations")])
    write("chemicals", [chemical(item) for item in fetch("chemicals")])
    funders, awards = funders_and_awards(fetch("grants"))
    write("funders", funders)
    write("awards", awards)
