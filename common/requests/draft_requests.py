"""A deleted new draft takes its requests with it.

Nothing in RDM or oarepo removes the requests about a draft that is deleted before it was ever published
(e.g. an open add_to_community): they stayed in the request lists, and their page was "Page not found",
as the topic no longer resolves. A published record's discarded edit draft keeps them: the record is there.
`delete_orphaned_requests` removes those left from before (common/requests/README.md).
"""

from invenio_pidstore.errors import PIDDoesNotExistError
from invenio_records_resources.services.records.components import ServiceComponent
from invenio_records_resources.services.uow import RecordDeleteOp, UnitOfWork
from invenio_requests.proxies import current_requests_service
from invenio_requests.records.api import Request
from invenio_requests.records.models import RequestMetadata
from opensearchpy.exceptions import NotFoundError


class RequestDeleteOp(RecordDeleteOp):
    """A request missing in the index does not fail the draft's deletion, which is committed by then."""

    def on_commit(self, uow):
        try:
            super().on_commit(uow)
        except NotFoundError:
            pass


def topic_requests(pid_value=None):
    """All requests (any status) whose topic is the record `pid_value`; without it, of any record."""
    topic = RequestMetadata.json["topic"]["record"].as_string()
    query = RequestMetadata.query.filter(topic == pid_value if pid_value else topic.isnot(None))
    return [Request(m.data, model=m) for m in query]


class DraftRequestsComponent(ServiceComponent):
    """Registered in each model's record_service_components (models/*/model.py)."""

    def delete_draft(self, identity, draft=None, record=None, force=False):
        if record is not None or draft.is_published:
            return
        # RDM's ReviewComponent deletes the draft's community-submission itself, when not submitted yet
        # (raw values: no resolving); any other it leaves, so it is deleted here
        reviews = {
            str(r["id"]) for r in (draft.parent.get("review"), draft.get("review")) if r and r.get("status") == "created"
        }
        for request in topic_requests(draft["id"]):
            if str(request.id) not in reviews:
                # hard delete: the comments (request events) go too, ON DELETE CASCADE
                self.uow.register(RequestDeleteOp(request, indexer=current_requests_service.indexer, force=True))


def delete_orphaned_requests():
    """Deletes the requests whose record no longer exists; returns their ids."""
    deleted = []
    with UnitOfWork() as uow:
        for request in topic_requests():
            try:
                request.topic.resolve()
            except PIDDoesNotExistError:
                uow.register(RequestDeleteOp(request, indexer=current_requests_service.indexer, force=True))
                deleted.append(str(request.id))
        uow.commit()
    return deleted
