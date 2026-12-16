"""Who may do what with work communities; run with pytest, no services needed (the app is created from
invenio.cfg, the database is not touched: the administrator role, the action grants and the memberships
are stubbed).

The flows themselves (joining, moving, removing, founding) need the database and search; these tests cover
the rules they rely on, which an oarepo or Invenio upgrade could change unnoticed.
"""

import uuid
from types import SimpleNamespace

import pytest
from flask import g
from flask_principal import Identity, RoleNeed, UserNeed
from invenio_access.permissions import Permission, _P, any_user, authenticated_user, system_identity
from invenio_communities.errors import OpenRequestsForCommunityDeletionError
from invenio_communities.generators import CommunityRoleNeed
from marshmallow import ValidationError

import common.requests.add_to_community as add_to_community
import common.requests.community_founding as founding
import common.workflows.community as community
from common.workflows.generators import AnyCommunityOwner, OpenRequestReceiver

ADMIN_ROLE_ID = "test-administrator"
COMMUNITY_ID = "6f1c2a8e-0000-4000-8000-000000000001"


@pytest.fixture(scope="module")
def app():
    from invenio_app.factory import create_app

    app = create_app()
    with app.app_context():
        yield app


@pytest.fixture(scope="module")
def open_community(app):
    """An open public community, in memory."""
    from invenio_communities.communities.records.api import Community
    from invenio_communities.communities.records.models import CommunityMetadata

    data = {"access": {"visibility": "public", "member_policy": "open"}}
    return Community(data, model=CommunityMetadata(id=uuid.UUID(COMMUNITY_ID), data=data))


@pytest.fixture(autouse=True)
def no_database(app, monkeypatch):
    datastore = app.extensions["security"].datastore
    role = SimpleNamespace(id=ADMIN_ROLE_ID, name="administrator")
    monkeypatch.setattr(datastore, "find_role", lambda name: role if name == "administrator" else None)
    # nobody is granted an action (e.g. superuser-access) in the database
    monkeypatch.setattr(Permission, "_expand_action", lambda self, need: _P(needs=set(), excludes=set()))


def user(user_id, *needs):
    identity = Identity(user_id)
    identity.provides |= {UserNeed(user_id), authenticated_user, any_user, *needs}
    return identity


PI = user(14, CommunityRoleNeed(COMMUNITY_ID, "owner"))
MEMBER = user(3, CommunityRoleNeed(COMMUNITY_ID, "member"))
OUTSIDER = user(4)
ADMIN = user(1, RoleNeed(ADMIN_ROLE_ID))


@pytest.fixture
def can(app, open_community):
    def check(action, identity, **context):
        policy = app.config["COMMUNITIES_PERMISSION_POLICY"]
        return policy(action, record=open_community, **context).allows(identity)

    return check


def test_config_uses_mbdb_policy_components_and_public_profiles(app):
    assert app.config["COMMUNITIES_PERMISSION_POLICY"].__name__ == "MbdbCommunitiesPermissionPolicy"
    assert community.CommunityRecordsComponent in app.config["COMMUNITIES_SERVICE_COMPONENTS"]
    assert community.CommunityWorkflowComponent in app.config["COMMUNITIES_SERVICE_COMPONENTS"]
    assert app.config["ACCOUNTS_DEFAULT_USER_VISIBILITY"] == "public"
    assert app.config["ACCOUNTS_DEFAULT_EMAIL_VISIBILITY"] == "restricted"
    roles = [r["name"] for r in app.config["COMMUNITIES_ROLES"]]
    assert roles == ["owner", "member"]


def test_nobody_but_the_system_creates_communities(app, can):
    for identity in (PI, MEMBER, OUTSIDER, ADMIN):
        assert not can("create", identity)
    assert can("create", system_identity)


def test_only_administrators_delete_and_make_pis(app, can):
    for action in ("delete", "invite_owners"):
        assert can(action, ADMIN)
        assert not can(action, PI)
        assert not can(action, MEMBER)


def test_only_administrators_change_the_organizations(app, can):
    assert can("update_organizations", ADMIN)
    assert can("update_organizations", system_identity)
    assert not can("update_organizations", PI)


def test_pi_update_keeps_the_organizations():
    stored = SimpleNamespace(metadata={"organizations": [{"id": "00wzqmx94", "name": "IBT"}]})
    service = SimpleNamespace(check_permission=lambda identity, action, record: False)
    data = {"metadata": {"title": "Lab", "organizations": [{"name": "Other"}]}}
    community.CommunityOrganizationsComponent(service).update(PI, data=data, record=stored)
    assert data["metadata"] == {"title": "Lab", "organizations": [{"id": "00wzqmx94"}]}


