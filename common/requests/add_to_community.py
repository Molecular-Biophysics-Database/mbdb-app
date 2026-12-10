"""A record joins a community, moves to another one, or leaves it (common/workflows routes them).

- add_to_community, record outside communities: its author asks and the community's PI accepts, or the
  PI asks and the author accepts. The record switches to the community workflow, so the author has to be
  a member of the community: there the author keeps the record only as a member (common/workflows/community.py).
- add_to_community, record in a community: its author or PI asks to move it, the PI of the target
  community accepts.
- remove_from_community: the PI gives the record back to its author (the individual workflow), at once.

The record page's forms: templates/semantic-ui/mbdb_requests/add_to_community.html.
"""

from typing import override

from invenio_access.permissions import system_identity
from invenio_communities.communities.records.api import Community
from invenio_communities.communities.records.models import CommunityMetadata
from invenio_communities.communities.records.systemfields.deletion_status import CommunityDeletionStatusEnum
from invenio_communities.members.records.models import MemberModel
from invenio_db import db
from invenio_i18n import lazy_gettext as _
from invenio_notifications.services.uow import NotificationOp
from marshmallow import ValidationError
from oarepo_communities.requests.submission_secondary import SecondaryCommunitySubmissionRequestType
from oarepo_communities.requests.utils import add_record_to_community, change_primary_community
from oarepo_requests.actions.generic import OARepoAcceptAction, OARepoDeclineAction, OARepoSubmitAction
from oarepo_requests.notifications.builders.base import RequestActionNotificationBuilder
from oarepo_requests.notifications.generators import EntityRecipientGenerator
from oarepo_requests.types.generic import NonDuplicableOARepoRecordRequestType
from oarepo_requests.utils import classproperty
from oarepo_runtime import current_runtime

from common.workflows.community import community_workflow, join_community, leave_community

from .titles import request_title


def user_communities(user_id, role=None):
    """The communities the user is an active member of (with `role`, if given), deleted ones left out
    (their deletion_status; Community.is_deleted stays False for them)."""
    query = (
        db.session.query(CommunityMetadata)
        .join(MemberModel, MemberModel.community_id == CommunityMetadata.id)
        .filter(
            MemberModel.user_id == int(user_id),
            MemberModel.active.is_(True),
            CommunityMetadata.deletion_status == CommunityDeletionStatusEnum.PUBLISHED,
        )
    )
    if role:
        query = query.filter(MemberModel.role == role)
    return query.all()


def is_member(community_id, user_id, role=None):
    return any(str(c.id) == str(community_id) for c in user_communities(user_id, role))


class AddToCommunitySubmitNotificationBuilder(RequestActionNotificationBuilder):
    """To who accepts: the community's PI, or the author when a PI asks."""

    type = "add-to-community-request-event.submit"
    recipients = (EntityRecipientGenerator(key="request.receiver"),)


class AddToCommunityAcceptNotificationBuilder(RequestActionNotificationBuilder):
    type = "add-to-community-request-event.accept"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


class AddToCommunityDeclineNotificationBuilder(RequestActionNotificationBuilder):
    type = "add-to-community-request-event.decline"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


class AddToCommunitySubmitAction(OARepoSubmitAction):
    @override
    def apply(self, identity, uow, *args, **kwargs):
        # the emails and request lists name the record and the community
        community = Community.get_record(self.request["payload"]["community"])
        self.request["title"] = f"{request_title(self.topic)} → {community.metadata['title']}"
        super().apply(identity, uow, *args, **kwargs)
        uow.register(NotificationOp(AddToCommunitySubmitNotificationBuilder.build(request=self.request)))


