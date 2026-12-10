"""Requests of an rdm-12 bundle (requests.json) into this instance; used by import_bundle.py.

The rows are inserted as they were (id, number, status, dates, comments and log), so open requests stay
open and closed ones keep their history. Nothing is run: no request action, no notification. Changes:

- types: submit_draft -> publish_draft, publish_accepted_draft -> publish_approved_draft;
- topic {"<model>" or "<model>_draft": id} -> {"record": id} (records keep their rdm-12 ids);
- receiver group "reviewer" (rdm-12's role of all reviewers) -> reviewer_<model>;
- users -> their ids here;
- title: as the request type sets it here;
- requests of records that no longer exist (drafts deleted in rdm-12) are left out (reported): nothing
  can show them, and the search index cannot take them;
- "T" events (rdm-12's log of the topic switching from draft to record on publish) are left out;
- assign_doi requests are left out (reported): no such request here, the DOI comes with publishing.

A request already here (same id) is skipped.
"""

import base32_lib as base32
from invenio_db import db
from invenio_requests.records.models import RequestEventModel, RequestMetadata, RequestNumber
from oarepo_runtime import current_runtime
from sqlalchemy import text

from common.requests.titles import request_title

TYPES = {"submit_draft": "publish_draft", "publish_accepted_draft": "publish_approved_draft"}
SKIPPED_TYPES = {"assign_doi": "no such request type here, the DOI comes with publishing"}


def _utc(value):
    return f"{value}+00:00" if value else value


def _user(reference, users):
    """{"user": "<rdm-12 id>"} -> {"user": "<id here>"}; "system" and groups stay."""
    if reference and "user" in reference and reference["user"] != "system":
        return {"user": str(users[int(reference["user"])])}
    return reference


def _topic_record(model, record_id):
    service = current_runtime.models[model].service
    for cls in (service.record_cls, service.draft_cls):
        try:
            return cls.pid.resolve(record_id, registered_only=False)
        except Exception:  # not published / no such draft
            continue
    return None


def import_requests(requests, users):
    """Insert the requests and their events; return [report lines]."""
    report = []
    for row in requests:
        if db.session.get(RequestMetadata, row["id"]):
            continue
        data = dict(row["json"])
        if data["type"] in SKIPPED_TYPES:
            report.append(f"request {row['number']} ({data['type']}, {data['status']}) left out: {SKIPPED_TYPES[data['type']]}")
            continue
        data["type"] = TYPES.get(data["type"], data["type"])
        (topic_type, record_id), = data["topic"].items()
        model = topic_type.removesuffix("_draft")
        data["topic"] = {"record": record_id}
        if data.get("receiver") == {"group": "reviewer"}:
            data["receiver"] = {"group": f"reviewer_{model}"}
        data["receiver"] = _user(data.get("receiver"), users)
        data["created_by"] = _user(data.get("created_by"), users)
        record = _topic_record(model, record_id)
        if record is None:
            report.append(f"request {row['number']} ({data['type']}, {data['status']}) left out: "
                          f"record {record_id} deleted in rdm-12")  # fmt: skip
            continue
        data["title"] = request_title(record)
        db.session.execute(RequestMetadata.__table__.insert().values(
            id=row["id"], number=row["number"], json=data, version_id=row["version_id"],
            created=_utc(row["created"]), updated=_utc(row["updated"]), expires_at=_utc(row["expires_at"]),
        ))  # fmt: skip

        for event in row["events"]:
            if event["type"] == "T":
                continue
            event_data = dict(event["json"])
            event_data["created_by"] = _user(event_data.get("created_by"), users)
            db.session.execute(RequestEventModel.__table__.insert().values(
                id=event["id"], request_id=event["request_id"], type=event["type"], json=event_data,
                version_id=event["version_id"], created=_utc(event["created"]), updated=_utc(event["updated"]),
            ))  # fmt: skip

    # new requests here must not get the numbers of the imported ones
    highest = max((base32.decode(row["number"]) for row in requests), default=0)
    db.session.execute(
        text(
            "select setval(pg_get_serial_sequence(:table, 'value'), greatest(:value, "
            "(select last_value from request_number_seq_value_seq)))"
        ),
        {"table": RequestNumber.__tablename__, "value": highest},
    )
    db.session.commit()
    return report
