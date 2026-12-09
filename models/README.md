# models

This contains the data model definitions and settings. In rdm-14 the models are built at runtime by
[oarepo-model](https://github.com/oarepo/oarepo-model) from Python (`model.py`) and YAML files; there is no
compile step and no generated code (rdm-12: `nrp model compile`).

Registered models: `mst` (Microscale Thermophoresis), `bli` (Biolayer interferometry), `mp` (Mass photometry),
`spr` (Surface plasmon resonance), `itc` (Isothermal titration calorimetry). All rdm-12 methods are ported.

## A model's folder (`models/<model-name>/`)

### `model.py`

One line: `<model-name>_model = method_model("<model-name>", "<Name>", <MODEL-NAME>_FACETS, __file__, version="1.0.0")`.
The version is the method's own and changes with its metadata: it names the search index
(`<model-name>-metadata-v<version>`) and the JSON Schema (`local://<model-name>-v<version>.json`).
The definition itself is shared by all methods, in `models/method.py` (see below).

### `<model-name>-metadata.yaml`

The top level model definition (`Metadata`): `general_parameters` and `method_specific_parameters`.

### `<model-name>-definitions.yaml`

The method specific definitions (the metadata item `method_specific_parameters`).

The YAML files come from [mbdb-model](https://github.com/Molecular-Biophysics-Database/mbdb-model)
(`models/oarepo/`, with `help.en`/`label.en` written as nested `help: {en: ...}`).
Make changes there first and copy them here, so both stay the same.

One known difference: in `spr/spr-definitions.yaml` the items of `Flow.path` (a list of lists of measurement
positions) are plain `{id, name}` objects instead of an `internal-relation`, because oarepo-model/oarepo-runtime
cannot resolve a relation in a list directly inside a list. The data are the same, but the ids are not checked
and the names not refreshed. Switch back once oarepo supports it.

### `__init__.py`

Exports the model (`<model-name>_model`); `invenio.cfg` registers it with `<model-name>_model.register()`.

`mst/files.py` - metadata of the uploaded files and its validation (required fields), shared by all methods.

`mst/raw_data.py` and `mst/raw_data_api.py` - the MST raw-data import. `GET /api/mst-raw-data/<draft id>`
reads the draft's uploaded NanoTemper MO.Affinity exports (`…MSTTrace(s)RawData.xlsx`, plus
`…CompareResultsRawData.xlsx` or `…FullReport.pdf`) through the draft files service, so the user's
permissions apply. It returns the proposed measurements, data analyses (F cold/hot, fit, Kd, outliers),
instrument settings, chart data and warnings. It writes nothing: the deposit form applies the proposal.
It needs `openpyxl` and `pypdf` (without pypdf, the `pdftotext` CLI; with neither, the PDF is skipped
with a warning). It only knows the MO.Affinity v2.2.4 layouts of two real depositions; tests are in
`tests/test_mst_raw_data.py`.

It also reads the MO.Control project itself (`*.ntp`, `read_ntp`): every experiment, run and capillary
with its trace, ligand concentration, measurement time, temperature, LED color and power and MST power.
The format is NanoTemper's own and undocumented; it was decoded from one real project (2026, Monolith
NT.115). The project has no target concentration, sample names or fit (no data analyses: those still
come from the exports). When trace exports are uploaded too, the `.ntp` is not read (the same runs).
The order of the RUN record's two powers is inferred, check it against MO.Control once a project and its
exports of the same measurement are at hand.

## Shared files
### `method.py`

`method_model(code, description, facets, model_file, *, version)`: the definition of every method model - presets (RDM,
workflows, requests, communities, internal relations), the YAML types (`general_parameters-definitions-rdm.yaml`
and the method's two files, read from the folder of `model_file`) and the customizations (file metadata,
facets, full-text search, synthetic title, the DataCite, ISO 690 and RO-Crate exports, ...). A change here
applies to all methods.

Each method's drafts have their own bulk indexing queue `<model-name>-drafts` (registered in the indexer
registry like the records' queue). oarepo-model leaves drafts on RDM's shared `records-drafts` queue, whose
consumer looks the ids up in RDM's draft table, so `./run.sh index rebuild` used to empty every method's
draft index. After a rebuild the drafts are indexed by Celery (`./run.sh run`), like the records.


### `general_parameters-definitions-rdm.yaml`

Contains the metadata item `general_parameters` (record information, depositors, funding, entities,
...), shared among all models, and definitions used by more than one method specific model. This is the
rdm-14 version, used by all models.

### `facets.py`

Search facets: which are shown, in what order and how they are labelled. `GENERAL_FACETS` first, then each
method's own (`MST_FACETS`, `BLI_FACETS`, `MP_FACETS`, `SPR_FACETS`,
`ITC_FACETS`).
The general "Files" facet (with files / metadata only) counts the uploaded files: the models do not index
their file entries, so `FilesCountDumperExt` indexes `files.count`, and `mst/files.py`'s
`ReindexOnFileChangeComponent` reindexes a record when a file is added or removed.

### `text_search.py`

Full-text search over the fields marked with `copy_to: collected_default_search_fields` in the YAML files.

### `synthetic.py`

`metadata.title` (taken from `general_parameters.record_information.title`) for code that expects the RDM
field, e.g. the administration's Drafts list. Every model needs `SYNTHETIC_METADATA_CUSTOMIZATIONS`; `method_model` adds it.

## Left over from rdm-12

`mst-*.yaml`, `general_parameters-definitions.yaml` and `files.yaml` in this folder are the rdm-12 model
files, kept as the source of the port. They are not used by any registered model.

## Adding a new model

1. `./run.sh model create <model-name>` - creates `models/<model-name>/` and `ui/<model-name>/` from the
   oarepo model template, registers the model in `invenio.cfg` and the UI in `pyproject.toml`, and
   reinstalls the repository.
2. Put `<model-name>-metadata.yaml` and `<model-name>-definitions.yaml` (from mbdb-model) into the model's
   folder.
3. Add the method's facets to `facets.py` and replace the generated `model.py` with the one line calling
   `method_model` (see `mp/model.py`); delete the generated `serializers.py`. Add the method's name to
   `METHODS` in `common/fixed_record_values.py` and `DepositFormDefaultsComponent` and
   `MethodValuesComponent` to its UI resource.
4. Add the method's reviewer role: it is created from the registered models (`./run.sh invenio shell
   scripts/setup_roles.py`; locally on the next start of the server).
5. Create the model's database tables (`./run.sh invenio db create`: adds only the missing tables) and its
   search indices (`./run.sh index rebuild`, or only the new model's with
   `current_search.create(ignore_existing=True, index_list=[...])` to keep local data), then add a sample
   record to `common/samples`.

`./run.sh model update <model-name>` updates the model's scaffolding from the template.

---

Last updated: 2026-12-09, Tim Kadlec
