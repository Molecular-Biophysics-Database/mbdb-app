"""Loading of entities of interest by the MST schema (from mbdb-app-rdm-12); no services needed."""

from copy import deepcopy

import marshmallow as ma
import pytest
from flask import Flask
from flask_babel import Babel

from models.mst import mst_model

SERUM = {
    "id": "eoi-human-serum",
    "name": "Human serum",
    "type": "Complex substance of biological origin",
    "derived_from": "Body fluid",
    "fluid": {"id": "serum"},
    "health_status": "Healthy",
    "source_organism": {"id": "taxid:12374"},
    "additional_specifications": ["Blood was drawn after 12 hours of fasting"],
    "preparation_protocol": [
        {
            "name": "Centrifugation",
            "description": "Tubes were centrifuged for 10 min at 1,300g at 4°C within 2 hours of collection",
        }
    ],
    "storage": {
        "temperature": {"value": -80, "unit": "°C"},
        "storage_preparation": [
            {
                "name": "Flash freezing in liquid nitrogen",
                "description": "Aliquotes were placed in liquid nitrogen for 5 min",
            }
        ],
    },
}

HEMOGLOBIN = {
    "id": "eoi-human-hemoglobin",
    "name": "human Hemoglobin",
    "type": "Molecular assembly",
    "external_databases": ["pdb:2HCO"],
    "molecular_weight": {"value": 64.5, "unit": "kDa"},
    "components": [
        {
            "name": "Hemoglobin subunit alpha",
            "type": "Polymer",
            "molecular_weight": {"value": 16, "unit": "kDa"},
            "copy_number": 2,
            "polymer_type": "polypeptide(L)",
            "source_organism": {"id": "taxid:12374"},
            "variant": "WT",
            "expression_source_type": "Natively",
            "external_databases": ["Uniprot:P69905"],
        },
        {
            "name": "Hemoglobin subunit beta",
            "type": "Polymer",
            "molecular_weight": {"value": 16, "unit": "kDa"},
            "copy_number": 2,
            "polymer_type": "polypeptide(L)",
            "source_organism": {"id": "taxid:12374"},
            "variant": "V2A",
            "modifications": {
                "biological_postprocessing": [{"position": "S10", "type": "Phosphorylation"}],
                "chemical": [
                    {
                        "type": "FITC labelling",
                        "protocol": [
                            {
                                "name": "Solubilise NHS-FITC",
                                "description": "100 % DMSO was added to make a 2 mM stock of NHS-FITC",
                            }
                        ],
                    }
                ],
            },
            "sequence": "MAHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLG",
            "expression_source_type": "Recombinantly",
            "external_databases": ["Uniprot:P68871"],
        },
    ],
}


@pytest.fixture(scope="module")
def entities_field():
    app = Flask(__name__)
    Babel(app)  # the schema's lazy messages; another test may have built them with the full app first
    with app.app_context():
        metadata = mst_model.MetadataSchema()
        yield metadata.fields["general_parameters"].schema.fields["entities_of_interest"]


def test_load(entities_field):
    entities = [SERUM, HEMOGLOBIN]
    assert entities_field.deserialize(deepcopy(entities)) == entities


def changed(entity, path, **values):
    entity = deepcopy(entity)
    target = entity
    for key in path:
        target = target[key]
    target.update(values)
    return entity


@pytest.mark.parametrize(
    "entity",
    [
        pytest.param(changed(SERUM, [], type="Unknown"), id="unknown type"),
        pytest.param(changed(SERUM, [], derived_from="Unknown"), id="unknown nested type"),
        pytest.param(changed(SERUM, [], fluid="Serum"), id="rdm-12 fluid"),
        pytest.param(
            changed(SERUM, ["storage", "temperature"], controlled=True), id="rdm-12 temperature"
        ),
        pytest.param(
            changed(HEMOGLOBIN, ["components", 1], polymer_type="Unknown"), id="unknown polymer"
        ),
        pytest.param(
            {k: v for k, v in HEMOGLOBIN.items() if k != "components"}, id="missing components"
        ),
        pytest.param({k: v for k, v in SERUM.items() if k != "type"}, id="missing type"),
    ],
)
def test_invalid_entity_is_refused(entities_field, entity):
    with pytest.raises(ma.ValidationError):
        entities_field.deserialize([entity])


@pytest.mark.xfail(strict=True, reason="the model says minItems, oarepo-model reads only min_items")
def test_at_least_one_entity_is_required(entities_field):
    with pytest.raises(ma.ValidationError):
        entities_field.deserialize([])
