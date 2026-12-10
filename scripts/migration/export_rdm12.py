"""Export the records of an rdm-12 MBDB database (migrated to rdm-12 head) into a migration bundle.

    python3 scripts/migration/export_rdm12.py "<psql command>" <bundle dir>

e.g. python3 scripts/migration/export_rdm12.py "docker exec -i mbdb-rdm12-migration psql -U user -d db" bundle

Exported: published records (live and deleted, with their tombstone), drafts that were never published,
the accounts (users with password hashes, logins, roles, permissions, API tokens still encrypted with
rdm-12's SECRET_KEY) and the requests with their events. Deleted drafts are gone in rdm-12 already.
Each record is converted to the RDM 14 model with common/samples/convert_production.py (needs internet:
ROR lookups); accounts and requests are rdm-12's rows as they are.

The bundle holds personal data and password hashes: keep it out of the repository (see README.md).

    <bundle dir>/manifest.json              one entry per record, see entry() below
    <bundle dir>/records/<model>/<id>.json  the converted record
    <bundle dir>/accounts.json              table -> rows, see ACCOUNT_TABLES
    <bundle dir>/requests.json              the requests, each with its "events"
"""

import json
import shlex
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from common.samples.convert_production import convert  # noqa: E402

MODELS = ("mst", "bli", "spr", "itc", "mp")

# one JSON object per row: the record as stored, its owner's email and its files (still in rdm-12's S3)
SQL = """
select jsonb_build_object(
  'record', r.json,
  'owner_email', u.email,
  'owner_id', u.id,
  'parent_id', p.json->>'id',
  'created', r.created,
  'updated', r.updated,
  'files', coalesce((
    select jsonb_agg(jsonb_build_object('key', f.key, 'metadata', f.json->'metadata',
                                        'uri', ff.uri, 'size', ff.size, 'checksum', ff.checksum)
                     order by f.key)
    from {m}_{files_table} f
    join files_object o on o.version_id = f.object_version_id
    join files_files ff on ff.id = o.file_id
    where f.record_id = r.id), '[]'::jsonb))
from {m}_{table} r
left join {m}_parent_record_metadata p on p.id = r.parent_id
left join accounts_user u on u.id = (p.json->'access'->'owned_by'->>'user')::int
where r.json is not null and {where}
order by r.created
"""

# P: published, D: deleted (a tombstone with a DOI)
PUBLISHED = dict(table="metadata", files_table="file_metadata", where="r.deletion_status in ('P', 'D')")
# a draft row with json whose record is not published (a published record's draft has json null)
UNPUBLISHED_DRAFTS = dict(
    table="draft_metadata",
    files_table="file_draft_metadata",
    where="not exists (select 1 from {m}_metadata pub where pub.id = r.id)",
)


# rdm-12 rows as they are (timestamps: UTC without time zone)
ACCOUNT_TABLES = {
    "accounts_user": "select * from accounts_user order by id",
    "accounts_user_login_information": "select * from accounts_user_login_information",
    "accounts_useridentity": "select * from accounts_useridentity",
    "oauthclient_remoteaccount": "select * from oauthclient_remoteaccount",
    "accounts_role": "select * from accounts_role",
    "accounts_userrole": "select * from accounts_userrole",
    "access_actionsusers": "select * from access_actionsusers",
    "access_actionsroles": "select * from access_actionsroles",
    "accounts_domains": "select * from accounts_domains",
    "oauth2server_client": "select * from oauth2server_client",
    # tokens stay encrypted (rdm-12's SECRET_KEY); bytea -> the text it holds
    "oauth2server_token": """select id, client_id, user_id, token_type, expires, _scopes, is_personal, is_internal,
                                    convert_from(access_token, 'UTF8') access_token,
                                    convert_from(refresh_token, 'UTF8') refresh_token
                             from oauth2server_token""",
}

REQUESTS = """
select r.*, coalesce((select jsonb_agg(to_jsonb(e) order by e.created) from request_events e
                      where e.request_id = r.id), '[]'::jsonb) events
from request_metadata r order by r.created
"""


def query(psql, sql):
    """The rows of a query, as dicts."""
    sql = f"select to_jsonb(q) from ({sql}) q"
    output = subprocess.run(
        [*shlex.split(psql), "-v", "ON_ERROR_STOP=1", "-Atc", sql], check=True, capture_output=True, text=True
    ).stdout
    return [json.loads(line) for line in output.splitlines() if line]


def rows(psql, model, record_query):
    sql = SQL.format(m=model, **record_query).replace("{m}", model)
    return [row["jsonb_build_object"] for row in query(psql, sql)]


def entry(model, row, bundle):
    record = row["record"]
    item = {
        "source_id": record["id"],
        # kept in RDM 14: the DOI of a published record is 10.71479/<source_id>
        "source_parent_id": row["parent_id"],
        "model": model,
        # rdm-12 state: published, retracting (published, delete requested), deleted, draft, submitted, accepted
        "source_state": record.get("state"),
        "tombstone": record.get("tombstone"),
        "created": row["created"],
        "updated": row["updated"],
        "source_doi": ((record.get("pids") or {}).get("doi") or {}).get("identifier"),
        "owner_email": row["owner_email"],
        "owner_id": row["owner_id"],
        "files": row["files"],
    }
    try:
        converted, item["warnings"] = convert(record)
    except Exception as e:  # report and go on: the import skips entries without "record"
        item["error"] = f"{type(e).__name__}: {e}"
        return item
    path = Path("records", model, f"{record['id']}.json")
    (bundle / path).parent.mkdir(parents=True, exist_ok=True)
    (bundle / path).write_text(json.dumps(converted, ensure_ascii=False, indent=2))
    item["record"] = str(path)
    return item


def main(psql, bundle):
    bundle.mkdir(parents=True, exist_ok=False)
    manifest = []
    for model in MODELS:
        for record_query in (PUBLISHED, UNPUBLISHED_DRAFTS):
            manifest.extend(entry(model, row, bundle) for row in rows(psql, model, record_query))
    (bundle / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    accounts = {table: query(psql, sql) for table, sql in ACCOUNT_TABLES.items()}
    (bundle / "accounts.json").write_text(json.dumps(accounts, ensure_ascii=False, indent=2))
    requests = query(psql, REQUESTS)
    (bundle / "requests.json").write_text(json.dumps(requests, ensure_ascii=False, indent=2))

    failed = [item for item in manifest if "error" in item]
    for item in failed:
        print(f"FAILED {item['model']} {item['source_id']}: {item['error']}")
    for item in manifest:
        for warning in item.get("warnings", []):
            print(f"WARNING {item['model']} {item['source_id']}: {warning}")
    for model in MODELS:
        states = [item["source_state"] for item in manifest if item["model"] == model]
        print(f"{model}: {len(states)} records ({', '.join(f'{states.count(s)} {s}' for s in sorted(set(states)))})")
    print(", ".join(f"{len(rows)} {table}" for table, rows in accounts.items()))
    print(f"{len(requests)} requests, {sum(len(r['events']) for r in requests)} request events")
    print(f"{len(manifest) - len(failed)} of {len(manifest)} records converted into {bundle}")
    return 1 if failed else 0


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], Path(sys.argv[2])))
