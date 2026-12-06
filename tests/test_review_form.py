"""Who gets the read-only review form (common.ui.ReviewFormMixin._reviews_in_form); run with pytest, no services needed."""

from types import SimpleNamespace

import pytest
from flask import Flask, g
from flask_principal import Identity, RoleNeed

import common.ui
from common.ui import ReviewFormMixin


class Resource(ReviewFormMixin):
    config = SimpleNamespace(model_name="mst")


def record(owner_id):
    return SimpleNamespace(parent=SimpleNamespace(access=SimpleNamespace(owned_by=SimpleNamespace(owner_id=owner_id))))


@pytest.mark.parametrize(
    ("user_id", "role", "expected"),
    [
        (3, None, True),  # the owner, while the draft is locked under review
        (7, "reviewer_mst", True),  # the method's reviewer
        (7, "reviewer_bli", False),  # another method's reviewer
        (6, "administrator", False),  # may preview, gets 403 instead of a blank form
    ],
)
def test_review_form_only_for_the_owner_and_the_methods_reviewer(monkeypatch, user_id, role, expected):
    monkeypatch.setattr(common.ui, "current_runtime", SimpleNamespace(models={"mst": SimpleNamespace(code="mst")}))
    with Flask(__name__).test_request_context():
        g.identity = Identity(user_id)
        if role:
            g.identity.provides.add(RoleNeed(role))
        assert Resource()._reviews_in_form(record(3)) is expected
