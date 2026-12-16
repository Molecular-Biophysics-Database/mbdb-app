"""Work communities: depositions prepared together by the members of a community.

A user asks for a community and becomes its PI once an MBDB administrator accepts the request, which
creates it (common/requests/community_founding.py); the PI is the community owner, everyone else a member. Every member reads and edits the
community's drafts. The draft's creator or the PI submits it to the method reviewers and publishes it
once approved, as in the individual workflow; the creator or the PI deletes it. A member who leaves the
community loses their drafts and can not delete their records, the PI keeps full rights over them;
their published records stay theirs (RDM's owner) and public.

`join_community` puts a draft in its community: in parent.communities, by which the community roles
find it, and through RDM's community-submission request, which sets the community workflow (the
deposit form also creates it when a community is selected). The request is never submitted,
`CommunityDraftComponent` forbids it: accepting it would publish the draft without the method review.
RDM does not publish a draft with a review, so `include_in_community` deletes it on publishing.
"""

from flask import redirect, url_for
from sqlalchemy import event
from invenio_access.permissions import system_identity
from invenio_base.signals import app_loaded
from invenio_communities.members.records.models import MemberModel
from invenio_communities.errors import CommunityError, OpenRequestsForCommunityDeletionError
from invenio_drafts_resources.services.records.uow import ParentRecordCommitOp
from invenio_records_resources.services.uow import RecordIndexOp, unit_of_work
from invenio_i18n import lazy_gettext as _
from invenio_rdm_records.proxies import current_rdm_records_service
from invenio_rdm_records.requests import CommunitySubmission
from invenio_rdm_records.services.generators import RecordOwners
from invenio_records_resources.services.records.components import ServiceComponent
from invenio_requests.proxies import current_requests_service
from marshmallow import ValidationError
from oarepo_communities.services.permissions.generators import (
    PrimaryCommunityRole,
    RecordOwnerInPrimaryRecordCommunity,
    TargetCommunityRole,
)
from oarepo_config import CommunityWorkflow
from oarepo_runtime import current_runtime
from oarepo_requests.services.permissions.generators import IfRequestedBy
from oarepo_workflows import AutoApprove, IfInState, WorkflowRequest

from common.vocabularies import organization_reference

from .generators import DynamicReviewer, IfPIReview
from .individual import add_to_community_request, extend_permissions, individual_workflow, workflow_requests

MEMBER_ROLES = ["owner", "member"]
# the draft's creator only while a member, and the PI (community owner)
OWNERS = [RecordOwnerInPrimaryRecordCommunity(), PrimaryCommunityRole("owner")]


class CommunityDraftComponent(ServiceComponent):
    """Blocks RDM's "submit to community", community drafts go to the method reviewers."""

    def submit_record(self, identity, **kwargs):
        raise ValidationError(_("Community depositions go to the method reviewers, use the publish request."))


@unit_of_work()
def join_community(service, identity, draft_id, community_id, uow=None):
    """The draft joins the community, leaving the one it was in: its (never submitted) community-submission
    sets the community workflow, parent.communities lets the members find it (the community roles search by it)."""
    # replaces the community-submission to the previous community, if any
    service.review.update(
        identity, draft_id, {"receiver": {"community": community_id}, "type": CommunitySubmission.type_id}, uow=uow
    )
    draft = service.draft_cls.pid.resolve(draft_id, registered_only=False)
    for previous in [c for c in draft.parent.communities.ids if c != str(community_id)]:
        draft.parent.communities.remove(previous)
    draft.parent.communities.add(community_id, default=True)
    uow.register(ParentRecordCommitOp(draft.parent))
    uow.register(RecordIndexOp(draft, indexer=service.indexer))


