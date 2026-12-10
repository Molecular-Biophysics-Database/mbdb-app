# Migrating rdm-12 MBDB into RDM 14

Everything of an rdm-12 instance moves over: users (with their passwords, ORCID/e-INFRA logins, roles and
permissions, API tokens), records (published with their DOIs, deleted ones as tombstones, drafts in their
review state, owners, dates), files and requests (open ones stay open, closed ones keep their comments and
log). The data never goes into the repository or the image: the bundle is kept in S3 (private bucket),
copied into the running RDM 14 and imported there. Only the code is here.

```
 rdm-12 DB dump ──export_rdm12.sh──▶ bundle.tar.gz ──▶ S3 (private) ──▶ copied into RDM 14, import_bundle.py
   (locally)                         a few hundred KB,                    then verify_import.py
                                     personal data, password hashes
 rdm-12 files in S3 ─────────────── stay where they are, RDM 14 points at them ──────────────────────▶
```

## 1. Export (locally, from a database dump)

```bash
scripts/migration/export_rdm12.sh dump-<db>-<date>.sql.gz /tmp/mbdb-bundle     # outside the repository
tar czf bundle.tar.gz --no-xattrs -s '|^mbdb-bundle|bundle|' -C /tmp mbdb-bundle  # the archive holds bundle/
```

- Restores the dump into a throwaway PostgreSQL 16 container, applies all rdm-12 migrations
  (`invenio alembic upgrade heads` with the rdm-12 checkout, `RDM12_DIR`, default `../mbdb-app-rdm-12`), exports
  and removes the container. The real rdm-12 database is never touched.
- Records are converted to the RDM 14 model by `common/samples/convert_production.py` (needs internet for ROR);
  problems are listed as `FAILED`/`WARNING` and kept in the manifest.
- `manifest.json` (records: ids, state, DOI, owner, dates, tombstone, files with their S3 URIs and metadata),
  `records/` (converted records), `accounts.json` and `requests.json` (rdm-12's rows as they are).

## 2. Import (in the running RDM 14)

The import is a script in the image. It runs with the app's own configuration, so it can run inside any
RDM 14 pod, either copied in by hand or as a Job:

```bash
# by hand: copy the bundle into a pod of the app and run it there
kubectl cp bundle.tar.gz <namespace>/<app pod>:/tmp/bundle.tar.gz
kubectl exec -n <namespace> <app pod> -- sh -c 'cd /tmp && tar xzf bundle.tar.gz && cd /repository &&
  DOI_PREFIX=... invenio shell scripts/migration/import_bundle.py /tmp/bundle &&
  invenio shell scripts/migration/verify_import.py /tmp/bundle'
kubectl exec -n <namespace> <app pod> -- rm -rf /tmp/bundle /tmp/bundle.tar.gz
```

or as a Job: `k8s/base/import-job.yaml` (an init container fetches the bundle from S3) is the template to add to
the deployment's Helm chart. `k8s/` in this repository is only for the local simulation (below).

Settings (environment variables; `invenio shell` takes options after the script for itself):

| | stage | production |
|---|---|---|
| `DOI_PREFIX` | the DataCite test prefix (`10.82657`): published records get `10.82657/<id>` | not set: the records keep their DOIs `10.71479/<id>` |
| `RDM12_SECRET_KEY` | rdm-12's `SECRET_KEY`, to move API tokens; not set: tokens are skipped (reported) | same |

What `import_bundle.py` does, in this order:

1. **Accounts** (`import_accounts.py`): users matched by email (an existing account here is kept as it is), the
   others inserted as they were, with the same password hash. Login information, ORCID/e-INFRA identities,
   roles (`reviewer_mst`, ... are the same in both), role memberships, admin permissions, API tokens (decrypted
   with `RDM12_SECRET_KEY`, encrypted with this instance's key). User ids differ between the instances; owners,
   requests and tombstones are mapped.
2. **Records**, with their rdm-12 record and parent ids (old links and DOIs keep pointing at them):
   - published ones are published with their DOI, `retracting` ones too (their delete request stays open),
     deleted ones become the same tombstone (reason, note, who, when);
   - **nothing is sent to DataCite**: no DOI is minted, updated or hidden, no concept DOI is created (rdm-12 had
     none). The DOI is only marked registered;
   - drafts keep their state: `draft`, `submitted` (waiting for a reviewer), `accepted` (here `approved`);
   - created/updated dates and owners as in rdm-12;
   - **files stay where they are**: each file points at rdm-12's object in S3 (same URI, size, checksum, file
     metadata), read-only. Nothing is copied.
3. **Requests** (`import_requests.py`) with the same id, number, status, dates, comments and log. Nothing is run
   (no action, no notification). `submit_draft` -> `publish_draft`, `publish_accepted_draft` ->
   `publish_approved_draft`, reviews sent to the old `reviewer` group -> `reviewer_<method>`. Left out (reported):
   `assign_doi` (no such request here) and requests of drafts deleted in rdm-12 (nothing can show them).
4. The search index of users, groups, requests and events.

It is re-runnable: what exists is skipped or completed. `verify_import.py` then checks every user, record and
request against the bundle (state, owner, DOI, files, dates, comments) and prints each mismatch.

### Before running it

- **Production**: the DOI settings (admin, `community_doi_settings`) must have prefix `10.71479`, otherwise
  publishing refuses the DOIs ("Wrong DOI prefix").
- The app's S3 credentials must be able to read rdm-12's buckets (`avcrbu-repo-mbdb-prod`,
  `avcrbu-repo-mbdb-stage-001` in the May stage dump: stage records point mostly at the prod bucket).
- Into a freshly deployed RDM 14 (users created by its setup are matched by email), with rdm-12 read-only.
- After the switch: old URLs (and DataCite's URLs, if they differ) pointed at RDM 14.

Not migrated: login sessions (everyone logs in again), the record snapshots of rdm-12's requests (no such
table here), download/view statistics (they are in rdm-12's search cluster, not in the database dump).

## 3. Local simulation (OrbStack Kubernetes)

```bash
orb start k8s                                         # once; restarts OrbStack's docker containers
scripts/migration/export_rdm12.sh ~/Documents/dump-....sql.gz /tmp/mbdb-bundle
scripts/migration/k8s/local/simulate.sh /tmp/mbdb-bundle
```

`simulate.sh` plays stage on this Mac:

- `fresh_instance.sh` sets up an **empty RDM 14** next to the development one: database `mbdb-migtest`, search
  prefix `mbdb-migtest-`, its own Redis databases and RabbitMQ vhost (`migtest.env`). It is recreated on every
  run; the development instance is not touched.
- The production image is built (`docker/Dockerfile.production`, first time only; the current
  `scripts/migration` is layered on top).
- The docker-compose S3 stands in for S3: the bundle in bucket `mbdb-migration`, and **placeholder objects** at
  the rdm-12 file paths (`placeholder_files.py`, simulation only).
- The Job of `k8s/base` runs on OrbStack's Kubernetes against the fresh instance (`k8s/local`, services reached as
  `host.orb.internal`, `DOI_PREFIX` of the DataCite test account), then `verify_import.py`.

Look at the result: `source scripts/migration/k8s/local/migtest.env` before `invenio` commands. Clean up:
`kubectl --context orbstack delete namespace mbdb-migration`, `docker exec mbdb-app-14-db-1 dropdb -U mbdb-app mbdb-migtest`.

---

Last updated: 2026-12-09, Tim Kadlec
