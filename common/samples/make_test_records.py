"""Generate the test depositions for the form: three per method, which together use every variant.

    python3 common/samples/make_test_records.py

Writes ``<method>/test-<n>-converted.json`` next to each method's rdm-12 sample. Each test record is the
method's sample (its method specific part and the entities, buffers and results it references) plus a third
of the variants below, so the three records of a method cover them all: every entity type and biological
sub-type (as entity of interest and as buffer constituent), assembly components, quality controls, every
result type, every access right and publication type, and the method's own variants (MP flow/static, ITC
titration/single injection; the other methods' choice lists cycle). Load them as drafts with upload_data.py.
Made-up data, not production data.
"""

import copy
import json
from pathlib import Path

HERE = Path(__file__).parent
METHODS = ["MST", "BLI", "MP", "SPR", "ITC"]
COUNT = 3  # records per method


def step(name, description):
    return {"name": name, "description": description}


PROTOCOL = [step("Centrifugation", "10 min at 4000 g, 4 °C"), step("Filtration", "0.22 µm PES filter")]
STORAGE = {
    "temperature": {"value": -80, "unit": "°C"},
    "duration": {"value": 2, "unit": "months"},
    "storage_preparation": [step("Flash freezing", "Aliquots frozen in liquid nitrogen")],
}
QC_YES = {
    "purity": {"assessed": "Yes", "method": "SDS-PAGE", "purity_percentage": ">95 %"},
    "identity": {
        "assessed": "Yes",
        "by_intact_mass": {
            "method": "Mass spectrometry",
            "deviation_from_expected_mass": {"value": 2, "unit": "Da"},
        },
        "by_sequencing": {"method": "Edman degradation", "coverage": 85},
        "by_fingerprinting": {"method": "Protease digest + Mass spectrometry"},
    },
    "homogeneity": {
        "assessed": "Yes",
        "method": "Dynamic light scattering",
        "expected_number_of_species": 1,
        "number_of_species_observed": 1,
    },
}
QC_NO = {"purity": {"assessed": "No"}, "identity": {"assessed": "No"}, "homogeneity": {"assessed": "No"}}

POLYMER = {
    "type": "Polymer",
    "name": "Lysozyme C",
    "polymer_type": "polypeptide(L)",
    "sequence": "KVFGRCELAAAMKRHGLDNYRGYSLGNWVCAAKFESNFNTQATNRNTDGSTDYGILQINSRWWCNDGRTPGSRNLCNIPCSALLSSDITASVNCAKKIVSDGNGMNAWVAWRNRCKGTDVQAWIRGCRL",
    "molecular_weight": {"value": 14.3, "unit": "kDa"},
    "external_databases": ["UniProt:P00698"],
    "variant": "Wildtype, C-terminal 6x-His tag",
    "source_organism": {"id": "taxid:9606"},
    "expression_source_type": "Recombinantly",
    "expression_organism": {"id": "taxid:562"},
    "modifications": {
        "biological_postprocessing": [
            {"position": "1-18", "type": "Signal peptide removal", "protocol": [step("Cleavage", "Cleaved in vivo")]}
        ],
        "chemical": [
            {"position": "K97", "type": "Biotinylation", "protocol": [step("Labelling", "NHS-biotin, 1 h at RT")]}
        ],
    },
    "quality_controls": QC_YES,
    "additional_specifications": ["Lyophilized powder dissolved before use"],
}
CHEMICAL = {
    "type": "Chemical",
    "name": "ATP",
    "basic_information": {"id": "inchikey:ZKHQWZAMYRWXGA-KQYNXXCUSA-N"},
    "additional_specifications": ["Disodium salt"],
}
ASSEMBLY = {
    "type": "Molecular assembly",
    "name": "Streptavidin-biotin complex",
    "components": [
        {
            "type": "Polymer",
            "name": "Streptavidin",
            "copy_number": 4,
            "polymer_type": "polypeptide(L)",
            "molecular_weight": {"value": 13.2, "unit": "kDa"},
            "expression_source_type": "Recombinantly",
            "source_organism": {"id": "taxid:562"},
            "external_databases": ["UniProt:P22629"],
            "quality_controls": QC_NO,
        },
        {
            "type": "Chemical",
            "name": "Glucose",
            "copy_number": 4,
            "basic_information": {"id": "inchikey:WQZGKKKJIJFFOK-GASJEMHNSA-N"},
        },
    ],
    "molecular_weight": {"value": 53, "unit": "kDa"},
    "external_databases": ["PDB:1STP"],
    "chemical_modifications": [{"type": "Fluorescent labelling", "protocol": [step("Labelling", "Alexa 488, 1 h")]}],
    "quality_controls": QC_NO,
    "additional_specifications": ["Assembled in vitro"],
}


