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
- `semantic-ui/js/<model>/` - the React entry points of the deposit form (`forms`) and the search (`search`),
  and the method's own sections; what every method shares is in `components` (below), not in a method
- `webpack.py` - registration of the JS entry points

## Shared components (`components`)

`components/semantic-ui/js` is the `@js` webpack alias, used by all models:

- `mbdb/forms` - the MBDB deposit form (sections, entities, building blocks, serializer). Its funding
  references are invenio's funding field, as in the community settings (`RecordInformation/FundingReferences.jsx`):
  awards searched in OpenAIRE, "Add custom" with MBDB's ROR funder picker (only there, through
  `OverridableContext`), review mode the same cards read-only. The record keeps RDM's funding shape, also of
  the records imported from rdm12; `fundingValues.js` (in the serializer) converts a custom award's title
  `{en}` and `url` identifier for the field. The sections every method has: `sections/Files` (file table, upload,
  file details; `FileApiClient` sends a file's metadata with it), `sections/DataAnalysis` (`dataAnalysisSection`,
  configured by each method), `shared/paths.js` (the method section paths) and `shared/measurement.js`.
- `mbdb/search` - the search result item of every method (`ResultsListItem.jsx`)
- `mbdb/advanced-search` - the advanced search query builder
- `mbdb/dashboard` - the user dashboard (My MBDB): foldable facets (also those of the general search,
  `/search`), empty results
- `mbdb/requests` - request labels and badges in the dashboard; the labels and icons of MBDB's own request
  types (`PublishApprovedType.jsx`, registered in `invenio.cfg` on every page that shows requests), without
  which a list shows the bare type id and a "+"
- `mbdb/vocabularies` - vocabulary list items
- `mbdb/communities` - the Members tab of a community for its members (the table header matching the rows),
  the settings' organizations, review policy (`ReviewPolicy`) and workflow explanation (`WorkflowInfo`)
- `mbdb-react-invenio-forms`, `mbdb-semantic-ui-react` - form fields, field help, help/review mode; its `Dropdown`
  replaces Semantic's: typing `*` or only spaces into a field with choices lists all of them (vocabulary
  fields send it to the server as the empty query, `MbdbVocabularyField`)

Components replacing the InvenioRDM ones are wired in `invenio.cfg` (`OAREPO_UI_OVERRIDES`).

## Custom pages

- `choose_method` - `/choose-method`, the start of a new deposition (pick a method)
- `pages` - static information pages linked from the header, footer and front page: `/tutorial` (how to deposit; for users with a `reviewer_<method>` role also how to review, with the assignment), `/supported-methods` (the landing page's method cards open it with `?method=MST`, and `custom-components.js` scrolls smoothly to that method), `/developers-team`, `/contact` (ported from rdm-12), `/communities-help` (how communities work, linked from the footer and the communities page), and `/communities-request` (the form to ask the administrators for a community, `common/requests/community_founding.py`). The blueprint also gives templates `mbdb_methods()`: the method models (code, name from the model's description, search page), sorted by code, which the front page lists in its "Search in" select and method cards
- `advanced_search` - the advanced search page
- `vocabulary_admin` - opens a vocabulary from the administration's Vocabulary Types list

## Building the UI

`./run.sh run` builds the assets and watches the sources. JS checks: `./run.sh jslint` (ESLint and Prettier)
and `npx jest [path]` (Jest, `*.test.js`, configured in `jest.config.js`; oarepo-cli's `./run.sh jstest --setup`
is not implemented). Jest resolves the `@js/...` aliases from the webpack project, so run `./run.sh install` (or
`invenio webpack create`) once before, and again after adding a model.

---

Last updated: 2026-12-19, Tim Kadlec