@unit_of_work()
def leave_community(record, uow=None):
    """The record leaves its community and goes back to the individual workflow of its author (RDM's
    owner), who manages it alone again; the reverse of join_community."""
    service = current_runtime.get_record_service_for_record(record)
    if record.is_draft and not record.is_published and record.parent.review is not None:
        # RDM's review.delete commits at once: read the draft again
        service.review.delete(system_identity, record["id"], uow=uow)
        record = service.draft_cls.pid.resolve(record["id"], registered_only=False)
    for community in list(record.parent.communities.ids):
        record.parent.communities.remove(community)
    record.parent.workflow = individual_workflow.code
    uow.register(ParentRecordCommitOp(record.parent, indexer_context={"service": service}))
    uow.register(RecordIndexOp(record, indexer=service.indexer, index_refresh=True))


def community_records(community_id):
    """How many drafts and records are in the community (search_drafts also has the published records
    without a draft)."""
    params = {"q": f'parent.communities.ids:"{community_id}"', "size": 1}
    return current_rdm_records_service.search_drafts(system_identity, params=params).total


class CommunityDeletionError(OpenRequestsForCommunityDeletionError):
    """Shown in the community settings' "Danger zone" as invenio's open requests error (its error handler)."""

    def __init__(self, records):
        CommunityError.__init__(
            self,
            _(
                "The community still holds records or drafts (%(num)s). Move them to another community or remove them from it before deleting the community.",
                num=records,
            ),
        )


class CommunityRecordsComponent(ServiceComponent):
    """A community with records is not deleted: they would stay in it, out of reach of its members
    (invenio.cfg, COMMUNITIES_SERVICE_COMPONENTS)."""

    def delete(self, identity, data=None, record=None, **kwargs):
        if records := community_records(record.id):
            raise CommunityDeletionError(records)


class CommunityWorkflowComponent(ServiceComponent):
    """Every community uses the community workflow: the settings only explain it (mbdb/communities/WorkflowInfo)
    and the API refuses another in oarepo-communities' custom fields `workflow` and `allowed_workflows`;
    "individual" would cut the members off the community's drafts (invenio.cfg, COMMUNITIES_SERVICE_COMPONENTS)."""

    def _check(self, data):
        fields = (data or {}).get("custom_fields") or {}
        workflows = [fields.get("workflow"), *(fields.get("allowed_workflows") or [])]
        if any(w not in (None, community_workflow.code) for w in workflows):
            raise ValidationError(
                _("A community always uses the work community workflow."), field_name="custom_fields.workflow"
            )

    def create(self, identity, data=None, record=None, **kwargs):
        self._check(data)

    def update(self, identity, data=None, record=None, **kwargs):
        self._check(data)


class CommunityOrganizationsComponent(ServiceComponent):
    """The community's organizations are affiliations vocabulary items: one from ROR is created when
    missing, a name not in ROR becomes a custom item (common.vocabularies.organization_reference).
    They are locked: only administrators change them (can_update_organizations), others' updates keep them.
    First of COMMUNITIES_SERVICE_COMPONENTS (invenio.cfg), before invenio's MetadataComponent stores them."""

    def _references(self, data):
        metadata = (data or {}).get("metadata") or {}
        if metadata.get("organizations"):
            metadata["organizations"] = [organization_reference(o) for o in metadata["organizations"]]

    def create(self, identity, data=None, record=None, **kwargs):
        self._references(data)

    def update(self, identity, data=None, record=None, **kwargs):
        if not self.service.check_permission(identity, "update_organizations", record=record):
            metadata = (data or {}).setdefault("metadata", {})
            metadata.pop("organizations", None)
            if record.metadata.get("organizations"):
                # as stored, without the dereferenced vocabulary fields
                metadata["organizations"] = [
                    {"id": o["id"]} if o.get("id") else {"name": o["name"]} for o in record.metadata["organizations"]
                ]
            return
        self._references(data)


def include_in_community(draft, uow):
    """Before publishing: deletes the draft's unsubmitted community-submission, the community stays."""
    review = draft.parent.review
    if review is None or review.type.type_id != CommunitySubmission.type_id:
        return
    community = review.receiver.resolve()
    # RDM does not publish a draft with a review; as RDM's review.delete, on this draft instance
    current_requests_service.delete(system_identity, review.id, uow=uow)
    draft.parent.review = None
    # drafts made before the community was put in parent.communities on joining
    if str(community.id) not in draft.parent.communities.ids:
        draft.parent.communities.add(community, default=True)
    uow.register(ParentRecordCommitOp(draft.parent))


