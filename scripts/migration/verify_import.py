"""Check an imported bundle against this instance, after import_bundle.py:

    [DOI_PREFIX=...] invenio shell scripts/migration/verify_import.py <bundle dir>

Per record: exists with its rdm-12 id and parent id, state, owner, DOI, files (same S3 URIs), created
date. Per user: exists with the same password hash. Per request (the imported ones): status, comments.
Prints every mismatch and a summary; exit code 1 if any.
"""

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from invenio_accounts.models import User
from invenio_db import db
from invenio_requests.records.models import RequestEventModel, RequestMetadata
from oarepo_runtime import current_runtime
from sqlalchemy import func

STATES = {"accepted": "approved"}  # rdm-12 -> here; the others are the same


def check_record(item, users_by_email, doi_prefix):
    service = current_runtime.models[item["model"]].service
    published = item["source_state"] in ("published", "retracting", "deleted")
    cls = service.record_cls if published else service.draft_cls
    try:
        obj = cls.pid.resolve(item["source_id"], registered_only=False)
    except Exception:
        return ["missing"]
    problems = []
    expected_state = STATES.get(item["source_state"], item["source_state"])
    if item["source_state"] == "deleted":
        if not obj.deletion_status.is_deleted:
            problems.append("not deleted")
        elif obj.tombstone.removal_reason != item["tombstone"]["removal_reason"]:
            problems.append(f"tombstone reason {obj.tombstone.removal_reason}")
    elif obj.get("state") != expected_state:
        problems.append(f"state {obj.get('state')}, rdm-12 {item['source_state']}")
    if obj.parent["id"] != item["source_parent_id"]:
        problems.append(f"parent {obj.parent['id']}, rdm-12 {item['source_parent_id']}")
    owner = obj.parent.access.owned_by
    if not owner or str(owner.owner_id) != str(users_by_email.get(item["owner_email"].lower())):
        problems.append(f"owner {owner and owner.owner_id}, expected {item['owner_email']}")
    if published:
        doi = (obj.get("pids") or {}).get("doi", {}).get("identifier")
        expected_doi = f"{doi_prefix}/{item['source_id']}" if doi_prefix else item["source_doi"]
        if doi != expected_doi:
            problems.append(f"DOI {doi}, expected {expected_doi}")
    uris = {key: f.file.uri for key, f in obj.files.items()} if obj.files.enabled else {}
    for file in item["files"]:
        if uris.get(file["key"]) != file["uri"]:
            problems.append(f"file {file['key']}: {uris.get(file['key'])}, rdm-12 {file['uri']}")
    created = datetime.fromisoformat(item["created"]).replace(tzinfo=timezone.utc)
    if obj.model.created != created:
        problems.append(f"created {obj.model.created}, rdm-12 {created}")
    return problems


def main(bundle, doi_prefix):
    problems = []
    accounts = json.loads((bundle / "accounts.json").read_text())
    users_by_email = {email.lower(): id_ for email, id_ in db.session.query(func.lower(User.email), User.id)}
    for row in accounts["accounts_user"]:
        user = User.query.filter(func.lower(User.email) == row["email"].lower()).one_or_none()
        if user is None:
            problems.append(f"user {row['email']}: missing")
        elif user.password != row["password"]:
            problems.append(f"user {row['email']}: password hash differs (an account here already)")

    manifest = json.loads((bundle / "manifest.json").read_text())
    for item in manifest:
        problems.extend(f"{item['model']} {item['source_id']}: {p}"
                        for p in check_record(item, users_by_email, doi_prefix))  # fmt: skip

    requests = json.loads((bundle / "requests.json").read_text())
    imported = 0
    for row in requests:
        request = db.session.get(RequestMetadata, row["id"])
        if request is None:
            continue  # left out on purpose: see the import report
        imported += 1
        if request.json["status"] != row["json"]["status"]:
            problems.append(f"request {row['number']}: status {request.json['status']}, rdm-12 {row['json']['status']}")
        comments = RequestEventModel.query.filter_by(request_id=row["id"], type="C").count()
        expected = sum(1 for e in row["events"] if e["type"] == "C")
        if comments != expected:
            problems.append(f"request {row['number']}: {comments} comments, rdm-12 {expected}")

    for problem in problems:
        print(problem)
    print(
        f"{len(accounts['accounts_user'])} users, {len(manifest)} records, "
        f"{imported} of {len(requests)} requests checked: {len(problems)} problems"
    )
    return 1 if problems else 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(Path(sys.argv[1]), os.environ.get("DOI_PREFIX")))
