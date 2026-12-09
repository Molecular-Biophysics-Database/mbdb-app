# `ui` folder

Contains the user interface of the repository: the UI of each model and the custom pages.
Each is registered in `pyproject.toml` (`invenio_base.blueprints`, `invenio_assets.webpack`,
`invenio_base.finalize_app`).

For branding, title page etc. follow the [customization page](https://nrp-cz.github.io/docs/customize);
the site-wide template overrides are in [templates](../templates/README.md).

## Model UI (`mst`, `bli`, `mp`, `spr`, `itc`)

Created by `./run.sh model create <model-name>` together with the model; the sources are yours to modify,
the template does not touch them later.

- `__init__.py` - the UI resource (record detail, search, deposit create/edit, tombstone) and its
  components, blueprint and `finalize_app`; a new record starts with the values the
  form does not edit: the shared ones (open access, publisher, ...) from `APP_RDM_DEPOSIT_FORM_DEFAULTS` in
  `invenio.cfg` (`DepositFormDefaultsComponent`), the method's own from `MethodValuesComponent`
  (`common/fixed_record_values.py`); without `access_rights` the server drops the whole record
  information, title included. `deposit_create` pre-creates the draft empty, so `_edit` fills the
  values a draft lacks (`fill_missing_values`) and the form's first save stores them
- `templates/semantic-ui/<model>/` - the Jinja templates of the pages
- `semantic-ui/js/<model>/` - the React entry points of the deposit form (`forms`) and the search (`search`)
- `webpack.py` - registration of the JS entry points

The MST Measurements section, and the Files section once a `…MSTTrace(s)RawData.xlsx` or an MO.Control `.ntp` project is uploaded, show "Fill from instrument files" (`mst/.../sections/RawDataImport.jsx`,
logic in `sections/rawData.js`). It calls `/api/mst-raw-data/<draft id>` (see `models/README.md`) and
shows the warnings, the MST traces and the dose-response charts. The depositor then picks what the
exports cannot tell from the record's own entities, chemical environments and results, and from the
`constants.js` lists (LED color, container); when the files lack the target concentration (an MO.Control
`.ntp`), it is entered there once, for every capillary. The traces chart names how many lines it draws
(the first replicate's capillaries) and how many measurements there are in all. In local development
(`FLASK_DEBUG`, form config `development` from `common.ui.DevelopmentFormComponent`) the Measurements section
also offers "Remove all measurements" (after a confirmation; the data analyses stay, unlinked).
In review mode (the reviewer's read-only form) the Measurements section shows "Instrument data" instead
(`RawDataPreview`): the same summary and charts, read only, loaded on request from the same endpoint (the
method's reviewers may read the draft's files), to check the measurements against the raw data. It fills the measurements, the data analyses and the
instrument settings, replacing the existing measurements or adding to them. Don't name a file in a
folder like a component in another case (`rawDataImport.js` beside `RawDataImport.jsx`): macOS
resolves `./RawDataImport` to either one.

The MST "Add a file" form fills the required file details it can tell from the chosen file
(`guessFileMetadata` in `sections/fileMetadata.js`): text or binary from the extension, the creation
date from the file itself (an xlsx's zip header, a PDF's `/CreationDate`), and for NanoTemper exports,
recognized by name, the context, origin, software and a description. It never overwrites what the
depositor typed and says which fields it filled.

## Shared components (`components`)

`components/semantic-ui/js` is the `@js` webpack alias, used by all models:

- `mbdb/forms` - the MBDB deposit form (sections, entities, building blocks, serializer). Its funding
  references are invenio's funding field, as in the community settings (`RecordInformation/FundingReferences.jsx`):
  awards searched in OpenAIRE, "Add custom" with MBDB's ROR funder picker (only there, through
  `OverridableContext`), review mode the same cards read-only. The record keeps RDM's funding shape, also of
  the records imported from rdm12; `fundingValues.js` (in the serializer) converts a custom award's title
  `{en}` and `url` identifier for the field.
- `mbdb/advanced-search` - the advanced search query builder
- `mbdb/dashboard` - the user dashboard (My MBDB): foldable facets, empty results
- `mbdb/requests` - request labels and badges in the dashboard
- `mbdb/vocabularies` - vocabulary list items
- `mbdb/communities` - the Members tab of a community for its members (the table header matching the rows),
  the settings' organizations, review policy (`ReviewPolicy`) and workflow explanation (`WorkflowInfo`)
- `mbdb-react-invenio-forms`, `mbdb-semantic-ui-react` - form fields, field help, help/review mode; its `Dropdown`
  replaces Semantic's: typing `*` or only spaces into a field with choices lists all of them (vocabulary
  fields send it to the server as the empty query, `MbdbVocabularyField`)

Components replacing the InvenioRDM ones are wired in `invenio.cfg` (`OAREPO_UI_OVERRIDES`).

## Custom pages

- `choose_method` - `/choose-method`, the start of a new deposition (pick a method)
- `pages` - static information pages linked from the header, footer and front page: `/tutorial`, `/supported-methods` (the landing page's method cards open it with `?method=MST`, and `custom-components.js` scrolls smoothly to that method), `/developers-team`, `/contact` (ported from rdm-12), `/communities-help` (how communities work, linked from the footer and the communities page), and `/communities-request` (the form to ask the administrators for a community, `common/requests/community_founding.py`). The blueprint also gives templates `mbdb_methods()`: the method models (code, name from the model's description, search page), sorted by code, which the front page lists in its "Search in" select and method cards
- `advanced_search` - the advanced search page
- `vocabulary_admin` - opens a vocabulary from the administration's Vocabulary Types list

## Building the UI

`./run.sh run` builds the assets and watches the sources. JS checks: `./run.sh jslint` (ESLint and Prettier)
and `npx jest [path]` (Jest, `*.test.js`, configured in `jest.config.js`; oarepo-cli's `./run.sh jstest --setup`
is not implemented). Jest resolves the `@js/...` aliases from the webpack project, so run `./run.sh install` (or
`invenio webpack create`) once before, and again after adding a model.

---

Last updated: 2026-12-09, Tim Kadlec