def test_pi_and_administrators_manage_members_members_only_see_them(app, can):
    a_member = SimpleNamespace(role="member")
    for action, context in (("members_invite", {"role": "member"}), ("members_delete", {"member": a_member})):
        assert can(action, PI, **context), action
        assert can(action, ADMIN, **context), action
        assert not can(action, MEMBER, **context), action
    # only administrators make someone PI
    assert not can("members_invite", PI, role="owner")
    assert can("members_invite", ADMIN, role="owner")
    for action in ("members_search", "members_search_public"):
        assert can(action, MEMBER), action
        assert can(action, ADMIN), action
        assert not can(action, OUTSIDER), action


def test_everyone_updates_their_own_membership_only(app, can):
    # e.g. makes it public: the PI's own (owner) row too, which the PI does not manage
    assert can("members_update", PI, member=SimpleNamespace(role="owner", user_id=14))
    assert can("members_update", MEMBER, member=SimpleNamespace(role="member", user_id=3))
    assert not can("members_update", MEMBER, member=SimpleNamespace(role="member", user_id=5))
    assert can("members_update", PI, member=SimpleNamespace(role="member", user_id=3))


def test_settings_for_the_pi_and_administrators(app, can):
    assert can("update", PI)
    assert can("update", ADMIN)
    assert not can("update", MEMBER)


def test_administrators_never_ask_to_join(app, can):
    assert app.config["COMMUNITIES_ALLOW_MEMBERSHIP_REQUESTS"]
    assert can("request_membership", OUTSIDER)
    assert not can("request_membership", ADMIN)


def test_any_community_owner_is_the_logged_in_users_own_pi_roles(app):
    with app.test_request_context():
        g.identity = PI
        assert AnyCommunityOwner().needs() == [CommunityRoleNeed(COMMUNITY_ID, "owner")]
        g.identity = MEMBER
        assert AnyCommunityOwner().needs() == []


def test_the_pi_asked_to_add_a_draft_reads_it_while_the_request_is_open(app, monkeypatch):
    from invenio_requests.records.api import Request

    def request(type_id, status):
        return Request({"type": type_id, "status": status, "receiver": {"community_role": f"{COMMUNITY_ID}:owner"}})

    monkeypatch.setattr(
        "common.requests.draft_requests.topic_requests",
        lambda pid: [request("add_to_community", "submitted"), request("publish_draft", "submitted")],
    )
    assert OpenRequestReceiver("add_to_community").needs(record={"id": "abc"}) == [CommunityRoleNeed(COMMUNITY_ID, "owner")]
    monkeypatch.setattr(
        "common.requests.draft_requests.topic_requests", lambda pid: [request("add_to_community", "accepted")]
    )
    assert OpenRequestReceiver("add_to_community").needs(record={"id": "abc"}) == []


def test_both_workflows_know_the_community_requests(app):
    # accepting ends in the other workflow, which has to know the request (RequestTypeNotInWorkflowError)
    from oarepo_workflows.proxies import current_oarepo_workflows

    for code in ("individual", "community"):
        requests = current_oarepo_workflows.workflow_by_code[code].requests()
        for type_id in ("add_to_community", "remove_from_community"):
            assert requests[type_id] is not None


def test_community_with_records_is_not_deleted(monkeypatch, open_community):
    monkeypatch.setattr(community, "community_records", lambda community_id: 2)
    with pytest.raises(OpenRequestsForCommunityDeletionError, match=r"still holds records or drafts \(2\)"):
        community.CommunityRecordsComponent(service=None).delete(system_identity, record=open_community)
    monkeypatch.setattr(community, "community_records", lambda community_id: 0)
    community.CommunityRecordsComponent(service=None).delete(system_identity, record=open_community)


@pytest.mark.parametrize(
    "custom_fields",
    [{}, {"workflow": "community"}, {"workflow": None, "allowed_workflows": []}, {"allowed_workflows": ["community"]}],
)
def test_a_community_keeps_the_community_workflow(custom_fields):
    for action in ("create", "update"):
        getattr(community.CommunityWorkflowComponent(service=None), action)(PI, data={"custom_fields": custom_fields})