# a member's publish request goes to the PI first when the community wants it (IfPIReview); the PI's
# accept forwards it to the method reviewers (common/requests/review.py). The PI's own go to the reviewers.
REVIEW_RECIPIENTS = [
    IfRequestedBy(
        requesters=[PrimaryCommunityRole("owner")],
        then_=[DynamicReviewer()],
        else_=[IfPIReview(then_=[PrimaryCommunityRole("owner")], else_=[DynamicReviewer()])],
    )
]


class CommunityWorkflowRequests(workflow_requests(OWNERS, REVIEW_RECIPIENTS)):
    # moves the record to another community, whose PI accepts (common/requests/add_to_community.py)
    add_to_community = add_to_community_request(
        [IfInState(["draft", "published"], OWNERS)], recipients=[TargetCommunityRole("owner")]
    )
    # the PI gives the record back to its author (individual workflow), at once
    remove_from_community = WorkflowRequest(
        requesters=[IfInState(["draft", "published"], [PrimaryCommunityRole("owner")])],
        recipients=[AutoApprove()],
    )


def community_permissions(policy):
    class CommunityPermissions(extend_permissions(policy, draft_deleters=OWNERS)):
        # RDM's record owners would keep their drafts after leaving; as members they manage them anyway
        can_rdm_manage = tuple(g for g in policy.can_rdm_manage if not isinstance(g, RecordOwners))

    return CommunityPermissions


community_workflow = CommunityWorkflow(
    code="community",
    label=_("Work community"),
    draft_creation_community_roles=MEMBER_ROLES,
    read_draft_community_roles=MEMBER_ROLES,
    # can_rdm_manage, from which the edit permissions follow (extend_permissions)
    record_manage_community_roles=MEMBER_ROLES,
    extra_permissions=community_permissions,
    extra_requests=CommunityWorkflowRequests,
)


@app_loaded.connect
def mbdb_danger_zone(sender, app=None, **kwargs):
    """oarepo-communities hides the "Danger zone" of the community settings; MBDB's shows invenio's rename and
    delete (administrators delete) and the PI's request to delete the community (mbdb/communities/DangerZone,
    common/requests/community_deletion.py). Runs after finalize_app, where oarepo adds its override, and
    before the asset build reads the overrides (it creates the app too)."""
    from oarepo_ui.overrides import UIComponent, UIComponentOverride

    overridable_id = "InvenioCommunities.CommunityProfileForm.GridRow.DangerZone"
    overrides = app.config.setdefault("OAREPO_UI_OVERRIDES", set())
    for override in [o for o in overrides if o.overridable_id == overridable_id]:
        overrides.discard(override)
    overrides.add(
        UIComponentOverride(
            "invenio_communities.communities_settings",
            overridable_id,
            UIComponent("DangerZone", "@js/mbdb/communities/DangerZone"),
        )
    )


@app_loaded.connect
def no_submission_policy_page(sender, app=None, **kwargs):
    """Invenio's "Submission policy" settings (curators, direct publishing) do not apply: community drafts go
    to the method reviewers (the review policy is in the profile settings). Its menu item is left out
    (templates/.../details/settings/base.html), its URL leads to the profile settings."""
    endpoint = "invenio_communities.communities_settings_submission_policy"
    if endpoint in app.view_functions:
        app.view_functions[endpoint] = lambda pid_value, **kwargs: redirect(
            url_for("invenio_communities.communities_settings", pid_value=pid_value)
        )


@event.listens_for(MemberModel, "before_insert")
def public_membership(mapper, connection, member):
    """A user's membership is public from the start (invenio hides it until the user shows it): added, invited,
    asking to join, or the PI of a new community. The user hides it in the community's Members tab."""
    if member.user_id is not None:
        member.visible = True
