# `common`

This folder contains shared packages - packages that are used by multiple models/UIs in the app.

## Usage

This folder is installed into `.venv` by `./run.sh install` (it is a module of the `mbdb-app` package,
see `[tool.uv.build-backend]` in `pyproject.toml`). You can then import the modules found in common
into your models/UIs and `invenio.cfg` as follows:

```python
from common import my_module
```

## Folder overview

- `alembic` - database migrations of the repository (`invenio_db.alembic` entry point, `./run.sh alembic`)
- `requests` - MBDB custom requests (review, publish, delete), see [requests/README.md](requests/README.md)
- `workflows` - MBDB workflow (permissions, requests and record states) and roles,
  see [workflows/README.md](workflows/README.md)
- `samples` - sample records and the scripts to convert and import them, see [samples/NOTES.md](samples/NOTES.md)

The vocabularies (rdm-12: `common/fixtures`) are in [`app_data`](../app_data/README.md).

## Modules overview

### `datacite.py`

Translation of MBDB metadata to DataCite DOI metadata. MBDB keeps its citation metadata under
`metadata.general_parameters`, not in the RDM fields that invenio-rdm-records' DataCite serializer and
provider read, so this module provides its own serializer (`DataCiteJSONSerializer`) and provider
(`MbdbDataCiteProvider`). They are registered in `invenio.cfg` (`RDM_PERSISTENT_IDENTIFIER_PROVIDERS`)
and in each model's exports. It also builds the ISO 690 citation (`ISO690CitationSerializer`) shown on
published records and tombstones.

### `ror.py`

Live ROR (Research Organization Registry) API for affiliations, API blueprint under `/api`.
The deposit form's affiliation picker searches the live ROR API through it (as in rdm-12); a picked
affiliation is created in the local vocabulary when the record is saved
(`vocabularies.AutoCreateAffiliationsMixin`). The ORCID prefill matches employments ORCID has not
linked to ROR through `/api/ror/match?affiliation=<name>` (ROR's affiliation matching; only a `chosen`,
i.e. confident, hit is returned, else 404).

API: ROR REST API v2<br>
API Documentation: https://ror.readme.io/docs/rest-api<br>
Rate limit: 2000 per 5 minutes

### `openaire.py`