@pytest.mark.parametrize(
    "custom_fields", [{"workflow": "default"}, {"allowed_workflows": ["community", "default"]}]
)
def test_no_other_workflow_through_the_api(custom_fields):
    for action in ("create", "update"):
        with pytest.raises(ValidationError, match="work community workflow"):
            getattr(community.CommunityWorkflowComponent(service=None), action)(PI, data={"custom_fields": custom_fields})


def test_submission_policy_page_leads_to_the_profile_settings(app):
    view = app.view_functions["invenio_communities.communities_settings_submission_policy"]
    with app.test_request_context():
        response = view(pid_value="lab59")
    assert response.status_code == 302
    assert response.location.endswith("/communities/lab59/settings")


def topic(owner_id=3, communities=()):
    return SimpleNamespace(
        parent=SimpleNamespace(
            communities=SimpleNamespace(ids=list(communities)),
            access=SimpleNamespace(owned_by=SimpleNamespace(owner_id=owner_id)),
        )
    )


@pytest.fixture
def add_request(monkeypatch):
    """can_create with the memberships of PI (owner of c1, c2) and MEMBER (member of c1)."""
    memberships = {("c1", 14): "owner", ("c2", 14): "owner", ("c1", 3): "member"}
    monkeypatch.setattr(
        add_to_community,
        "is_member",
        lambda c, u, role=None: (str(c), int(u)) in memberships and role in (None, memberships[(str(c), int(u))]),
    )
    monkeypatch.setattr(add_to_community.SecondaryCommunitySubmissionRequestType, "can_create", lambda *a, **k: None)

    def create(identity, community_id, record):
        return add_to_community.AddToCommunityRequestType().can_create(
            identity, {"payload": {"community": community_id}}, None, record, None
        )

    return create


def test_author_adds_own_record_to_their_community(add_request):
    add_request(MEMBER, "c1", topic(owner_id=3))
    with pytest.raises(ValidationError, match="has to be a member"):
        add_request(MEMBER, "c2", topic(owner_id=3))


def test_only_the_pi_asks_for_someone_elses_record(add_request):
    add_request(PI, "c1", topic(owner_id=3))
    with pytest.raises(ValidationError, match="Only the PI"):
        add_request(user(11), "c1", topic(owner_id=3))


def test_a_record_moves_but_not_to_its_own_community(add_request):
    add_request(PI, "c2", topic(owner_id=3, communities=["c1"]))
    with pytest.raises(ValidationError, match="in this community already"):
        add_request(PI, "c1", topic(owner_id=3, communities=["c1"]))


def test_only_a_record_in_a_community_is_removed(monkeypatch):
    monkeypatch.setattr(add_to_community.NonDuplicableOARepoRecordRequestType, "can_create", lambda *a, **k: None)
    remove = add_to_community.RemoveFromCommunityRequestType()
    remove.can_create(PI, {}, None, topic(communities=["c1"]), None)
    with pytest.raises(ValidationError, match="not in a community"):
        remove.can_create(PI, {}, None, topic(), None)


@pytest.mark.parametrize("slug", ["lab-x", "lab_2", "a1"])
def test_community_slug_accepted(slug):
    assert founding.SLUG.match(slug)


@pytest.mark.parametrize("slug", ["Lab", "-lab", "a", "lab x", "lab/x", ""])
def test_community_slug_refused(slug):
    assert not founding.SLUG.match(slug)


def test_taken_slug_gets_a_number(monkeypatch):
    taken = {"lab", "lab-2"}
    monkeypatch.setattr(founding, "slug_taken", lambda slug: slug in taken)
    assert founding.free_slug("lab") == "lab-3"
    assert founding.free_slug("new") == "new"


def test_organizations_and_review_policy_config(app):
    components = app.config["COMMUNITIES_SERVICE_COMPONENTS"]
    # before invenio's MetadataComponent stores the organizations
    assert components[0] is community.CommunityOrganizationsComponent
    # oarepo adds its own (the community's workflows) to the list
    assert "pi_review" in [cf.name for cf in app.config["COMMUNITIES_CUSTOM_FIELDS"]]


@pytest.fixture
def vocabulary(monkeypatch):
    """ROR knows 00wzqmx94, the vocabulary a custom item c0ffee00-...; a new name gets a new item."""
    import common.ror
    import common.vocabularies as vocabularies

    known = {"00wzqmx94", "c0ffee00-0000-4000-8000-000000000000"}

    def ensure(value):
        if value["id"] not in known:
            raise ValidationError({"affiliations": ["not in ROR"]})
        return value

    created = []
    monkeypatch.setattr(vocabularies, "ensure_affiliation_id", ensure)
    monkeypatch.setattr(common.ror, "create_custom", lambda vocabulary, name: created.append(name) or {"id": "new-" + name})
    return vocabularies.organization_reference, created


