"""DataCite metadata of MBDB records; run with pytest, no network or services needed."""

import json
from pathlib import Path

from common.datacite import DataCiteSchema, iso690_citation

SAMPLE = Path(__file__).parent.parent / "common/samples/mst/8djbh-4w835-converted.json"


def test_sample_record_matches_production_doi():
    record = json.loads(SAMPLE.read_text())
    # a dereferenced affiliation carries its ROR id in identifiers
    record["metadata"]["general_parameters"]["depositors"]["depositor"]["affiliations"][0]["identifiers"] = [
        {"scheme": "ror", "identifier": "00wzqmx94"}
    ]

    data = DataCiteSchema().dump(record)

    assert data["types"] == {"resourceTypeGeneral": "Dataset", "resourceType": "MST"}
    assert data["titles"] == [{"title": "Interaction of EL222 with DNA (light 30-min delay)"}]
    assert data["publisher"] == "MBDB"
    assert data["publicationYear"] == "2026"
    # the depositor is also the principal contact: listed once
    assert [c["name"] for c in data["creators"]] == ["Fuertes, Gustavo", "Pham, Phuong Ngoc"]
    fuertes, pham = data["creators"]
    assert fuertes["nameIdentifiers"][0]["nameIdentifier"] == "https://orcid.org/0000-0002-8564-8644"
    assert fuertes["affiliation"][0]["affiliationIdentifier"] == "https://ror.org/00wzqmx94"
    # without identifiers only the name is sent
    assert pham["affiliation"] == [{"name": "Czech Academy of Sciences, Institute of Biotechnology"}]
    assert data["rightsList"][0]["rightsUri"] == "https://creativecommons.org/publicdomain/zero/1.0/"
    assert data["fundingReferences"][0] == {
        "funderName": "Czech Science Foundation",
        "funderIdentifier": "https://ror.org/01pv73b02",
        "funderIdentifierType": "ROR",
        "awardNumber": "24-11819S",
        "awardTitle": "Time-resolved vibrational spectroscopy of proteins assisted by genetically encoded "
        "non-canonical amino acids",
    }


def test_restricted_record_without_license_gets_copyright():
    record = {
        "metadata": {
            "general_parameters": {
                "record_information": {"copyright": "The depositors retains copyright to the data files and metadata"}
            }
        }
    }
    data = DataCiteSchema().dump(record)
    assert data["rightsList"] == [{"rights": "The depositors retains copyright to the data files and metadata"}]
    assert data["fundingReferences"] == []
    assert data["creators"] == []


def test_iso690_citation():
    record = json.loads(SAMPLE.read_text())
    assert iso690_citation(record) == (
        "FUERTES, Gustavo; PHAM, Phuong Ngoc. Interaction of EL222 with DNA (light 30-min delay) [dataset]. MBDB, 2026."
    )
    record["pids"] = {"doi": {"identifier": "10.1234/abc"}}
    assert iso690_citation(record).endswith("MBDB, 2026. Available from: https://doi.org/10.1234/abc")
