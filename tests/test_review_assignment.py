"""Which email a reviewer change on a review request sends (common/requests/review_assignment.py); run with
pytest, no services needed: the request, the builders and the unit of work are stubbed."""

from types import SimpleNamespace

import pytest

import common.requests.review_assignment as assignment


class Request(dict):
    def __init__(self, reviewers, type_id="publish_draft"):
        super().__init__(reviewers=reviewers)
        self.type = SimpleNamespace(type_id=type_id)


@pytest.fixture
def sent(monkeypatch):
    """(email, recipient) of each email registered."""
    emails = []
    monkeypatch.setattr(
        assignment.ReviewReleaseNotificationBuilder,
        "build",
        classmethod(lambda cls, request, executing_user: ("release", None)),
    )
    monkeypatch.setattr(
        assignment.ReviewTakeOverNotificationBuilder,
        "build",
        classmethod(lambda cls, request, executing_user, previous_reviewer: ("take-over", previous_reviewer["user"])),
    )
    monkeypatch.setattr(assignment, "NotificationOp", lambda notification: notification)
    return emails


def change(sent, old, new, by="1", type_id="publish_draft"):
    uow = SimpleNamespace(register=sent.append)
    component = assignment.ReviewAssignmentComponent(service=None)
    component.uow = uow  # as invenio's run_components sets it
    reviewers = lambda ids: [{"user": i} for i in ids]
    component.update(SimpleNamespace(id=int(by)), data={"reviewers": reviewers(new)}, record=Request(reviewers(old), type_id))
    return sent


def test_assigning_to_myself_sends_nothing(sent):
    assert change(sent, [], ["1"]) == []


def test_releasing_tells_the_other_reviewers(sent):
    assert change(sent, ["1"], []) == [("release", None)]


def test_taking_over_tells_the_previous_reviewer(sent):
    assert change(sent, ["2"], ["1"]) == [("take-over", "2")]


def test_other_requests_and_updates_send_nothing(sent):
    assert change(sent, ["2"], [], type_id="add_to_community") == []
    component = assignment.ReviewAssignmentComponent(service=None)
    component.update(SimpleNamespace(id=1), data={"title": "x"}, record=Request([]))
    assert sent == []
