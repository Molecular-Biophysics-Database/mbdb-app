"""A deleted new draft takes its requests with it (common/requests/draft_requests.py); run with pytest, no
services needed: the requests and the unit of work are stubbed. A request about a record that no longer
exists had "Page not found" for its page."""

from types import SimpleNamespace

import pytest
from invenio_pidstore.errors import PIDDoesNotExistError

import common.requests.draft_requests as draft_requests


class Draft(dict):
    def __init__(self, review=None, published=False):
        super().__init__(id="abcde-12345")
        self.parent = {"review": review} if review else {}
        self.is_published = published


def request(request_id, resolves=True):
    def resolve():
        if not resolves:
            raise PIDDoesNotExistError("recid", "abcde-12345")

    return SimpleNamespace(id=request_id, topic=SimpleNamespace(resolve=resolve))


@pytest.fixture
def deleted(monkeypatch):
    """The ids of the requests the component or the cleanup deletes."""
    ids = []
    monkeypatch.setattr(draft_requests, "current_requests_service", SimpleNamespace(indexer=None))

    class UoW:
        register = staticmethod(lambda op: ids.append(op._record.id))
        commit = staticmethod(lambda: None)
        __enter__ = lambda self: self
        __exit__ = lambda self, *exc: None

    monkeypatch.setattr(draft_requests, "UnitOfWork", UoW)
    component = draft_requests.DraftRequestsComponent(service=None)
    component.uow = UoW()
    return SimpleNamespace(ids=ids, component=component)


def with_requests(monkeypatch, *requests):
    monkeypatch.setattr(draft_requests, "topic_requests", lambda pid_value=None: list(requests))


def test_deleting_a_new_draft_deletes_its_requests(monkeypatch, deleted):
    with_requests(monkeypatch, request("open-add"), request("accepted-review"))
    deleted.component.delete_draft(None, draft=Draft())
    assert deleted.ids == ["open-add", "accepted-review"]


def test_rdm_deletes_the_unsubmitted_community_submission_itself(monkeypatch, deleted):
    with_requests(monkeypatch, request("submission"), request("open-add"))
    deleted.component.delete_draft(None, draft=Draft(review={"id": "submission", "status": "created"}))
    assert deleted.ids == ["open-add"]


def test_a_submitted_community_submission_rdm_leaves_is_deleted(monkeypatch, deleted):
    with_requests(monkeypatch, request("submission"))
    deleted.component.delete_draft(None, draft=Draft(review={"id": "submission", "status": "declined"}))
    assert deleted.ids == ["submission"]


@pytest.mark.parametrize(
    "draft, record", [(Draft(), object()), (Draft(published=True), None)], ids=["edit-draft", "published"]
)
def test_a_published_records_requests_stay(monkeypatch, deleted, draft, record):
    with_requests(monkeypatch, request("delete-published"))
    deleted.component.delete_draft(None, draft=draft, record=record)
    assert deleted.ids == []


def test_cleanup_deletes_only_requests_of_missing_records(monkeypatch, deleted):
    with_requests(monkeypatch, request("orphan", resolves=False), request("fine"))
    assert draft_requests.delete_orphaned_requests() == ["orphan"]
    assert deleted.ids == ["orphan"]


def test_every_model_deletes_requests_with_its_drafts():
    from invenio_app.factory import create_app
    from oarepo_runtime import current_runtime

    with create_app().app_context():
        for name in ("mst", "bli", "mp", "itc", "spr"):
            components = current_runtime.models[name].service.config.components
            assert draft_requests.DraftRequestsComponent in components, name
