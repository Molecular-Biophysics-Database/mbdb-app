# app_data

Data loaded whenever a new instance of MBDB is set up: the vocabularies (rdm-12: `common/fixtures`) and, for
local development, work communities with their members (`communities/`).

## Loading

The vocabularies are loaded by `./run.sh services setup` (also part of `./run.sh reset`), or by hand:

```bash
./run.sh invenio rdm-records fixtures
```

`invenio.cfg` loads them sequentially (`MAX_VOCABULARIES_PARALLEL_WORKERS = 1`).

## Communities (`communities/<slug>/`)

`community.yaml` (slug, metadata, access, members), `page.html` (About), `curation_policy.html` and `logo.png`.
Loaded by

```bash
./run.sh invenio shell scripts/setup_community.py lab59
```

after `scripts/setup_roles.py test-users`: missing member accounts get the password of `mbdb_user@email.cz`,
the members become exactly those listed, the one with `role: owner` is the PI. Safe to run repeatedly.
`lab59` - the Laboratory of Structure and Function of Biomolecules (IBT CAS), PI Jan Dohnálek, 9 members.
Their emails are real: local development only (Mailpit), a server would email them.
`test` - the community of the test deployment: PI `mbdb_pi`, members `mbdb_user` and `mbdb_user2`, no logo.
`invenio rdm-records fixtures` loads it there by itself, with one sample draft per method, where
`USERS_PASSWORD` is set (`common/app_data.py`).

## Configuring the loader (`vocabularies.yaml`)

In order for a vocabulary to be loaded, it needs to be registered in `vocabularies.yaml` with its pid type
and data file:

```yaml
chemicals:
  pid-type: v-che
  data-file: vocabularies/chemicals.yaml
```

## Structure

The basic structure of a vocabulary item is:

```yaml
- id: !!str
  title:
    en: !!str
  props:          # optional
    !!str: !!str
```

`id` and `title` are mandatory. Affiliations, funders and awards are Invenio's dedicated vocabularies, with
their own structure (e.g. affiliations: `id` is the plain ROR id, `name`, `identifiers`, `country_name`).

### Custom fields

Non-string data (e.g. a chemical's molecular weight) is stored in `custom_fields`, defined in `invenio.cfg`
as `VOCABULARIES_CF`:

```python
VOCABULARIES_CF = [
    ComplexCF("molecular_weight", [DoubleCF("value"), KeywordCF("unit")]),
    KeywordCF("chemical_formula"),
    KeywordCF("additional_identifiers", multiple=True),
]
```

```yaml
- id: inchikey:XLYOFNOQVPJJNP-UHFFFAOYSA-N
  title:
    en: Water
  custom_fields:
    chemical_formula: H2O
    molecular_weight: {unit: g/mol, value: 18.02}
    additional_identifiers: [cid:962]
```

Custom fields are added to **all** vocabularies, so use them sparingly and avoid name conflicts. They cannot
be made mandatory, as that would make them required in all vocabularies. After changing them, run
`./run.sh invenio oarepo cf init`.

The vocabulary editor (`/vocabularies/chemicals/...`) shows the chemicals' formula and molecular weight as set
in `VOCABULARIES_CF_UI` (per vocabulary type; a dotted `field` such as `molecular_weight.value` edits a part
of a complex field). `additional_identifiers` has no input there.

## External searching

Affiliations, awards and chemicals are searched live in the deposit form (ROR, OpenAIRE and PubChem, see
[common/README.md](../common/README.md)); a picked item is created in the local vocabulary when the record is
saved; the local files hold the items production had.

## Community types (`vocabularies/community_types.yaml`)

The types of a community (its settings): Invenio's (organization, event, topic, project) and MBDB's
laboratory. A vocabulary registered here replaces Invenio's fixture of the same type, so the file repeats
Invenio's types; keep them in sync when upgrading. The fixtures load only on setup: in an existing instance
add a new type by hand (Python, in `invenio shell`):

```python
from invenio_access.permissions import system_identity
from invenio_vocabularies.proxies import current_service
current_service.create(system_identity, {"id": "laboratory", "type": "communitytypes", "title": {"en": "Laboratory", "cs": "Laboratoř"}})
```

## Port from production (`vocabularies/convertors/convert_production.py`)

The vocabularies are those of production MBDB (rdm-12, mbdb-data.org/api/vocabularies), ported by

```bash
.venv/bin/python app_data/vocabularies/convertors/convert_production.py
```

It overwrites the files in `vocabularies/` (except community types) with the current production items. Ids
are the ones `common/samples/convert_production.py` gives migrated records: spaced ids normalized
(`inchikey: X` -> `inchikey:X`), affiliations without `ror:` (made-up `ror:<uuid>` ones keep the uuid, without a
ROR identifier), grants split into funders (ROR, looked up by name, `KNOWN_FUNDERS` there) and awards
`<funder ROR id>::<grant number>`. Grants that become the same award are kept once (printed as `WARNING`).

---

Last updated: 2026-12-18, Tim Kadlec
