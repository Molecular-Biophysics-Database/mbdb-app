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
  components, blueprint and `finalize_app`
- `templates/semantic-ui/<model>/` - the Jinja templates of the pages
- `semantic-ui/js/<model>/` - the React entry points of the deposit form (`forms`) and the search (`search`)
- `webpack.py` - registration of the JS entry points

The MST Measurements section, and the Files section once a `…MSTTrace(s)RawData.xlsx` is uploaded, show "Fill from instrument files" (`mst/.../sections/RawDataImport.jsx`,
logic in `sections/rawData.js`). It calls `/api/mst-raw-data/<draft id>` (see `models/README.md`) and
shows the warnings, the MST traces and the dose-response charts. The depositor then picks what the
exports cannot tell from the record's own entities, chemical environments and results, and from the
`constants.js` lists (LED color, container). It fills the measurements, the data analyses and the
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

- `mbdb/forms` - the MBDB deposit form (sections, entities, building blocks, serializer)
- `mbdb/advanced-search` - the advanced search query builder
- `mbdb/dashboard` - the user dashboard (My MBDB): foldable facets, empty results
- `mbdb/requests` - request labels and badges in the dashboard
- `mbdb/vocabularies` - vocabulary list items
- `mbdb-react-invenio-forms`, `mbdb-semantic-ui-react` - form fields, field help, help/review mode; its `Dropdown`
  replaces Semantic's: typing `*` or only spaces into a field with choices lists all of them (vocabulary
  fields send it to the server as the empty query, `MbdbVocabularyField`)

Components replacing the InvenioRDM ones are wired in `invenio.cfg` (`OAREPO_UI_OVERRIDES`).

## Custom pages

- `choose_method` - `/choose-method`, the start of a new deposition (pick a method)
- `pages` - static information pages linked from the header, footer and front page: `/tutorial`, `/supported-methods`, `/developers-team`, `/contact` (ported from rdm-12)
- `advanced_search` - the advanced search page
- `vocabulary_admin` - opens a vocabulary from the administration's Vocabulary Types list

## Building the UI

`./run.sh run` builds the assets and watches the sources. JS checks: `./run.sh jslint` (ESLint and Prettier)
and `npx jest [path]` (Jest, `*.test.js`, configured in `jest.config.js`; oarepo-cli's `./run.sh jstest --setup`
is not implemented). Jest resolves the `@js/...` aliases from the webpack project, so run `./run.sh install` (or
`invenio webpack create`) once before, and again after adding a model.

---

Last updated: 2026-12-04, Tim Kadlec
