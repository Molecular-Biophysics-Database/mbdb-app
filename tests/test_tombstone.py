"""Deleting published records and their tombstone page (as in mbdb-app-rdm-12); run with pytest, no services needed.

The full flow (owner requests, administrator accepts, the record becomes a tombstone) needs the
database and search; these tests cover the parts that broke while building it.
"""

from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader

import common.ui
from common.requests.delete_published_record import DeleteSubmitAction, MbdbDeletePublishedRecordRequestType
from common.ui import TombstoneMixin
from common.workflows.individual import IndividualWorkflowRequests

TEMPLATES = Path(__file__).parent.parent / "templates/semantic-ui"

TOMBSTONE = {
    "removal_reason": {"id": "Duplicate of another record"},
    "removed_by": {"user": "6"},
    "removal_date": "2026-12-04T07:10:37.726713+00:00",
    "citation_text": "FUERTES, Gustavo. Interaction of EL222 with DNA [dataset]. MBDB, 2026.",
    "note": "internal note, never public",
    "is_visible": True,
}
PIDS = {"doi": {"identifier": "10.82657/q1een-85w58"}}


@pytest.fixture
def app():
    app = Flask(__name__)
    app.config.update(THEME_ERROR_TEMPLATE="error.html", THEME_SITENAME="Molecular Biophysics Database")
    # the theme's error page, reduced to the block the tombstone fills
    app.jinja_loader = ChoiceLoader(
        [FileSystemLoader(TEMPLATES), DictLoader({"error.html": "{% block message %}{% endblock %}"})]
    )
    app.jinja_env.add_extension("jinja2.ext.i18n")
    app.jinja_env.install_null_translations()
    with app.test_request_context():
        yield app


def render(app, name="invenio_app_rdm/records/tombstone.html", admin=False, **tombstone):
    record = {"id": "q1een-85w58", "tombstone": {**TOMBSTONE, **tombstone}, "pids": PIDS}
    permission = SimpleNamespace(can=lambda: admin)  # ui/mst finalize_app gives invenio-administration's
    html = app.jinja_env.get_template(name).render(record=record, config=app.config, administration_permission=permission)
    return " ".join(html.split())


def test_tombstone_shows_rdm12_texts_and_fields(app):
    html = render(app)
    assert "Record removed" in html
    assert "The record you are trying to access was removed from Molecular Biophysics Database." in html
    assert "<strong>Reason for removal:</strong> Duplicate of another record" in html
    assert "<strong>Removed by:</strong> Admin" in html  # masked, never the remover's name
    assert "<strong>Date of removal:</strong> 04.12.2026" in html
    assert "<strong>Citation:</strong> FUERTES, Gustavo. Interaction of EL222 with DNA [dataset]. MBDB, 2026." in html
    assert "<strong>Identifier:</strong> 10.82657/q1een-85w58" in html
    assert "internal note" not in html
    assert "Gone" not in html  # oarepo-ui's and RDM's heading


@pytest.mark.parametrize(
    "removed_by, shown", [({"user": "system"}, "System (automatic)"), ({"user": "6"}, "Admin"), (None, "Unknown")]
)
def test_tombstone_masks_the_remover(app, removed_by, shown):
    assert f"<strong>Removed by:</strong> {shown}" in render(app, removed_by=removed_by)


def test_tombstone_hides_citation_of_spam_as_rdm12(app):
    assert "Citation:" not in render(app, removal_reason={"id": "Spam"})


def test_tombstone_without_reason(app):
    assert "<strong>Reason for removal:</strong> Reason unknown" in render(app, removal_reason=None)


def test_replaces_rdm_tombstone_parts(app):
    """The template replaces RDM's, which /records/<id> renders: no Manage menu for everyone, no record
    JSON (with the internal note) in the page."""
    html = render(app)
    assert "Manage" not in html and "data-record" not in html


def test_manage_button_only_for_administration(app):
    """Administrators get to the administration page of the record, to restore it."""
    assert "Manage record" not in render(app)
    assert (
        '<a class="ui button" href="/administration/records?q=id:q1een-85w58&f=allversions:true&f=status:D">'
        in render(app, admin=True)
    )


class _UIResource:
    def tombstone(self, error, *args, **kwargs):
        return "oarepo-ui tombstone"


class _Resource(TombstoneMixin, _UIResource):
    pass


class _Tombstone:
    def __init__(self, **data):
        self.data = {**TOMBSTONE, **data}
        self.is_visible = self.data["is_visible"]

    def dump(self):
        return self.data


class _Record(dict):
    def __init__(self, tombstone):
        super().__init__(id="q1een-85w58", pids=PIDS)
        self.tombstone = tombstone


def test_mixin_renders_tombstone_with_410(app):
    body, status = _Resource().tombstone(SimpleNamespace(record=_Record(_Tombstone())))
    assert status == 410
    assert "Reason for removal:</strong> Duplicate of another record" in body


def test_mixin_hidden_tombstone_is_not_found(app, monkeypatch):
    monkeypatch.setattr(common.ui, "not_found_error", lambda error: "404")
    assert _Resource().tombstone(SimpleNamespace(record=_Record(_Tombstone(is_visible=False)))) == "404"


def test_mixin_without_record_falls_back_to_oarepo(app):
    # e.g. PIDDeletedError carries no record
    assert _Resource().tombstone(SimpleNamespace()) == "oarepo-ui tombstone"


def test_deletion_request_does_not_change_the_record_state():
    """A "deleted" workflow state is readable by nobody: the read permission is checked before RDM
    shows the tombstone, so the tombstone and even the request page were refused."""
    transitions = IndividualWorkflowRequests.delete_published_record.transitions
    assert (transitions.submitted, transitions.accepted, transitions.declined) == (None, None, None)


def test_deletion_request_asks_only_for_the_reason():
    request_type = MbdbDeletePublishedRecordRequestType()
    assert list(request_type.payload_schema) == ["removal_reason"]
    assert request_type.payload_schema["removal_reason"].required
    assert [f["field"] for f in request_type.form[0]["fields"]] == ["removal_reason"]
    # the submit action titles the request with the record (common.requests.titles)
    assert request_type.available_actions["submit"] is DeleteSubmitAction
