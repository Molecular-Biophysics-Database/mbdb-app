# Molecular Biophysics Database

Molecular Biophysics Database (MBDB) collects raw data produced in experiments with biomolecular samples,
biological material or other material, using molecular biophysics methods, such as Microscale Thermophoresis (MST),
Biolayer interferometry (BLI), Mass photometry (MP) and others.

This branch (`rdm-14`) is MBDB on InvenioRDM 14 / OARepo 14 (`oarepo[s3,rdm]>=14`, `oarepo-app>=8.3.3`, the release that drops the vulnerable `orjson`).
The previous version, on InvenioRDM 12, lives in the `rdm-12` branch.

## Funding

This project is supported by:

![EU, MSMT, EOSC Logo](static/images/eu-msmt-eosc.svg)

## Requirements

 * Linux or macOS (Windows is not supported)
 * Docker (or OrbStack) with Docker Compose
 * Python 3.14
 * Git
 * Bash, version 5+
 * uv (python package management)
 * Node.js >= 20
 * pnpm (JS package management, `.invenio`: `javascript_package_manager = pnpm`)
 * ImageMagick

OARepo packages and the CESNET build of `invenio-cli` are not on public PyPI. `run.sh` adds the CESNET
GitLab package registry as an extra index (`UV_EXTRA_INDEX_URL`), so nothing needs to be configured by hand.

## Installation (local development)

Security note! Running an instance of the MBDB as described below is suitable for local development.
**IT SHOULD NOT BE USED IN PRODUCTION.**

All repository commands go through `./run.sh`, a wrapper around `oarepo-cli repository`. On its first run
it creates `.tools/venv` with `oarepo-cli` in it (`./run.sh self-update` reinstalls it).

1. Clone this repository and switch to the `rdm-14` branch.
2. `./run.sh install` - creates `.venv` from `pyproject.toml`/`uv.lock`, the Invenio instance
   (`.venv/var/instance`, with `invenio.cfg` symlinked) and builds the UI assets.
3. `./run.sh services setup` - starts the Docker services (`docker/docker-compose.yml`), creates the
   database tables and search indices and loads the vocabularies from `app_data`
   (see [app_data/README.md](app_data/README.md)).
4. `./run.sh run` - starts the services (if not running), the development server and Celery.
   The site is at https://127.0.0.1:5000, the API at https://127.0.0.1:5000/api
   (self-signed certificate from `docker/development.crt`).