def test_organization_from_ror_or_vocabulary(vocabulary):
    reference, created = vocabulary
    assert reference({"id": "00wzqmx94", "name": "IBT"}) == {"id": "00wzqmx94"}
    # invenio's settings form sends a pick it did not suggest itself as { name: <id> }
    assert reference({"name": "00wzqmx94"}) == {"id": "00wzqmx94"}
    assert reference({"name": "c0ffee00-0000-4000-8000-000000000000"}) == {"id": "c0ffee00-0000-4000-8000-000000000000"}
    assert created == []


def test_organization_name_becomes_a_custom_item(vocabulary):
    reference, created = vocabulary
    assert reference({"name": "  Lab   of Tests "}) == {"id": "new-Lab of Tests"}
    assert created == ["Lab of Tests"]
    with pytest.raises(ValidationError):
        reference({"name": "0aaaaaa00"})  # looks like a ROR id, ROR does not know it
    with pytest.raises(ValidationError):
        reference({})


def test_member_drafts_go_to_the_pi_when_the_community_wants_it(monkeypatch):
    from common.workflows.generators import IfPIReview

    class To:
        def __init__(self, who):
            self.who = who

    from oarepo_workflows.requests import RecipientGeneratorMixin

    class Receiver(RecipientGeneratorMixin, To):
        def needs(self, **kwargs):
            return []

        def reference_receivers(self, **kwargs):
            return [{"to": self.who}]

    generator = IfPIReview(then_=[Receiver("pi")], else_=[Receiver("reviewers")])
    for wants, receiver in ((True, "pi"), (False, "reviewers")):
        monkeypatch.setattr(IfPIReview, "_condition", lambda self, wants=wants, **kwargs: wants)
        assert generator.reference_receivers(record=object(), request_type=None) == [{"to": receiver}]


def test_the_pi_asks_the_administrators_to_delete_the_community(app):
    from invenio_requests.proxies import current_request_type_registry

    from common.requests import community_deletion

    request_type = current_request_type_registry.lookup("community_deletion")
    assert request_type.allowed_topic_ref_types == ["community"]
    assert request_type.allowed_receiver_ref_types == ["group"]
    assert "reason" in request_type.payload_schema
    # the PI's Danger zone replaces oarepo's hidden one (common/workflows/community.py, mbdb_danger_zone)
    zone = [
        o for o in app.config["OAREPO_UI_OVERRIDES"]
        if o.overridable_id == "InvenioCommunities.CommunityProfileForm.GridRow.DangerZone"
    ]
    assert [o.component.import_path for o in zone] == ["@js/mbdb/communities/DangerZone"]
    assert community_deletion.CommunityDeletionAcceptAction in request_type.available_actions.values()


def test_only_a_logged_in_user_reaches_the_deletion_request():
    from invenio_app.factory import create_api

    client = create_api(RATELIMIT_ENABLED=False).test_client()  # the limiter would need Redis
    response = client.get("/mbdb/communities/lab59/deletion-request", base_url="https://127.0.0.1")
    assert response.status_code == 401


def test_only_new_community_deposition_starts_a_community_deposition(app, monkeypatch):
    """The header's "Start new deposition" is the user's own, also of a member of one community (oarepo's
    pass_draft_community would take that one); the community page's button asks for its community."""
    from invenio_communities.proxies import current_communities

    from common.ui import pass_requested_community

    read = []
    monkeypatch.setattr(current_communities.service, "read", lambda identity, slug: read.append(slug) or slug)
    view = pass_requested_community(lambda self, **kwargs: kwargs.get("community"))
    with app.test_request_context("/mst/_new"):
        g.identity = MEMBER
        assert view(None) is None
    with app.test_request_context("/mst/_new?community=lab59"):
        g.identity = MEMBER
        assert view(None) == "lab59"
    assert read == ["lab59"]


def test_a_users_membership_starts_public():
    user_member, group_member = SimpleNamespace(user_id=3, visible=False), SimpleNamespace(user_id=None, visible=False)
    community.public_membership(None, None, user_member)
    community.public_membership(None, None, group_member)
    assert user_member.visible and not group_member.visible