Live OpenAIRE Graph API for awards (grants), API blueprint under `/api`, same pattern as `ror.py`.
Award ids are Invenio's `<funder ROR id>::<grant number>`. `CZECH_FUNDERS` adds the Czech funders to
`VOCABULARIES_AWARDS_OPENAIRE_FUNDERS`; projects of funders without a known ROR id are left out and the
depositor enters them manually. `/api/openaire/awards?q=` answers as an Invenio search: the deposit form's
funding field (invenio's, `mbdb/forms/sections/RecordInformation/FundingReferences.jsx`) pages the hits
(`page`, `size`), filters them by funder (`funders`, its dropdown lists the hits' funders from the
`aggregations`) and reads the `total` (`search_page`).

API: OpenAIRE Graph API<br>
API Documentation: https://graph.openaire.eu/docs/apis/graph-api/

### `pubchem.py`

Live PubChem API for chemicals, API blueprint under `/api`, same pattern as `ror.py` (as rdm-12's `PubChemService`).
The deposit form's chemical picker (`ui/.../shared/BasicInformation/ChemicalPicker.jsx`) searches
`/api/pubchem/chemicals?q=`: the `chemicals` vocabulary first, then PubChem's compounds not in it yet, each with its
title, formula, molecular weight (g/mol) and CID. An InChIKey query reads that compound. rdm-12's `name_type=word`
search times out for common words ("acid"), so PubChem's autocomplete gives up to 5 names and each is read by its
complete name, in parallel (about a second in all). `/api/pubchem/chemicals/<inchikey>` is the form's title lookup
for a picked compound (`vocabularyTitles.js` `FALLBACK_URLS`). A down PubChem leaves the vocabulary's chemicals
only. On save, `vocabularies.AutoCreateChemicalMixin` creates a picked compound (an `inchikey:` id not in the
vocabulary, also one given only by its id through the API) from PubChem. Tests: `tests/test_pubchem.py`.

API: PubChem PUG REST<br>
API Documentation: https://pubchem.ncbi.nlm.nih.gov/docs/pug-rest<br>
Rate limit: 5 requests per second

### `vocabularies.py`

- `init_vocabularies_custom_fields_mapping` - adds the vocabulary custom fields (`VOCABULARIES_CF` in
  `invenio.cfg`: molecular weight, chemical formula, ...) to the vocabularies search mapping
  (`oarepo.cli.search.init` entry point).
- marshmallow schema mixins used by the models (registered in the model YAML through
  `marshmallow_schema_mixins`), auto-creation of picked affiliations (`AutoCreateAffiliationsMixin`) and of funders and awards
  (`AutoCreateFundingSchema`).
- `AutoCreateChemicalMixin` (on every chemical type in `models/general_parameters-definitions-rdm.yaml`): a chemical
  picked from PubChem (an `inchikey:` id not in the vocabulary) is created from PubChem (`ensure_pubchem_chemical`,
  see `pubchem.py`); one that can not be is reported and left out, the rest of the entity still loads. As in
  rdm-12, any depositor may also add a chemical PubChem does not have. The form's "Enter manually" (`MANUAL_CHEMICALS_ENABLED`
  in `ui/.../shared/BasicInformation/chemical.js`) stores a name, formula, molecular weight and identifiers without an
  id; on save the server creates a `chemicals` vocabulary item from them (as the system, with a uuid id), or reuses
  an item with the same name and facts, and keeps only its id. Tests: `tests/test_manual_chemicals.py`.

### `oarepo_vocabularies_fixes.py`

**TEMPORARY.** Makes the oarepo-vocabularies UI (`/vocabularies/`) work with Invenio's dedicated
vocabularies (affiliations, funders, awards, names), which have their own services. Remove it, and its
lines in `invenio.cfg`, once fixed in oarepo-vocabularies.

### `internal_relations.py`

`FreshInternalRelationsComponent` - drops the cached internal-relation lookup after the metadata is set,
so a save that adds an entity and refers to it in the same request validates.

### `app_data.py`

`setup_community` - creates or updates a community from `app_data/communities/<slug>/` (used by
`scripts/setup_community.py`). `load_test_data` - the test deployment's test community and one sample draft
per method, run by `invenio rdm-records fixtures` (the `oarepo.fixtures` entry point `test_data`, which first
creates the roles and test users, `roles.setup_deployment`) where `USERS_PASSWORD` is set; see the main README, "Users and roles".

### `percolator.py`

Mapping of the OAI-PMH percolator index, which merges all the models into one index
(`OAREPO_PERCOLATOR_MAPPING` in `invenio.cfg`).

### `ui.py`

UI resource components shared by the models' UI, e.g. `DraftIncompleteComponent` that tells the record
page whether a draft still fails validation. Every model's UI resource needs `IncompleteDraftPreviewMixin`
too: without it oarepo-ui answers the preview of such a draft with 404, so the notice is never seen.
`ReviewFormMixin`: a draft's edit page shows the method's reviewer (and the owner while the draft is locked)
the form read-only; anyone else who may only preview it, e.g. an administrator, gets 403 (the form went
blank for them). Search results link a draft's title to its preview (`?preview=1`), not to the edit page.
Tests: `tests/test_review_form.py`.
`DuplicateMixin` (`/<method>/<id>/duplicate`, the record page's "Duplicate", as in rdm-12): a new draft with
the record's metadata only (no files, requests or reviews), deposited today, without the DOI and the date
available; in the record's community if the user is a member of it; opens in the form. Shown to who may
create records. Tests: `tests/test_duplicate.py`.
`DepositorFormComponent` (issue #90): "Add Depositor" in the deposit form opens with the signed-in user filled
in, their name from the profile (the last word is the family name) and their ORCID iD when they log in with
ORCID ("Prefill from ORCID" then adds the affiliations); the Principal contact and the contributors start
empty. Tests: `tests/test_depositor_prefill.py`. Once a depositor is filled in, the empty Principal contact also offers
"Same as depositor" (issue #110, `Depositors.jsx`), a copy edited afterwards as any person.

### `pdf.py`

PDF export of a record: `/<model>/<id>/export/pdf` (PDF in the menu of the record page's Download button,
next to JSON). `PdfExportMixin` is in every model's UI resource. The PDF has the record information and
the detailed record view (`templates/semantic-ui/MBDB/Record/RecordPdf.jinja`, which includes the model's
`record_detail/detailed.html`), rendered by WeasyPrint. Anyone who may see the record page may download it;
a draft (`?preview=1`) only who may preview the draft, e.g. its owner.

- WeasyPrint needs the Pango system library and a font. The server image (`docker/Dockerfile.production`)
  installs them (`libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-liberation`; Liberation Sans
  stands in for Arial). On macOS with Homebrew (`brew install pango`) it is found only with
  `DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib`.
- Images are read from the static folder, never over HTTP (the server would wait for itself).
- The PDF template must not use CSS grid for the nested name/value lists: WeasyPrint takes minutes on them.
- The same mixin serves the JSON download (`/export/json`, `downloaded_json`): each file only with its checksum,
  size, mimetype and the depositor's metadata (context, description...), without Invenio's internals (ids,
  storage class, order, width/height) and hidden files. The REST API's `application/json` is the same
  serializer and stays complete (RO-Crate reads its file entries).
- Tests: `tests/test_pdf_export.py` (wiring, the image fetcher's limits, the header buttons, rendering speed,
  the JSON download's files).

### RO-Crate export (administrators)

`/<model>/<id>/export/rocrate-aip` (API: `Accept: application/vnd.oarepo.aip+zip`): the record as a zipped
RO-Crate in a BagIt bag, from oarepo-formats' `AddROCrateAIPExport` in every model. Besides the metadata
and all files (hidden ones too) it holds the versions, requests, audit log and JSON Schema of the record.
Only holders of the `aip-access` action (and superusers) get it, everyone else a 403; the Download menu
offers "RO-Crate (ZIP)" only to them (template global `has_aip_access`, `ui/choose_method`). It does not
open records the holder can not read otherwise. `scripts/setup_roles.py test-users` grants `aip-access` to
the `administrator` role; in production: `invenio access allow aip-access role administrator`.
Tests: `tests/test_rocrate_export.py`.

---

Last updated: 2026-12-18, Tim Kadlec
