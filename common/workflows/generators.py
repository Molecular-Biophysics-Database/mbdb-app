import logging
from typing import override

from flask import g, has_request_context
from invenio_access.permissions import system_process
from invenio_communities.communities.records.api import Community
from invenio_communities.communities.records.models import CommunityMetadata
from invenio_communities.generators import CommunityRoleNeed
from invenio_db import db
from invenio_records_permissions.generators import Generator
from invenio_search.engine import dsl
from oarepo_communities.utils import get_default_community_id_from_record
from oarepo_runtime import current_runtime
from oarepo_runtime.services.generators import ConditionalGenerator
from oarepo_workflows.requests import RecipientGeneratorMixin
from oarepo_workflows.services.permissions.generators import UserWithRole

log = logging.getLogger(__name__)


def reviewer_role(model):
    return f"reviewer_{model.code}"


class DynamicReviewer(RecipientGeneratorMixin, Generator):
    """Reviewers of the record's method: role `reviewer_<model code>`, e.g. reviewer_mst.

    The method is the record's model, not metadata.resource_type as in rdm-12:
    that is a free text field the depositor can change or leave empty.
    """

    def _role(self, record):
        return UserWithRole(reviewer_role(current_runtime.get_model_for_record(record)))

    @override
    def needs(self, record=None, **context):
        return self._role(record).needs() if record is not None else []

    @override
    def query_filter(self, identity=None, **context):
        query = dsl.Q("match_none")
        for schema, model in current_runtime.rdm_models_by_schema.items():
            role_filter = UserWithRole(reviewer_role(model)).query_filter(identity=identity)
            query |= role_filter & dsl.Q("term", **{"$schema": schema})
        return query

    @override
    def reference_receivers(self, record=None, request_type=None, **context):
        return self._role(record).reference_receivers()


class IfHasReviewerRole(ConditionalGenerator):
    """Without the role the draft would be locked in a request nobody can accept."""

    def __init__(self, then_):
        super().__init__(then_, else_=[])

    @override
    def _condition(self, record=None, **context):
        if record is None:
            return False
        if DynamicReviewer().reference_receivers(record=record):
            return True
        log.error("No reviewer role for %s, run scripts/setup_roles.py", type(record))
        return False

    @override
    def _query_instate(self, **context):
        return dsl.Q("match_none")


class AnyCommunityOwner(Generator):
    """The PI (owner) of any community, e.g. to ask that a record outside communities joins theirs.

    oarepo's InAnyCommunity(PrimaryCommunityRole("owner")) does not do it: given a record, the role is
    looked up in the record's communities, and a record outside communities has none.
    """

    @override
    def needs(self, **context):
        # invenio does not pass the checked identity to the generators; in a request it is the logged-in
        # user's, whose own owner needs are enough (the check intersects them with the identity's anyway)
        identity = g.get("identity") if has_request_context() else None
        if identity is not None and system_process not in identity.provides:
            return [n for n in identity.provides if n.method == "community" and getattr(n, "role", None) == "owner"]
        # outside a request (tasks, scripts): one need per community
        return [CommunityRoleNeed(str(c.id), "owner") for c in db.session.query(CommunityMetadata.id)]

    @override
    def query_filter(self, **context):
        return dsl.Q("match_none")


class OpenRequestReceiver(Generator):
    """The receiver of an open request of `type_ids` on the record, e.g. the PI asked to add an author's
    draft to their community: they decide on it, so they see it (the request page reads the draft)."""

    def __init__(self, *type_ids):
        super().__init__()
        self.type_ids = type_ids

    @override
    def needs(self, record=None, **context):
        if record is None or not record.get("id"):
            return []
        from common.requests.draft_requests import topic_requests  # common.requests imports the workflows

        return [
            need
            for request in topic_requests(record["id"])
            if request.type.type_id in self.type_ids and request.status == "submitted"
            for need in request.receiver.get_needs(ctx=request.type.needs_context)
        ]

    @override
    def query_filter(self, **context):
        return dsl.Q("match_none")


class NotAdministrator(Generator):
    """Denies site administrators, e.g. "Request membership": they manage every community without being
    a member, so they are never seen in one (invenio.cfg)."""

    @override
    def excludes(self, **context):
        return UserWithRole("administrator").needs()


class IfPIReview(RecipientGeneratorMixin, ConditionalGenerator):
    """The record's community wants its PI to approve the members' drafts before the method reviewers
    get them (the community setting "Review policy", custom field `pi_review`, invenio.cfg)."""

    @override
    def _condition(self, record=None, **context):
        if record is None:
            return False
        try:
            community_id = get_default_community_id_from_record(record)
        except (AttributeError, TypeError):
            return False
        if not community_id:
            return False
        community = Community.get_record(community_id)
        return bool((community.get("custom_fields") or {}).get("pi_review"))

    @override
    def _query_instate(self, **context):
        return dsl.Q("match_none")

    @override
    def reference_receivers(self, record=None, request_type=None, **context):
        return [
            receiver
            for generator in self._generators(record=record, request_type=request_type, **context)
            if isinstance(generator, RecipientGeneratorMixin)
            for receiver in generator.reference_receivers(record=record, request_type=request_type, **context)
        ]
