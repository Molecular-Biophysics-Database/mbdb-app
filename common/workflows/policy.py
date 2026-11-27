"""Permission policy of the global record service (all models: /api/records, /api/user/records)."""

from invenio_rdm_records.services.permissions import RDMRecordPermissionPolicy
from oarepo_workflows.services.permissions.record_permission_policy import WorkflowRecordPermissionPolicyMixin


class RDMWorkflowPermissionPolicy(WorkflowRecordPermissionPolicyMixin, RDMRecordPermissionPolicy):
    """Each record's workflow decides who reads it, as in the per-model services.

    Plain RDM lets only owners and grantees see drafts, so the editor, administrator
    and reviewers found none in the global search (rdm-12 searched with the workflow's can_read).
    """
