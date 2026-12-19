"""Individual workflow with method specific reviewers.

Site-wide roles (created by scripts/setup_roles.py):

reviewer_<model> == reads drafts of the method, accepts/declines their publish requests
editor           == reads all drafts and can edit them
administrator    == reads all drafts and can delete them, accepts the owners' requests to
                    delete published records (they leave a tombstone with the reason)

Record states: draft -> submitted -> approved -> published, or revision_requested when
declined. The owner publishes the approved draft, or returns it to draft to edit it and
submit it for review again. Submitted and approved drafts are locked, nobody can edit them.
"""

from invenio_i18n import lazy_gettext as _
from invenio_rdm_records.services.generators import IfRecordDeleted, RecordOwners
from invenio_records_permissions.generators import SameAs
from invenio_requests.customizations import CommentEventType
from invenio_requests.customizations.event_types import ReviewersUpdatedType
from oarepo_communities.services.permissions.generators import TargetCommunityRole
from oarepo_config import IndividualWorkflow
from oarepo_requests.services.permissions.generators import IfRequestedBy
from oarepo_requests.services.permissions.generators import RequestActive
from oarepo_workflows import (
    AutoApprove,
    IfInState,
    WorkflowRequest,
    WorkflowRequestPolicy,
    WorkflowTransitions,
)
from oarepo_workflows.requests.events import WorkflowEvent
from oarepo_workflows.requests.generators.record_owners import RecordOwnersForRecipients
from oarepo_workflows.services.permissions.generators import UserWithRole

from .generators import AnyCommunityOwner, DynamicReviewer, IfHasReviewerRole, OpenRequestReceiver


def extend_permissions(policy, draft_deleters=(SameAs("can_rdm_curate"),)):
    """`draft_deleters`: who delete drafts besides administrators (the community workflow: their creator while a member, and the PI)."""
    class IndividualWorkflowPermissions(policy):
        can_rdm_preview = (
            *policy.can_rdm_preview,
            UserWithRole("editor"),
            UserWithRole("administrator"),
            DynamicReviewer(),
            OpenRequestReceiver("add_to_community"),
        )
        can_rdm_review = (*policy.can_rdm_review, UserWithRole("editor"))
        can_update = (
            IfInState(["draft", "revision_requested"], [SameAs("can_rdm_review")]),
        )
        # not limited to the states above: oarepo needs it on published records for sharing
        can_update_draft = (
            IfInState(["submitted", "approved"], [], else_=[SameAs("can_rdm_review")]),
        )
        can_publish = (
            *policy.can_publish,
            IfInState("approved", [RequestActive()]),
        )
        # replaced, not extended: the base disables deleting published records for everyone
        can_delete = (
            IfInState(
                ["draft", "submitted", "approved", "revision_requested"],
                [*draft_deleters, UserWithRole("administrator")],
            ),
            # only through an accepted delete_published_record request; once deleted, an
            # administrator may restore it (RDM checks this permission for restore_record too)
            IfInState(
                "published",
                [IfRecordDeleted(then_=[UserWithRole("administrator")], else_=[RequestActive()])],
            ),
        )

    return IndividualWorkflowPermissions


def publish_request(owners, recipients=None):
    """`recipients`: the method reviewers, unless given (the community workflow: maybe its PI first)."""
    return WorkflowRequest(
        requesters=[
            IfInState(
                ["draft", "revision_requested"],
                [IfHasReviewerRole(owners)],
            )
        ],
        recipients=recipients or [DynamicReviewer()],
        transitions=WorkflowTransitions(
            submitted="submitted",
            accepted="approved",
            declined="revision_requested",
            cancelled="draft",
        ),
        events={
            CommentEventType.type_id: WorkflowEvent(
                submitters=[*owners, DynamicReviewer()]
            ),
            # a method reviewer assigns the request to themselves, releases or takes it over: invenio logs
            # it as this event (common/requests/review_assignment.py)
            ReviewersUpdatedType.type_id: WorkflowEvent(submitters=[DynamicReviewer()]),
        },
    )


def workflow_requests(owners, review_recipients=None):
    """The requests of MBDB's workflows; `owners` are who submit, publish and ask to delete the record,
    `review_recipients` who get the publish requests (publish_request)."""

    class Requests(WorkflowRequestPolicy):
        publish_draft = publish_request(owners, review_recipients)
        publish_new_version = publish_request(owners, review_recipients)
        publish_changed_metadata = publish_request(owners, review_recipients)
        publish_approved_draft = WorkflowRequest(
            requesters=[IfInState("approved", owners)],
            recipients=[AutoApprove()],
            transitions=WorkflowTransitions(accepted="published"),
        )
        return_approved_draft = WorkflowRequest(
            requesters=[IfInState("approved", owners)],
            recipients=[AutoApprove()],
            transitions=WorkflowTransitions(accepted="draft"),
        )
        # accepting makes the record a tombstone (its deletion_status); no state transition: a "deleted"
        # state is not readable, the read permission is checked before RDM renders the tombstone
        delete_published_record = WorkflowRequest(
            requesters=[IfInState("published", owners)],
            recipients=[UserWithRole("administrator")],
        )

    return Requests


def add_to_community_request(requesters, recipients=None):
    """common/requests/add_to_community.py: the author asks the community's PI, a PI asks the author;
    `recipients` replace them (the community workflow: a move, the target community's PI accepts)."""
    return WorkflowRequest(
        requesters=requesters,
        recipients=recipients
        or [
            IfRequestedBy(
                requesters=[RecordOwners()],
                then_=[TargetCommunityRole("owner")],
                else_=[RecordOwnersForRecipients()],
            )
        ],
    )


class IndividualWorkflowRequests(workflow_requests([RecordOwners()])):
    add_to_community = add_to_community_request(
        [IfInState(["draft", "published"], [RecordOwners(), AnyCommunityOwner()])]
    )
    # nobody starts it here (the record is in no community), but its accept ends in this workflow
    remove_from_community = WorkflowRequest(requesters=[], recipients=[AutoApprove()])


individual_workflow = IndividualWorkflow(
    label=_("Individual Submission Workflow"),
    review_required=True,
    publish_without_review_roles=["direct-publisher"],
    extra_permissions=extend_permissions,
    extra_requests=IndividualWorkflowRequests,
)