5. Create the roles and the local test users (see [Users and roles](#users-and-roles)):
   ```bash
   ./run.sh invenio shell scripts/setup_roles.py test-users
   ```
6. Optionally load sample records (see [common/samples/NOTES.md](common/samples/NOTES.md)):
   ```bash
   .venv/bin/invenio shell common/samples/upload_data.py mbdb_user@email.cz
   ```

To start from scratch (**deletes all data**: containers, `.venv`, `uv.lock`, `.invenio.private`), run
`./run.sh reset`, then `./run.sh run`. Note that `reset` deletes `uv.lock`: restore it with
`git checkout uv.lock` unless you want to upgrade the dependencies.

### Docker services

`docker/docker-compose.yml` (project `mbdb-app-14`) runs the services on non-default ports, so they do not clash
with an rdm-12 instance or other projects. The ports are set in `variables`:

| Service | Image | Port on 127.0.0.1 |
|---|---|---|
| PostgreSQL (`db`) | postgres:15-alpine | 5632 |
| OpenSearch (`search`) | opensearch 2 | 9400 |
| Redis (`cache`) | redis:7 | 6579 |
| RabbitMQ (`mq`) | rabbitmq:3-management | 5872, admin 15872 |
| S3 (`s3`) | rustfs | 9000, console 9001 |
| Mailpit (`mailpit`) | axllent/mailpit | SMTP 1125, web http://127.0.0.1:8125 |

- `s3-init` creates the `default` bucket once; without it uploads fail with `NoSuchBucket`. Large files are uploaded
  in parts from the browser straight to S3, which needs the CORS rules `S3_BUCKET_CORS_RULES` in `invenio.cfg`
  (applied by `invenio s3 create-bucket`).
- Metadata-only records are off (`allow_metadata_only_records=False` in `configure_files`): every record
  carries files, so a draft without files reports just "Missing uploaded files."
- In local development (`FLASK_DEBUG`, set by `./run.sh run`) all emails go to Mailpit, open
  http://127.0.0.1:8125 to read them.

### Configuration

- `invenio.cfg` - the main configuration (models, workflows, requests, UI overrides, files, DataCite, ...).
- `variables` - environment variables of the instance (service ports, credentials of the local services).
  Development values only; production sets them in its deployment.
- `.invenio` - `invenio-cli` settings (RDM flavour, uv, pnpm). `.invenio.private` is generated per machine.
- `~/.envrc.local` or the environment - your own secrets, never commit them.

### Users and roles

Locally you log in with email and password (`INVENIO_ACCOUNTS_LOCAL_LOGIN_ENABLED=True`) or with ORCID.
ORCID login is on only when `INVENIO_ORCID_CLIENT_ID` and `INVENIO_ORCID_CLIENT_SECRET` are set (put them in
the gitignored `.env`; they are production ORCID public-API credentials). The redirect URI
`https://127.0.0.1:5000/oauth/authorized/orcid/` must be registered for that client at
https://orcid.org/developer-tools. ORCID gives no email, so the first ORCID login asks for one and sends a
confirmation to Mailpit.

e-INFRA login (`oarepo-oidc-einfra`) is on only when `INVENIO_REMOTE_AUTH_ENABLED=true` and
`INVENIO_EINFRA_CONSUMER_KEY` / `INVENIO_EINFRA_CONSUMER_SECRET` are set, meant for the test deployment.
Register `<site UI URL>/oauth/authorized/e-infra/` as the client's redirect URI. While it is on, user
profiles are read-only (name and email come from e-INFRA).

`scripts/setup_roles.py` creates the roles the workflows use, and with `test-users` one user for each
(it asks for their password, or takes `USERS_PASSWORD`):

| User | Role |
|---|---|
| `mbdb_user@email.cz` | none, a depositor |
| `mbdb_user2@email.cz` | none, a second depositor, e.g. a member of `mbdb_pi`'s community |
| `mbdb_pi@email.cz` | none, e.g. the PI (owner) of a test community |
| `mbdb_reviewer_mst@email.cz`, `mbdb_reviewer_bli@email.cz`, `mbdb_reviewer_mp@email.cz` | `reviewer_<method>` |
| `mbdb_editor@email.cz` | `editor` |
| `mbdb_administrator@email.cz` | `administrator` (also gets the administration pages) |

It also writes a REST token for each new test user to `~/Desktop/mbdb_localdev_tokens.txt`.
A new instance needs no extra step (`common/workflows/roles.py`):
- `invenio rdm-records fixtures`, the last step of `invenio-cli services setup -n`, creates the roles
  everywhere, production too, and where `USERS_PASSWORD` is set (the test deployment, never production)
  the test users, without REST tokens. Rerun it when a new model needs its reviewer role on a server.
- in local development (`FLASK_DEBUG`) the app also does this on every start, the test users with the
  password of `mbdb_user@email.cz` once the script created it, so a new model gets its role by itself.
  Elsewhere app start touches neither the database nor search (`./run.sh install` in a build container).

The test deployment also gets test data from `invenio rdm-records fixtures`, the last step of
`services setup` (`common/app_data.py`, the `oarepo.fixtures` entry point `test_data`): the community
`test` (`app_data/communities/test/`, PI `mbdb_pi`, members `mbdb_user` and `mbdb_user2`) and the rdm-12
sample of each method as a draft of `mbdb_user`. Only where `USERS_PASSWORD` is set, and only once: when
the community exists, nothing is loaded again.

In production add people with `invenio roles add <email> <role>`. The RO-Crate download of records is for administrators only; allow it
in production with `invenio access allow aip-access role administrator` (`common/README.md`). Communities are asked for on `/communities-request` and created when an
administrator accepts the request; an administrator changes a community's PI in its Members tab or with
`scripts/change_pi.py`. What the roles may do is described in
[common/workflows/README.md](common/workflows/README.md).

### Console output

Every process (web server, celery worker, each of its workers) builds the models and prints its start-up log,
so the console repeats it. Quietened: oarepo-model's two expected messages ("Cannot generate facets for the
pid-relation's 'keys'", "Type keyword is already registered", `models/__init__.py`) and the libraries'
deprecation warnings (`invenio.cfg`). The `delete_logs` task fails with `index_not_found_exception` for
`mbdb-app-job-logs` until a job has run once and created the index; it is harmless.

### DOI (DataCite)

DataCite is enabled in test mode (`DATACITE_ENABLED`, `DATACITE_TEST_MODE` in `invenio.cfg`). The prefix and
credentials are set in the administration (DOI configuration), not in the environment. Use the DataCite test
API (https://api.test.datacite.org) for local development. The DataCite metadata is built from the MBDB
metadata by `common/datacite.py`.

## Repository layout overview

- `run.sh` - the `oarepo-cli repository` wrapper
- `invenio.cfg` - the main configuration file of the repository
- `variables` - environment of the local instance
- `pyproject.toml` / `uv.lock` - python dependencies and the registration of blueprints, webpack bundles, ...
- `package.json` / `pnpm-lock.yaml` - JS tooling (eslint, prettier, jest)
- `models` - the data models (MST, BLI, MP, SPR, ITC) and their search facets, see [models/README.md](models/README.md)
- `common` - shared code: workflows, requests, DataCite, ROR/OpenAIRE lookups, sample data,
  see [common/README.md](common/README.md)
- `ui` - UI of the models and the custom pages, see [ui/README.md](ui/README.md)
- `templates` - overrides of the InvenioRDM templates, see [templates/README.md](templates/README.md)
- `assets`, `static` - Semantic-UI theme and static images
- `app_data` - vocabularies loaded on setup, see [app_data/README.md](app_data/README.md)
- `scripts` - administration scripts (`setup_roles.py`)
- `docker` - docker-compose of the local services, development certificate, uwsgi config,
  `Dockerfile.production` (the server image, see below)
- `i18n`, `translations`, `oarepo.yaml` - translations (`./run.sh translations`)
- `tests` - unit tests
- `.github/workflows` - CI: installs the dependencies and runs the unit tests (`build.yaml`), started by hand with the Dispatch workflow (`manual.yaml`) on a branch; its result shows on the branch's pull request
- `.venv` (the repository) and `.tools` (oarepo-cli) - virtual environments, do not modify them by hand

Further information is in the README inside the respective folders.

## Common commands

| Command | What it does |
|---|---|
| `./run.sh install` | install/sync the repository into `.venv` |
| `./run.sh run` | start services, server and Celery (`--no-celery` runs plain `invenio run`) |
| `./run.sh services start\|stop\|setup\|destroy` | manage the Docker services |
| `./run.sh invenio <args>` | run an `invenio` command in `.venv` |
| `./run.sh shell` | bash with `.venv` activated |
| `./run.sh test` | run the tests (pytest) |
| `./run.sh lint`, `./run.sh format`, `./run.sh check` | ruff and type checks / format / check without changes |
| `./run.sh jslint`, `./run.sh jstest` | ESLint + Prettier / Jest |
| `./run.sh translations` | extract, merge and compile translations |
| `./run.sh index rebuild` | recreate and reindex the search indices (records and drafts; Celery must run to finish it) |
| `./run.sh alembic revision\|apply\|check` | database migrations (`common/alembic`) |
| `./run.sh local add <path>` | use a local checkout of a library (editable, `[tool.uv.sources]`) |
| `./run.sh upgrade` | remove `.venv` and `uv.lock` and reinstall with the newest allowed versions |
| `./run.sh reset` | wipe all data and reinstall (asks first) |
| `./run.sh info` | python version and the registered models |

## Upgrading dependencies

```bash
./run.sh upgrade
```

removes `.venv`, `uv.lock` and the uv cache and installs the newest versions allowed by `pyproject.toml`.
Run the tests and commit the new `uv.lock`.

## Server image

```bash
docker build --platform linux/amd64 -f docker/Dockerfile.production -t mbdb-app .
```

builds on oarepo's base images (`oarepo/oarepo-base-development:14` for the build,
`oarepo/oarepo-base-production:14` for the result, both amd64 only) with the same `./run.sh install` as
locally, into `/invenio/venv`. It also installs Pango and fonts for the PDF export of records
(see [common/README.md](common/README.md)).

## Testing

```bash
./run.sh test
```

The tests in `tests` are unit tests: they need no database, search or network, so they also run in CI
(`.github/workflows/build.yaml`, `uv run pytest -q tests`). The tests that create the app read `invenio.cfg`
from the instance folder: `.venv/var/instance` after `invenio-cli install`, the repository itself in CI
(`INVENIO_INSTANCE_PATH`).

## Useful commands

The commands below use the Invenio of `.venv`: activate it first (`source .venv/bin/activate`), or prefix them
with `./run.sh invenio` instead of `invenio`.

```bash
# clear and recreate db tables
invenio db destroy --yes-i-know
invenio db init
invenio db create

# clear and recreate search indices, then reindex
./run.sh index rebuild

# initialise custom fields (vocabularies, communities)
invenio oarepo cf init
invenio communities custom-fields init

# load the vocabularies from app_data
invenio rdm-records fixtures

# create a user and a REST token
invenio users create --password 123456 -a -c test.user@fake.no
export REPOTOKEN=$(invenio tokens create -n resttest -u test.user@fake.no)
```

### REST API (local development)

Each model has its own endpoint, `/api/<model>/` (`mst`, `bli`, `mp`, `spr`, `itc`); `/api/records` and
`/api/user/records` search all models. With a token (`REPOTOKEN`, e.g. from
`~/Desktop/mbdb_localdev_tokens.txt`):

```bash
# list my drafts and records
curl -k -H "Authorization: Bearer $REPOTOKEN" https://127.0.0.1:5000/api/user/records

# read a draft
curl -k -H "Authorization: Bearer $REPOTOKEN" https://127.0.0.1:5000/api/mst/<id>/draft

# files of a draft: start the upload, send the content, commit
curl -k -XPOST -H "Authorization: Bearer $REPOTOKEN" -H "Content-Type: application/json" \
  -d '[{"key": "data.txt"}]' https://127.0.0.1:5000/api/mst/<id>/draft/files
curl -k -XPUT -H "Authorization: Bearer $REPOTOKEN" -H "Content-Type: application/octet-stream" \
  --data-binary @data.txt https://127.0.0.1:5000/api/mst/<id>/draft/files/data.txt/content
curl -k -XPOST -H "Authorization: Bearer $REPOTOKEN" \
  https://127.0.0.1:5000/api/mst/<id>/draft/files/data.txt/commit
```

To get drafts with realistic data use `common/samples/upload_data.py` (see [common/samples/NOTES.md](common/samples/NOTES.md)).

---

Last updated: 2026-12-19, Tim Kadlec
