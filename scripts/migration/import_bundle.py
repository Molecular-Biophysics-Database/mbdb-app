"""Import a migration bundle (made by export_rdm12.py) into this RDM 14 instance:

    [DOI_PREFIX=...] [RDM12_SECRET_KEY=...] invenio shell scripts/migration/import_bundle.py <bundle dir>

DOI_PREFIX: publish under <prefix>/<id> instead of the rdm-12 DOI, for a test instance (stage) whose
DataCite account has a test prefix. Production: leave it out, the records keep their real DOIs.
(Environment variables: invenio shell takes options after the script for its own.)
RDM12_SECRET_KEY: rdm-12's SECRET_KEY, to move the users' API tokens (see import_accounts.py).

1. Accounts (import_accounts.py): users (matched by email), logins, roles, permissions, API tokens.
2. Records:
   - keep their rdm-12 ids (record and parent), so old links and DOIs keep pointing at them;
   - published ones are published with their existing DOI, deleted ones become the same tombstone, a
     record waiting for deletion is "retracting". Nothing is sent to DataCite: no DOI is minted,
     updated or hidden, no concept DOI is created (rdm-12 had none);
   - drafts stay drafts in their state (submitted; rdm-12's accepted is "approved" here);
   - owned by their rdm-12 owner, created/updated dates as in rdm-12;
   - files stay where they are: each file points at rdm-12's object in S3 (the same URI), so this
     instance's S3 credentials must be able to read rdm-12's buckets. Nothing is copied.
3. Requests with their comments and log (import_requests.py), as they were: open ones stay open.
4. Search index of all of it.

Re-runnable: what is imported already is skipped or completed. Writes <bundle dir>/import-report.json
and prints one line per record. Exit code 1 if any record failed.
"""

import json
import os
import sys
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_db import db
from invenio_pidstore.models import PersistentIdentifier, PIDStatus
from invenio_pidstore.providers.recordid_v2 import RecordIdProviderV2
from invenio_rdm_records.services.components import pids as rdm_pids_component
from invenio_rdm_records.services.components.pids import ParentPIDsComponent
from invenio_rdm_records.services.pids.providers.datacite import DataCitePIDProvider
from invenio_requests.proxies import current_events_service, current_requests_service
from invenio_users_resources.proxies import current_groups_service, current_users_service
from oarepo_runtime import current_runtime

sys.path.insert(0, str(Path(__file__).parent))
from import_accounts import import_accounts  # noqa: E402
from import_requests import import_requests  # noqa: E402

from common.samples.upload_data import upload  # noqa: E402

PUBLISHED_STATES = ("published", "retracting", "deleted")
DRAFT_STATES = {"draft": "draft", "submitted": "submitted", "accepted": "approved"}

# the ids the next record and parent get: generate_id is patched to hand them out
_forced_ids = {}


def _generate_id(cls, options=None):
    return _forced_ids.pop("parent" if "Parent" in cls.__name__ else "record")


def _delete_doi_locally(self, pid, **kwargs):
    return super(DataCitePIDProvider, self).delete(pid, **kwargs)


@contextmanager
def import_mode():
    """Keep rdm-12 ids, publish and delete without any DataCite call."""
    no_task = mock.Mock()  # register_or_update_pid.apply_async after commit: the DataCite call
    with (
        mock.patch.object(RecordIdProviderV2, "generate_id", classmethod(_generate_id)),
        mock.patch.object(rdm_pids_component, "register_or_update_pid", no_task),
        # the concept DOI would be minted here; rdm-12 records have none
        mock.patch.object(ParentPIDsComponent, "publish", lambda self, *args, **kwargs: None),
        # deleting a record hides its DOI at DataCite; rdm-12 did that already
        mock.patch.object(DataCitePIDProvider, "delete", _delete_doi_locally),
    ):
        yield
    assert not _forced_ids, f"ids not used: {_forced_ids}"


def _utc(value):
    return datetime.fromisoformat(value).replace(tzinfo=timezone.utc)


def owner(email):
    user = current_datastore.get_user(email)
    if user is None:  # not among the accounts: only a login provider can sign them in
        user = current_datastore.create_user(email=email, active=True, confirmed_at=datetime.now(timezone.utc))
        current_datastore.commit()
        print(f"created user {email}")
    return user.email


def link_files(service, record_id, item):
    """Point the draft's files at rdm-12's objects in S3 (same URI, size, checksum): nothing is copied.

    The files are not writable, so Invenio never overwrites the rdm-12 objects.
    """
    draft = service.draft_cls.pid.resolve(record_id, registered_only=False)
    for file in item["files"]:
        if file["key"] not in draft.files:
            draft.files.create(
                file["key"],
                obj={"file": {key: file[key] for key in ("uri", "size", "checksum")}},
                data={"metadata": file["metadata"] or {}},
            )
    draft.commit()
    db.session.commit()


