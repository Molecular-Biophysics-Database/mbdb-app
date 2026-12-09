"""A new deposition's fixed values: with them the polymorphic record_information (and its title) loads."""

import runpy
from pathlib import Path
from types import SimpleNamespace

import marshmallow as ma
import pytest
from flask import Flask
from flask_babel import Babel
from oarepo_rdm.ui.components import DepositFormDefaultsComponent

from common.fixed_record_values import METHODS, MethodValuesComponent, fill_missing_values
from models.mst import mst_model

DEFAULTS = runpy.run_path(str(Path(__file__).parent.parent / "invenio.cfg"))["APP_RDM_DEPOSIT_FORM_DEFAULTS"]


@pytest.fixture(scope="module")
def app():
    app = Flask(__name__)
    app.config["APP_RDM_DEPOSIT_FORM_DEFAULTS"] = DEFAULTS
    Babel(app)
    with app.app_context():
        yield app


@pytest.fixture(scope="module")
def general_parameters(app):
    return mst_model.MetadataSchema().fields["general_parameters"].schema


def new_record(code):
    """The empty record as oarepo-ui's dump_empty makes it: "" values, the polymorphic record_information None."""
    record = {"metadata": {"general_parameters": {"schema_version": "", "method": "", "record_information": None}}}
    resource = SimpleNamespace(config=SimpleNamespace(model_name=code))
    for component in (MethodValuesComponent, DepositFormDefaultsComponent):  # the order of the UI resources
        component(resource).empty_record(empty_data=record)
    return record


def test_without_access_rights_the_title_is_refused(general_parameters):
    with pytest.raises(ma.ValidationError):
        general_parameters.load({"record_information": {"title": "X"}}, partial=True)


@pytest.mark.parametrize("code", sorted(METHODS))
def test_new_record_keeps_its_title(app, general_parameters, code):
    record = new_record(code)
    gp = record["metadata"]["general_parameters"]
    assert gp["record_information"]["access_rights"] == "open"
    assert gp["record_information"]["resource_type"] == code.upper()
    assert gp["method"] == METHODS[code]
    assert record["metadata"]["method_specific_parameters"]["schema_version"]
    gp["record_information"]["title"] = "X"
    assert general_parameters.load(gp, partial=True)["record_information"]["title"] == "X"


def test_fill_missing_values_repairs_a_pre_created_draft(app):
    """deposit_create's {"metadata": {}} draft: the fixed values are filled, stored ones kept, stale errors dropped."""
    draft = SimpleNamespace(
        data={"metadata": {"general_parameters": {"record_information": None, "method": "kept"}}},
        _errors=[
            {"field": "metadata.general_parameters.schema_version", "messages": ["Missing"]},
            {"field": "metadata.general_parameters.record_information", "messages": ["Missing"]},
            {"field": "metadata.general_parameters.depositors", "messages": ["Missing"]},
        ],
    )
    fill_missing_values(draft, "mst")
    gp = draft.data["metadata"]["general_parameters"]
    assert gp["schema_version"]
    assert gp["method"] == "kept"
    assert gp["record_information"]["access_rights"] == "open"
    assert gp["record_information"]["resource_type"] == "MST"
    assert draft.data["metadata"]["method_specific_parameters"]["schema_version"]
    assert [e["field"] for e in draft._errors] == ["metadata.general_parameters.depositors"]
