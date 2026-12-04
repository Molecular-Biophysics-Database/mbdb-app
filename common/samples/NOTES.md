# Sample records

The samples are the prepared example records of mbdb-app-rdm-12 (`sample_data/<method>/<METHOD>.json` in the
`rdm-12` branch) and of mbdb-model, ported to the RDM 14 model. They contain no production data.

| File | What it is |
|---|---|
| `mst/rdm12-MST.json` | The MST sample of rdm-12, as it is there. |
| `bli/rdm12-BLI.json` | The BLI sample of rdm-12, as it is there. |
| `mp/rdm12-MP.json` | The MP sample of rdm-12, as it is there. |
| `spr/rdm12-SPR.json` | The SPR sample of rdm-12, as it is there. |
| `itc/rdm12-ITC.json` | The ITC sample of rdm-12, as it is there. |
| `<method>/rdm12-<METHOD>-converted.json` | The same, ported to the RDM 14 model (see below). Import with 0 validation errors. |
| `mp/example.json`, `-converted.json` | MP example from mbdb-model (`metadata_examples/MP.json`), ported the same way. |
| `upload_data.py` | Import script, see below. |
| `convert_production.py` | Parser of records exported from production MBDB, for the later data migration (see below). |

The `-converted.json` files are also used by the tests (`tests/test_datacite.py` runs over all of them, the forms'
`sections.test.js`).

## How the rdm-12 samples were ported

With `convert()` from `convert_production.py`, plus:

- `$schema` set to the model (`local://<method>-1.0.0.json`), `files: {enabled: true}` added;
- affiliations `{"id": "ror:<id>"}` -> `{"id": "<id>", "name": "<ROR name>"}`
  (`02hpadn98` Bielefeld University, `05gq02987` Brown University);
- `funding_references` left out: rdm-12's are only made-up OpenAIRE ids;
- schema versions set to the current ones: `general_parameters` 0.15.0, MST 0.9.12, BLI 0.9.9, MP 1.0.2,
  SPR 0.10.2, ITC 0.1.1 (their fields fit them unchanged);
- SPR: same depositors as the BLI sample, taken over converted;
- ITC: instrument `ins:4` (an MST instrument, which the ITC form does not offer) replaced by `ins:48`
  (MicroCal VP-ITC);
- ITC: `controlled` dropped from an entity's storage temperature (not in the model);
- MP (also `example-converted.json`): the data analysis' measurement links all had the id `rep_1`; each now
  has the id of the measurement it names (`rep_1`, `rep_2`, `rep_3`);
- BLI and SPR: `data_fitting` moved from inside the result reference to the data analysis item, where the model has it.

## Importing

```
.venv/bin/invenio shell common/samples/upload_data.py common/samples/mst/rdm12-MST-converted.json user@demo.org
```

Several at once: give more files or folders (a folder means its `*-converted.json` files), or none
for every converted sample. For testing, all of them as drafts of `mbdb_user@email.cz`:

```
.venv/bin/invenio shell common/samples/upload_data.py mbdb_user@email.cz
.venv/bin/invenio shell common/samples/upload_data.py common/samples/mp mbdb_user@email.cz   # only MP
```

- The draft is created by the system user and then handed over to the given owner, so they can edit it in the UI.
- Invenio never creates vocabulary items on its own. The script creates referenced items that are missing,
  from the data embedded in the record: affiliations, funders, awards, chemicals and organisms.
- Each run creates a new draft; vocabulary items are only created once.

## Production records need production parsers

Records exported from production MBDB use the old data format and **do not import into the new version as-is**.
Before migrating production data, `convert_production.py` (a first version of such a parser, checked on MST and
BLI records) has to repair them automatically:

```
python3 common/samples/convert_production.py <production export.json> [output.json]
```

It needs internet (funder ROR ids are looked up on api.ror.org). Read the `WARNING:` lines; if a funder name has
no exact ROR match, the script stops: find the funder on https://ror.org and add it to `KNOWN_FUNDERS`.
Do not commit production exports here.

What the parser has to do (at least):

1. **Drop export-only fields.** Keep only `$schema`, `metadata`, `files`, `custom_fields`. Drop `id`, `pids`
   (the production DOI cannot be registered here), `parent` (ownership, workflow), `access`, `stats`, `versions`,
   `links`, `state`, `status`, `is_draft`, `is_published`, `revision_id`, `created`, `updated`, `expanded`, ...
   DOIs and ownership must be migrated separately.
2. **Normalize vocabulary ids**, e.g. `"inchikey: OQNW..."` (stray space) -> `"inchikey:OQNW..."`.
3. **Affiliations: old MBDB format -> Invenio affiliations**: `{"id": "ror:<id>", "title": {"en": ...}}` ->
   `{"id": "<id>", "name": ...}` (plain ROR id).
4. **Funding: old OpenAIRE references -> Invenio funder/award**:
   `{"id": "oa:...", "funder_name", "grant_id", "title"}` ->
   `{"funder": {"id": "<ROR>", "name"}, "award": {"id": "<ROR>::<grant id>", "number", "title"}}`.
   The old records have only funder names; their ROR ids are looked up, names the ROR search does not find are
   mapped in `KNOWN_FUNDERS`.
5. **Instrument:** top-level `manufacturer` -> `props.manufacturer`.
6. **Drop old relation snapshots** (`"@v": "<uuid>::<revision>"`) everywhere in the record.
7. **Made-up ROR ids.** rdm-12 has affiliations created locally, with a uuid as ROR id (`"ror:<uuid>"`). They are
   kept with the uuid as id, but without a ROR identifier. Better: find the real ROR id and map it in the parser.
8. **Missing vocabulary items** (affiliations, funders, awards, chemicals, organisms) must exist before the record
   is created: created from the embedded data (as `upload_data.py` does) or added to `app_data/vocabularies`.

Open points:

- Production funding data is inconsistent between records (the same grant written with and without a prefix, the
  same project under different funders). Decide the canonical form and normalize in the parser before a bulk
  migration.
- Award ids contain the grant number as-is: a `/` in it may be a problem in URLs like `/api/awards/<id>`.
- Depositor identifiers stay as `orcid:...` strings (model field is a plain keyword array).
- Other models (SPR, ITC, MP) and other records may need more repairs.

---

Last updated: 2026-12-04, Tim Kadlec
