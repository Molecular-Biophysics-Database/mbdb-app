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
from oarepo_config import IndividualWorkflow
from oarepo_requests.services.permissions.generators import RequestActive
from oarepo_workflows import (
    AutoApprove,
    IfInState,
    WorkflowRequest,
    WorkflowRequestPolicy,
    WorkflowTransitions,
)
from oarepo_workflows.requests.events import WorkflowEvent
from oarepo_workflows.services.permissions.generators import UserWithRole

from .generators import DynamicReviewer, IfHasReviewerRole


def extend_permissions(policy, draft_deleters=(SameAs("can_rdm_curate"),)):
    """`draft_deleters`: who delete drafts besides administrators (the community workflow: their creator)."""
    class IndividualWorkflowPermissions(policy):
        can_rdm_preview = (
            *policy.can_rdm_preview,
            UserWithRole("editor"),
            UserWithRole("administrator"),
            DynamicReviewer(),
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


def publish_request(owners):
    return WorkflowRequest(
        requesters=[
            IfInState(
                ["draft", "revision_requested"],
                [IfHasReviewerRole(owners)],
            )
        ],
        recipients=[DynamicReviewer()],
        transitions=WorkflowTransitions(
            submitted="submitted",
            accepted="approved",
            declined="revision_requested",
            cancelled="draft",
        ),
        events={
            CommentEventType.type_id: WorkflowEvent(
                submitters=[*owners, DynamicReviewer()]
            )
        },
    )


def workflow_requests(owners):
    """The requests of MBDB's workflows; `owners` are who submit, publish and ask to delete the record."""

    class Requests(WorkflowRequestPolicy):
        publish_draft = publish_request(owners)
        publish_new_version = publish_request(owners)
        publish_changed_metadata = publish_request(owners)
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


IndividualWorkflowRequests = workflow_requests([RecordOwners()])


individual_workflow = IndividualWorkflow(
    label=_("Individual Submission Workflow"),
    review_required=True,
    publish_without_review_roles=["direct-publisher"],
    extra_permissions=extend_permissions,
    extra_requests=IndividualWorkflowRequests,
)
