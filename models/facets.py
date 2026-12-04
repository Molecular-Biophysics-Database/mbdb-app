"""Search facets of the models: which are shown, in what order, and how they are labelled.

oarepo-model generates a facet for every keyword field, except those inside polymorphic
types (record_information, entities, results, publications, ...), and labels each by its
own field name alone ("Name", "Type", "Value"). We define the missing ones, relabel the
vague ones (same key overrides the generated facet), and show a curated list: general
facets first, then each method's own. The multi-model searches (dashboard, /search)
concatenate the models' lists, so a facet shared by the models appears once, where the
first model puts it.
"""

from __future__ import annotations

from invenio_i18n import lazy_gettext as _
from invenio_records.dumpers import SearchDumperExt
from invenio_records_resources.services.records.facets import TermsFacet
from invenio_search.engine import dsl
from oarepo_model.customizations import AddFacetGroup, AddToDictionary, AddToList

from common.oarepo_vocabularies_fixes import FixedVocabularyLabels

_GP = "metadata.general_parameters"
_INFO = f"{_GP}.record_information"
_PUB = f"{_GP}.associated_publication"
_MSP = "metadata.method_specific_parameters"
_ANALYSIS = f"{_MSP}.data_analysis"


class AnyOfTermsFacet(TermsFacet):
    """One facet over several keyword fields: a record matches if any of them has the value."""

    _SCRIPT = (
        "def out = new ArrayList();"
        " for (f in params.fields) { if (doc.containsKey(f)) { out.addAll(doc[f]); } }"
        " return out;"
    )

    def __init__(self, fields, **kwargs):
        super().__init__(field=fields[0], **kwargs)
        self._fields = list(fields)

    def get_aggregation(self):
        return dsl.A("terms", script={"source": self._SCRIPT, "params": {"fields": self._fields}})

    def add_filter(self, filter_values):
        if filter_values:
            return dsl.Q("bool", should=[dsl.Q("terms", **{f: filter_values}) for f in self._fields])
        return None


class FilesCountDumperExt(SearchDumperExt):
    """Index the number of uploaded files as files.count, for HasFilesFacet: the models' files field does not
    dump its entries into the index (oarepo-rdm's minimal preset, drafts and published records alike)."""

    def dump(self, record, data):
        files = getattr(record, "files", None)
        if files is not None and files.enabled:
            data.setdefault("files", {})["count"] = len(files.entries)

    def load(self, data, record_cls):
        (data.get("files") or {}).pop("count", None)


class HasFilesFacet(TermsFacet):
    """Records with uploaded files ("true") or without ("false"), by files.count (FilesCountDumperExt). Not
    files.enabled: a draft has files enabled before any is uploaded."""

    _HAS_FILES = dsl.Q("range", **{"files.count": {"gt": 0}})

    def __init__(self, **kwargs):
        super().__init__(field="files.count", **kwargs)

    def get_aggregation(self):
        return dsl.A(
            "terms",
            script={
                "source": "doc.containsKey('files.count') && doc['files.count'].size() > 0"
                " && doc['files.count'].value > 0 ? 'true' : 'false'"
            },
        )

    def add_filter(self, filter_values):
        if set(filter_values) == {"true"}:
            return self._HAS_FILES
        if set(filter_values) == {"false"}:
            return ~self._HAS_FILES
        return None


def _iso_dates(values):
    """Label date buckets: the index returns them as 20260723."""
    return {v: f"{v[:4]}-{v[4:6]}-{v[6:]}" for v in values}


def _facets(*specs):
    """``(field, label)`` defines a facet, a bare key uses the one oarepo-model generates."""
    return [(s, None) if isinstance(s, str) else (s[0], s[1]) for s in specs]


def _terms(field, label, **kwargs):
    return (field, TermsFacet(field=field, label=label, **kwargs))