def biological(derived_from, name, **fields):
    return {
        "type": "Complex substance of biological origin",
        "derived_from": derived_from,
        "name": name,
        "source_organism": {"id": "taxid:9606"},
        "preparation_protocol": PROTOCOL,
        "storage": STORAGE,
        "additional_specifications": ["Anonymized donor"],
        **fields,
    }


BODY_FLUID = biological("Body fluid", "Blood plasma pool", fluid={"id": "bf:1"}, health_status="Healthy")
CELL_FRACTION = biological(
    "Cell fraction",
    "HeLa ribosomes",
    fraction={"id": "cf:1"},
    organ="Cervix",
    tissue="Epithelium",
    cell_type="HeLa",
    health_status="Cancer cell line",
)
VIRION = biological(
    "Virion",
    "AAV2 particles",
    genetic_material="Synthetic",
    capsid_type="Native",
    envelope_type="None",
    host_organism={"id": "taxid:9606"},
    host_cell_type="HEK293",
)
SOLID_TISSUE = biological(
    "Solid tissue sample", "Mouse liver homogenate", organ="Liver", homogenized=True, health_status="Healthy",
    source_organism={"id": "taxid:10090"},
)
ENVIRONMENTAL = {
    "type": "Complex substance of environmental origin",
    "name": "Coastal seawater",
    "environment_type": {"id": "env:2"},
    "preparation_protocol": PROTOCOL,
    "location": {"latitude": 54.18, "longitude": 7.89, "altitude": 0},
    "storage": STORAGE,
    "additional_specifications": ["Sampled at low tide"],
}
LIPID = {
    "type": "Complex substance of chemical origin",
    "class": "Lipid assembly",
    "name": "SDS micelles",
    "assembly_type": "Micelle",
    "components": [
        {"type": "Chemical", "name": "SDS", "copy_number": 62, "basic_information": {"id": "inchikey:DBMJMQXJHONAFJ-UHFFFAOYSA-M"}}
    ],
    "number_of_mono_layers": 1,
    "size": {"type": "diameter", "mean": 4.2, "median": 4.1, "lower": 3.8, "upper": 4.6, "unit": "nm"},
    "preparation_protocol": PROTOCOL,
    "storage": STORAGE,
    "additional_specifications": ["Above the critical micelle concentration"],
}
INDUSTRIAL = {
    "type": "Complex substance of industrial origin",
    "name": "Whey protein isolate",
    "product": {"id": "prod:2"},
    "preparation_protocol": PROTOCOL,
    "storage": STORAGE,
    "additional_specifications": ["Food grade"],
}
# every entity type and biological sub-type; the slices of a method's records cover them all
ENTITIES = [POLYMER, CHEMICAL, ASSEMBLY, BODY_FLUID, CELL_FRACTION, VIRION, SOLID_TISSUE, ENVIRONMENTAL, LIPID, INDUSTRIAL]


def entity_id(entity):
    return "test-eoi-" + entity["name"].lower().replace(" ", "-")


def entity_of_interest(entity):
    return {"id": entity_id(entity), **copy.deepcopy(entity)}


def constituent(entity, concentration):
    return {**copy.deepcopy(entity), "concentration": concentration}


def buffer(n, constituents):
    return {
        "id": f"test-chem-env-{n}",
        "name": f"Test buffer {n}",
        "solvent": [
            {
                "type": "Chemical",
                "name": "Water",
                "basic_information": {"id": "inchikey:XLYOFNOQVPJJNP-UHFFFAOYSA-N"},
                "concentration": {"value": 100, "unit": "v/v %"},
            }
        ],
        "constituents": [
            {
                "type": "Chemical",
                "name": "HEPES",
                "basic_information": {"id": "inchikey:RDZTWEVXRGYCFV-UHFFFAOYSA-M"},
                "concentration": {"value": 20, "unit": "mM"},
            },
            *constituents,
        ],
        "ph": 7.5,
        "additional_specifications": ["Degassed before use"],
    }


def value(v, unit, **extra):
    return {"value": v, "unit": unit, "value_error": {"lower": v * 0.9, "upper": v * 1.1, "is_relative": False}, **extra}


# every result type: (type, fields)
RESULTS = [
    ("Concentration", value(1.2, "µM")),
    ("Stoichiometry", {}),
    ("Constant of association KA", value(2.5, "µM^-1")),
    ("Constant of dissociation KD", value(400, "nM")),
    ("Association rate kOn", value(1.5, "µM^-1 s^-1")),
    ("Dissociation rate kOff", value(0.002, "s^-1")),
    ("Change in enthalpy deltaH", value(-12.4, "kcal/mol")),
    ("Change in entropy deltaS", value(-0.012, "kcal/molK")),
    ("Change in Gibbs free energy deltaG", value(-8.7, "kcal/mol")),
    ("Molecular weight", value(53, "kDa")),
    ("Half maximal effective concentration EC50", value(3.1, "µM")),
    ("Hill coefficient", value(1.8, "unitless")),
    ("Correction of active concentration", value(0.85, "unitless")),
    ("Size of spherically represented entity", value(3.4, "nm", size_type="Radius")),
]

