"""Work communities: depositions prepared together by the members of a community.

Any logged-in user creates a community (invenio.cfg) and invites people. Every member reads and edits
the community's drafts, only the draft's creator deletes it. The draft's creator or the community
owner submits it to the method reviewers and publishes it once approved, as in the individual workflow.

`join_community` puts a draft in its community: in parent.communities, by which the community roles
find it, and through RDM's community-submission request, which sets the community workflow (the
deposit form also creates it when a community is selected). The request is never submitted,
`CommunityDraftComponent` forbids it: accepting it would publish the draft without the method review.
RDM does not publish a draft with a review, so `include_in_community` deletes it on publishing.
"""

from invenio_access.permissions import system_identity
from invenio_base.signals import app_loaded
from invenio_drafts_resources.services.records.uow import ParentRecordCommitOp
from invenio_records_resources.services.uow import RecordIndexOp, unit_of_work
from invenio_i18n import lazy_gettext as _
from invenio_rdm_records.requests import CommunitySubmission
from invenio_rdm_records.services.generators import RecordOwners
from invenio_records_resources.services.records.components import ServiceComponent
from invenio_requests.proxies import current_requests_service
from marshmallow import ValidationError
from oarepo_communities.services.permissions.generators import PrimaryCommunityRole
from oarepo_config import CommunityWorkflow

from .individual import extend_permissions, workflow_requests

MEMBER_ROLES = ["owner", "curator", "submitter", "member"]


class CommunityDraftComponent(ServiceComponent):
    """Blocks RDM's "submit to community", community drafts go to the method reviewers."""

    def submit_record(self, identity, **kwargs):
        raise ValidationError(_("Community depositions go to the method reviewers, use the publish request."))


@unit_of_work()
def join_community(service, identity, draft_id, community_id, uow=None):
    """The draft joins the community: its (never submitted) community-submission sets the community
    workflow, parent.communities lets the members find it (the community roles search by it)."""
    service.review.update(
        identity, draft_id, {"receiver": {"community": community_id}, "type": CommunitySubmission.type_id}, uow=uow
    )
    draft = service.draft_cls.pid.resolve(draft_id, registered_only=False)
    draft.parent.communities.add(community_id, default=True)
    uow.register(ParentRecordCommitOp(draft.parent))
    uow.register(RecordIndexOp(draft, indexer=service.indexer))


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


community_workflow = CommunityWorkflow(
    code="community",
    label=_("Work community"),
    draft_creation_community_roles=MEMBER_ROLES,
    read_draft_community_roles=MEMBER_ROLES,
    # can_rdm_manage, from which the edit permissions follow (extend_permissions)
    record_manage_community_roles=MEMBER_ROLES,
    # every member edits the drafts, only their creator deletes them
    extra_permissions=lambda policy: extend_permissions(policy, draft_deleters=[RecordOwners()]),
    extra_requests=workflow_requests([RecordOwners(), PrimaryCommunityRole("owner")]),
)


@app_loaded.connect
def allow_deleting_communities(sender, app=None, **kwargs):
    """oarepo-communities hides the "Danger zone" (rename, delete) of the community settings; the owners
    delete their work communities there. Runs after finalize_app, where oarepo adds the override, and
    before the asset build reads the overrides (it creates the app too)."""
    overrides = app.config.get("OAREPO_UI_OVERRIDES", set())
    for override in [o for o in overrides if o.overridable_id == "InvenioCommunities.CommunityProfileForm.GridRow.DangerZone"]:
        overrides.discard(override)