GENERAL_FACETS = _facets(
    _terms(f"{_GP}.method", _("Method")),
    ("files", HasFilesFacet(label=_("Files"), value_labels={"true": _("With files"), "false": _("Metadata only")})),
    f"{_GP}.instrument",
    _terms(f"{_GP}.instrument.props.manufacturer", _("Instrument manufacturer")),
    _terms(f"{_GP}.entities_of_interest.type", _("Entity type")),
    _terms(f"{_GP}.entities_of_interest.polymer_type", _("Polymer type")),
    _terms(
        f"{_GP}.entities_of_interest.source_organism.id",
        _("Source organism"),
        value_labels=FixedVocabularyLabels("organisms"),
    ),
    _terms(f"{_GP}.results.type", _("Result type")),
    _terms(f"{_ANALYSIS}.data_fitting.software_name", _("Fitting software")),
    _terms(f"{_ANALYSIS}.data_processing.software_name", _("Processing software")),
    _terms(f"{_GP}.chemical_environments.constituents.name", _("Chemical constituent")),
    _terms(f"{_GP}.chemical_environments.solvent.name", _("Solvent")),
    (
        f"{_GP}.depositors.affiliations",
        AnyOfTermsFacet(
            [f"{_GP}.depositors.{role}.affiliations.id" for role in ("depositor", "principal_contact", "contributors")],
            label=_("Affiliations"),
            value_labels=FixedVocabularyLabels("affiliations"),
        ),
    ),
    f"{_GP}.funding_references.funder",
    _terms(f"{_PUB}.type", _("Publication type")),
    _terms(f"{_PUB}.journal", _("Journal")),
    _terms(f"{_PUB}.publisher", _("Publication publisher")),
    _terms(f"{_PUB}.degree_type", _("Degree type")),
    _terms(f"{_INFO}.access_rights", _("Access rights")),
    _terms(f"{_INFO}.license.name", _("License")),
    _terms(f"{_INFO}.deposition_date", _("Deposition date"), value_labels=_iso_dates),
    _terms(f"{_INFO}.resource_type", _("Resource type")),
    _terms(f"{_INFO}.resource_type_general", _("Resource type general")),
    _terms(f"{_INFO}.subject_category", _("Subject category")),
    _terms(f"{_INFO}.copyright", _("Copyright")),
    _terms(f"{_INFO}.publisher", _("Publisher")),
)

MST_FACETS = _facets(
    f"{_MSP}.experiment_type",
    f"{_MSP}.signal_type",
    _terms(f"{_MSP}.excitation_led_color", _("Excitation LED color")),
    _terms(f"{_MSP}.excitation_led_power", _("Excitation LED power")),
    _terms(f"{_MSP}.ir_mst_laser_power", _("IR-MST laser power")),
    f"{_MSP}.measurements.sample.measurement_container",
)

BLI_FACETS = _facets(
    f"{_MSP}.experiment_type",
    _terms(f"{_MSP}.sensors.supplier.name", _("Sensor supplier")),
    _terms(f"{_MSP}.sensors.surface_properties", _("Sensor surface")),
    f"{_MSP}.sensors.ligand.immobilization_chemistry",
    _terms(f"{_MSP}.plates.type", _("Plate type")),
    _terms(f"{_MSP}.plates.supplier.name", _("Plate supplier")),
    _terms(f"{_MSP}.plates.sealing", _("Plate sealing")),
    _terms(f"{_MSP}.measurement_protocol.type", _("Measurement step type")),
)

SPR_FACETS = _facets(
    f"{_MSP}.experiment_type",
    _terms(f"{_MSP}.sensor.supplier.name", _("Sensor supplier")),
    _terms(f"{_MSP}.sensor.surface_properties", _("Sensor surface")),
    f"{_MSP}.sensor.sensor_initialization",
    f"{_MSP}.measurement_positions.ligand.immobilization_chemistry",
    _terms(f"{_MSP}.measurement_positions.flow_cell", _("Flow cell")),
    _terms(f"{_MSP}.measurement_protocol.type", _("Measurement step type")),
    f"{_MSP}.measurement_protocol.flow.direction",
)

ITC_FACETS = _facets(
    # injection_mode is polymorphic, so its facet is not generated
    _terms(f"{_MSP}.injection_mode.type", _("Injection mode")),
    f"{_MSP}.feedback_mode",
    _terms(f"{_ANALYSIS}.type", _("Data analysis model")),
)


_MODE = f"{_MSP}.mode"
# the mode is polymorphic (flow or static), so its facets are not generated
MP_FACETS = _facets(
    _terms(f"{_MODE}.type", _("Mode")),
    _terms(f"{_MODE}.flow_cell", _("Flow cell")),
    _terms(f"{_MODE}.sample_carrier.material", _("Sample carrier material")),
    _terms(f"{_MODE}.sample_carrier.surface_modification", _("Sample carrier surface")),
    _terms(f"{_MODE}.sample_carrier.supplier.name", _("Sample carrier supplier")),
    _terms(f"{_MSP}.calibrants.name", _("Calibrant")),
    _terms(f"{_MSP}.calibrants.type", _("Calibrant type")),
)

def facet_customizations(method_facets):
    """Define the model's facets and show the general ones, then the method's own."""
    facets = [*GENERAL_FACETS, *method_facets]
    names = list(dict.fromkeys(name for name, _facet in facets))
    return [
        AddToDictionary("RecordFacets", {name: facet for name, facet in facets if facet}),
        AddToList("record_dumper_extensions", FilesCountDumperExt()),
        # the user dashboard also tells published records from drafts
        AddFacetGroup("default", names, draft_facets=["is_published", *names]),
    ]