ACCESS = [
    {"access_rights": "open"},
    {"access_rights": "embargoed", "date_available": "2027-06-30"},
    {
        "access_rights": "restricted",
        "copyright": "The depositors retains copyright to the data files and metadata",
        "license": None,
    },
]
PUBLICATIONS = [
    {"type": "Article", "pid": "doi:10.1234/test.article", "title": "A test article", "journal": "Test Journal of Biophysics"},
    {"type": "Book", "pid": "isbn:978-3-16-148410-0", "title": "A test book", "publisher": "Test Press"},
    {"type": "Thesis", "pid": "handle:20.500.12345/678", "title": "A test thesis", "degree_type": "PhD"},
]
FUNDING = [
    {
        "funder": {"id": "05k73zm37", "name": "Academy of Finland"},
        "award": {
            "id": "05k73zm37::213912",
            "number": "213912",
            "title": {"en": "The atherogenic potential of phospholipid transphospholipid transfer protein, PLTP"},
        },
    }
]

# the method's own variants, by record
METHOD_VARIANTS = {
    "MP": [
        {"mode": {"type": "Flow", "flow_cell": "Flow chamber 1",
                  "sample_flowrate": {"value": 2, "unit": "µl/s"}, "buffer_flowrate": {"value": 5, "unit": "µl/s"}}},
        None,  # the sample's static mode
        None,
    ],
    "ITC": [
        None,  # the sample's titration
        {"injection_mode": {"type": "Single injection", "volume": {"value": 40, "unit": "µl"}}},
        None,
    ],
}


def thirds(items, n):
    """The n-th of COUNT nearly equal slices of items."""
    size = -(-len(items) // COUNT)
    return items[n * size:(n + 1) * size]


def cycle_enums(msp, n, definitions):
    """Top-level choice lists of the method's parameters take their n-th option (wrapping)."""
    props = next(v for k, v in definitions.items() if k.endswith("_specific_parameters"))["properties"]
    for key, prop in props.items():
        if key in msp and "enum" in prop and key != "schema_version":
            msp[key] = prop["enum"][n % len(prop["enum"])]


def make(method, n, definitions):
    sample = json.loads((HERE / method.lower() / f"rdm12-{method}-converted.json").read_text())
    record = copy.deepcopy(sample)
    gp = record["metadata"]["general_parameters"]
    msp = record["metadata"]["method_specific_parameters"]

    info = gp["record_information"]
    info["title"] = f"Test {method} {n + 1}: {info['title']}"
    info.update(ACCESS[n])
    if info.get("license") is None:
        info.pop("license", None)
    gp["associated_publication"] = PUBLICATIONS[n]
    gp["funding_references"] = FUNDING if n == 0 else []

    entities = thirds(ENTITIES, n)
    gp["entities_of_interest"] += [entity_of_interest(e) for e in entities]
    # the constituents take another third, so a buffer shows different types than the entities
    constituents = thirds(ENTITIES, (n + 1) % COUNT)
    gp["chemical_environments"].append(
        buffer(n + 1, [constituent(e, {"value": 1 + i, "unit": "mg/mL"}) for i, e in enumerate(constituents)])
    )
    involved = [{"entity": {"id": entity_id(e), "name": e["name"]}, "copy_number": 1} for e in entities[:2]]
    gp["results"] += [
        {"id": f"test-result-{n + 1}-{i + 1}", "name": f"{kind} (test)", "type": kind, **fields,
         "entities_involved": involved}
        for i, (kind, fields) in enumerate(thirds(RESULTS, n))
    ]

    cycle_enums(msp, n, definitions)
    variant = (METHOD_VARIANTS.get(method) or [None] * COUNT)[n]
    if variant:
        msp.update(copy.deepcopy(variant))
    return record


def main():
    import yaml  # the venv's PyYAML

    for method in METHODS:
        definitions = yaml.safe_load((HERE.parent.parent / "models" / method.lower() / f"{method.lower()}-definitions.yaml").read_text())
        for n in range(COUNT):
            path = HERE / method.lower() / f"test-{n + 1}-converted.json"
            path.write_text(json.dumps(make(method, n, definitions), ensure_ascii=False, indent=2) + "\n")
            print("written", path.relative_to(HERE.parent.parent))


if __name__ == "__main__":
    main()