def finish(service, obj, item, state=None):
    """The rdm-12 state and dates, then the search index."""
    if state:
        obj["state"] = state
    obj.commit()
    obj.model.created, obj.model.updated = _utc(item["created"]), _utc(item["updated"])
    db.session.commit()
    (service.draft_indexer if obj.is_draft else service.indexer).index(obj)


def delete(service, record, item, users):
    """Deleted in rdm-12: the same tombstone (reason, note, who and when)."""
    tombstone = item["tombstone"]
    data = {key: tombstone[key] for key in ("removal_reason", "note", "citation_text", "is_visible")}
    service.delete_record(system_identity, item["source_id"], data)
    record = service.record_cls.pid.resolve(item["source_id"])
    removed_by = tombstone.get("removed_by") or {}
    if "user" in removed_by and removed_by["user"] != "system":
        removed_by = {"user": str(users[int(removed_by["user"])])}
    record.tombstone = {**record.tombstone.dump(), "removed_by": removed_by, "removal_date": tombstone["removal_date"]}
    return record


def import_record(bundle, item, users, doi_prefix=None):
    service = current_runtime.models[item["model"]].service
    pid_type = service.record_cls.pid.field._provider.pid_type
    state = item["source_state"]
    published = state in PUBLISHED_STATES
    pid = PersistentIdentifier.query.filter_by(pid_type=pid_type, pid_value=item["source_id"]).first()

    if not pid:
        data = json.loads((bundle / item["record"]).read_text())
        if published:
            if not item["source_doi"]:
                raise ValueError("published record without DOI")
            doi = f"{doi_prefix}/{item['source_id']}" if doi_prefix else item["source_doi"]
            data["pids"] = {"doi": {"identifier": doi, "provider": "datacite"}}
        _forced_ids.update(record=item["source_id"], parent=item["source_parent_id"])
        with tempfile.NamedTemporaryFile("w", suffix=".json") as record_file:  # upload() reads a file
            json.dump(data, record_file, ensure_ascii=False)
            record_file.flush()
            upload(record_file.name, owner_email=owner(item["owner_email"]))

    if not published:
        link_files(service, item["source_id"], item)
        finish(service, service.draft_cls.pid.resolve(item["source_id"], registered_only=False), item,
               DRAFT_STATES[state])  # fmt: skip
        return DRAFT_STATES[state]

    if not pid or pid.status != PIDStatus.REGISTERED:  # else published by an earlier run
        link_files(service, item["source_id"], item)
        published_record = service.publish(system_identity, item["source_id"])
        PersistentIdentifier.get("doi", published_record.data["pids"]["doi"]["identifier"]).register()
        db.session.commit()
    record = service.record_cls.pid.resolve(item["source_id"])
    if state == "deleted" and not record.deletion_status.is_deleted:
        record = delete(service, record, item, users)
    finish(service, record, item, "retracting" if state == "retracting" else None)
    return f"{state}, DOI {record['pids']['doi']['identifier']}"


def reindex():
    """Users, groups, requests and their events: rebuilt in the index and processed right away."""
    for service in (current_users_service, current_groups_service, current_requests_service, current_events_service):
        service.rebuild_index(system_identity)
        service.indexer.process_bulk_queue()


def main(bundle, doi_prefix=None):
    users, account_report = import_accounts(json.loads((bundle / "accounts.json").read_text()))
    for line in account_report:
        print(f"accounts: {line}")
    print(f"accounts: {len(users)} users", flush=True)

    manifest = json.loads((bundle / "manifest.json").read_text())
    report = []
    with import_mode():
        for item in manifest:
            result = {key: item[key] for key in ("source_id", "model", "source_state")}
            report.append(result)
            try:
                if "record" not in item:
                    raise ValueError(f"not converted: {item.get('error')}")
                result["result"] = import_record(bundle, item, users, doi_prefix)
            except Exception as e:  # report and go on with the other records
                db.session.rollback()
                _forced_ids.clear()
                result["error"] = f"{type(e).__name__}: {e}"
            print(json.dumps(result, ensure_ascii=False), flush=True)

    requests = json.loads((bundle / "requests.json").read_text())
    for line in import_requests(requests, users):
        print(f"requests: {line}")
    print(f"requests: {len(requests)} requests", flush=True)
    reindex()

    (bundle / "import-report.json").write_text(
        json.dumps({"accounts": account_report, "records": report}, ensure_ascii=False, indent=2)
    )
    failed = [r for r in report if "error" in r]
    print(f"{len(report) - len(failed)} of {len(report)} records imported, report: {bundle / 'import-report.json'}")
    return 1 if failed else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(Path(sys.argv[1]), doi_prefix=os.environ.get("DOI_PREFIX")))
