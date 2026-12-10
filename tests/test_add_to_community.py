"""The record page's community forms (add, move, remove); run with pytest, no services needed.

Who may ask: tests/test_communities.py; the flows themselves need the database and search.
"""

from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask
from jinja2 import FileSystemLoader

TEMPLATES = Path(__file__).parent.parent / "templates/semantic-ui"
ADD_REQUEST = {"links": {"actions": {"create": "https://127.0.0.1:5000/api/records/abc/requests/add_to_community"}}}
COMMUNITIES = [{"id": "c1", "title": "Lab of A"}, {"id": "c2", "title": "Lab of B"}]


@pytest.fixture
def app():
    app = Flask(__name__)
    app.jinja_loader = FileSystemLoader(TEMPLATES)
    app.jinja_env.add_extension("jinja2.ext.i18n")
    app.jinja_env.install_null_translations()
    with app.test_request_context():
        yield app


REMOVE_REQUEST = {"type_id": "remove_from_community", "links": {"actions": {"create": "https://127.0.0.1:5000/api/records/abc/requests/remove_from_community"}}}


def render(app, add_request=ADD_REQUEST, communities=COMMUNITIES, in_community=False, request_types=()):
    record = SimpleNamespace(data={"expanded": {"request_types": list(request_types)}})
    html = app.jinja_env.get_template("mbdb_requests/add_to_community.html").render(
        add_request=add_request,
        record=record,
        extra_context=SimpleNamespace(add_to_communities=communities, in_community=in_community),
    )
    return " ".join(html.split())


def test_form_posts_the_chosen_community_as_payload(app):
    html = render(app)
    # publish-approved.js sends the form's named fields as the request payload
    assert f'data-create-url="{ADD_REQUEST["links"]["actions"]["create"]}"' in html
    assert 'name="community"' in html
    assert '<option value="c1">Lab of A</option>' in html
    assert '<option value="c2">Lab of B</option>' in html


def test_no_form_without_the_request_or_a_community(app):
    assert "Add to a community" not in render(app, add_request=None)
    assert "Add to a community" not in render(app, communities=[])


def test_a_record_in_a_community_is_moved(app):
    html = render(app, in_community=True)
    assert "Move to another community" in html
    assert "Ask to move" in html
    assert "Add to a community" not in html


def test_remove_form_only_with_the_request(app):
    assert "Remove from the community" not in render(app)
    html = render(app, add_request=None, request_types=[REMOVE_REQUEST])
    assert f'data-create-url="{REMOVE_REQUEST["links"]["actions"]["create"]}"' in html
    assert "Remove from the community" in html


@pytest.mark.parametrize(
    ("community", "expected"), [("Lab of A", "MST: T (abc) ← Lab of A"), (None, "MST: T (abc)")]
)
def test_remove_from_community_names_the_record_and_the_community(monkeypatch, community, expected):
    from oarepo_requests.actions.generic import OARepoSubmitAction

    from common.requests import add_to_community

    monkeypatch.setattr(add_to_community, "request_title", lambda topic: "MST: T (abc)")
    monkeypatch.setattr(OARepoSubmitAction, "apply", lambda *args, **kwargs: None)
    default = SimpleNamespace(metadata={"title": community}) if community else None
    action = add_to_community.RemoveFromCommunitySubmitAction.__new__(add_to_community.RemoveFromCommunitySubmitAction)
    action.request = {}
    action.topic = SimpleNamespace(parent=SimpleNamespace(communities=SimpleNamespace(default=default)))
    action.apply(None, None)
    assert action.request["title"] == expected
