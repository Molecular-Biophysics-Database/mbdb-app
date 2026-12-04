"""DataCite metadata of MBDB records; run with pytest, no network or services needed."""

import json
from pathlib import Path

import pytest

from common.datacite import DataCiteSchema, iso690_citation

SAMPLES = Path(__file__).parent.parent / "common/samples"
# every ported method; the rdm-12 samples share the depositors and differ in the method
METHODS = ["MST", "BLI", "MP", "SPR", "ITC"]


def sample(method):
    return json.loads((SAMPLES / method.lower() / f"rdm12-{method}-converted.json").read_text())


def test_every_ported_method_is_covered():
    assert sorted(p.parent.name.upper() for p in SAMPLES.glob("*/rdm12-*-converted.json")) == sorted(METHODS)


@pytest.mark.parametrize("method", METHODS)
def test_sample_record(method):
    record = sample(method)
    general = record["metadata"]["general_parameters"]
    # a dereferenced affiliation carries its ROR id in identifiers
    general["depositors"]["depositor"]["affiliations"][0]["identifiers"] = [
        {"scheme": "ror", "identifier": "02hpadn98"}
    ]
    # the sample has no funding (rdm-12's were made-up OpenAIRE ids)
    general["funding_references"] = [
        {
            "funder": {"id": "01pv73b02", "name": "Czech Science Foundation"},
            "award": {"id": "01pv73b02::24-11819S", "number": "24-11819S", "title": {"en": "Award title"}},
        }
    ]

    data = DataCiteSchema().dump(record)

    assert data["types"] == {"resourceTypeGeneral": "Dataset", "resourceType": method}
    assert data["titles"] == [{"title": f"{method} measurement of hemoglobin serum elements"}]
    assert data["publisher"] == "MBDB"
    assert data["publicationYear"] == "2023"
    # depositor, principal contact and contributors
    assert [c["name"] for c in data["creators"]] == [
        "Mustermann, Max",
        "Carberry, Josiah",
        "Doe, Jane",
        "Doe, John",
    ]
    mustermann, carberry = data["creators"][:2]
    assert mustermann["affiliation"][0]["affiliationIdentifier"] == "https://ror.org/02hpadn98"
    assert carberry["nameIdentifiers"][0]["nameIdentifier"] == "https://orcid.org/0000-0002-1825-0097"
    # without identifiers only the name is sent
    assert carberry["affiliation"] == [{"name": "Brown University"}]
    assert data["rightsList"][0]["rightsUri"] == "https://creativecommons.org/publicdomain/zero/1.0/"
    assert data["fundingReferences"] == [
        {
            "funderName": "Czech Science Foundation",
            "funderIdentifier": "https://ror.org/01pv73b02",
            "funderIdentifierType": "ROR",
            "awardNumber": "24-11819S",
            "awardTitle": "Award title",
        }
    ]


@pytest.mark.parametrize("method", METHODS)
def test_depositor_listed_once(method):
    record = sample(method)
    depositors = record["metadata"]["general_parameters"]["depositors"]
    # the depositor is also the principal contact
    depositors["principal_contact"] = depositors["depositor"]
    names = [c["name"] for c in DataCiteSchema().dump(record)["creators"]]
    assert names == ["Mustermann, Max", "Doe, Jane", "Doe, John"]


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


@pytest.mark.parametrize("method", METHODS)
def test_iso690_citation(method):
    record = sample(method)
    assert iso690_citation(record) == (
        "MUSTERMANN, Max; CARBERRY, Josiah; DOE, Jane; DOE, John. "
        f"{method} measurement of hemoglobin serum elements [dataset]. MBDB, 2023."
    )
    record["pids"] = {"doi": {"identifier": "10.1234/abc"}}
    assert iso690_citation(record).endswith("MBDB, 2023. Available from: https://doi.org/10.1234/abc")
