"""The values of a new deposition that the deposit form does not edit (as in mbdb-app-rdm-12).

The values every method shares are ``APP_RDM_DEPOSIT_FORM_DEFAULTS`` in ``invenio.cfg`` (applied by
oarepo-rdm's ``DepositFormDefaultsComponent``); the method's own are set by ``MethodValuesComponent``.
Without ``access_rights`` the polymorphic ``record_information`` matches no variant and the server drops
it whole, so the form could not save the record's title.
"""

from __future__ import annotations

from functools import cache
from pathlib import Path

import yaml
from invenio_app_rdm.records_ui.utils import set_default_value
from oarepo_ui.resources.components import UIResourceComponent

MODELS = Path(__file__).parent.parent / "models"

METHODS = {
    "bli": "Bio-layer interferometry (BLI)",
    "itc": "Isothermal Titration Calorimetry (ITC)",
    "mp": "Mass photometry (MP)",
    "mst": "Microscale thermophoresis/Temperature related intensity change (MST/TRIC)",
    "spr": "Surface plasmon resonance (SPR)",
}


@cache
def schema_version(definitions: str, type_name: str) -> str:
    with (MODELS / definitions).open() as f:
        return yaml.safe_load(f)[type_name]["properties"]["schema_version"]["enum"][0]


def general_schema_version() -> str:
    return schema_version("general_parameters-definitions-rdm.yaml", "General_parameters")


def method_values(code: str) -> dict[str, str]:
    """The method's own values, by their path under ``metadata``."""
    return {
        "general_parameters.method": METHODS[code],
        "general_parameters.record_information.resource_type": code.upper(),
        "method_specific_parameters.schema_version": schema_version(
            f"{code}/{code}-definitions.yaml", f"{code.upper()}_specific_parameters"
        ),
    }


class MethodValuesComponent(UIResourceComponent):
    """A new record starts with its method's values. Listed before DepositFormDefaultsComponent: the empty
    record's polymorphic record_information is None, which neither can write into, so it becomes {} here."""

    def empty_record(self, *, empty_data, **kwargs):
        general = empty_data["metadata"]["general_parameters"]
        general["record_information"] = general.get("record_information") or {}
        for path, value in method_values(self.resource.config.model_name).items():
            set_default_value(empty_data, value, path)