class AddToCommunityAcceptAction(OARepoAcceptAction):
    name = _("Add to community")

    @override
    def apply(self, identity, uow, *args, **kwargs):
        record = self.topic
        community = Community.get_record(self.request["payload"]["community"])
        if record.is_draft and not record.is_published:
            # a new draft joins as one made in the community: RDM's deposit form reads the community
            # of an unpublished draft from its (never submitted) community-submission
            service = current_runtime.get_record_service_for_record(record)
            join_community(service, system_identity, record["id"], str(community.id), uow=uow)
        elif record.parent.communities.ids:
            change_primary_community(record, community, self.request, uow)
        else:
            # a published record: the community's workflow and the community as the primary one
            record.parent.workflow = community_workflow.code
            add_record_to_community(record, community, self.request, uow, default=True)
        uow.register(NotificationOp(AddToCommunityAcceptNotificationBuilder.build(request=self.request)))


class AddToCommunityDeclineAction(OARepoDeclineAction):
    @override
    def apply(self, identity, uow, *args, **kwargs):
        super().apply(identity, uow, *args, **kwargs)
        uow.register(NotificationOp(AddToCommunityDeclineNotificationBuilder.build(request=self.request)))


class AddToCommunityRequestType(SecondaryCommunitySubmissionRequestType):
    type_id = "add_to_community"
    name = _("Add to community")
    description = _("Add the record to a community, or move it to another one; the other side (the community's PI or the author) accepts")
    form = None  # the form is MBDB's (mbdb_requests/add_to_community.html)

    @classproperty
    @override
    def available_actions(cls):
        return {
            **super().available_actions,
            "submit": AddToCommunitySubmitAction,
            "accept": AddToCommunityAcceptAction,
            "decline": AddToCommunityDeclineAction,
        }

    @override
    def stateful_name(self, identity, **kwargs):
        return self.name

    @override
    def stateful_description(self, identity, **kwargs):
        return self.description

    @override
    def can_create(self, identity, data, receiver, topic, creator, **kwargs):
        super().can_create(identity, data, receiver, topic, creator, **kwargs)
        community_id = str(data["payload"]["community"])
        if community_id in topic.parent.communities.ids:
            raise ValidationError(_("The record is in this community already."))
        if topic.parent.communities.ids:
            # a move: the workflow lets the author and the PI ask, the target community's PI accepts
            return
        owner = topic.parent.access.owned_by
        if owner is None or not is_member(community_id, owner.owner_id):
            raise ValidationError(_("The author of the record has to be a member of the community."))
        if str(identity.id) != str(owner.owner_id) and not is_member(community_id, identity.id, "owner"):
            raise ValidationError(_("Only the PI of the community can ask to add someone else's record."))


class RemoveFromCommunitySubmitAction(OARepoSubmitAction):
    @override
    def apply(self, identity, uow, *args, **kwargs):
        # the request lists name the record and the community it leaves
        community = self.topic.parent.communities.default
        leaving = f" ← {community.metadata['title']}" if community else ""
        self.request["title"] = f"{request_title(self.topic)}{leaving}"
        super().apply(identity, uow, *args, **kwargs)


class RemoveFromCommunityAcceptAction(OARepoAcceptAction):
    @override
    def apply(self, identity, uow, *args, **kwargs):
        leave_community(self.topic, uow=uow)


class RemoveFromCommunityRequestType(NonDuplicableOARepoRecordRequestType):
    type_id = "remove_from_community"
    name = _("Remove from community")
    description = _("The record leaves the community; its author manages it alone again")
    topic_can_be_none = False
    payload_schema = None

    @classproperty
    @override
    def available_actions(cls):
        return {
            **super().available_actions,
            "submit": RemoveFromCommunitySubmitAction,
            "accept": RemoveFromCommunityAcceptAction,
        }

    @override
    def stateful_name(self, identity, **kwargs):
        return self.name

    @override
    def stateful_description(self, identity, **kwargs):
        return self.description

    @override
    def can_create(self, identity, data, receiver, topic, creator, **kwargs):
        super().can_create(identity, data, receiver, topic, creator, **kwargs)
        if not topic.parent.communities.ids:
            raise ValidationError(_("The record is not in a community."))
