"""A user asks for a community: the request goes to the administrators (role `administrator`), accepting it
creates the community with the user as its PI (owner). Nobody creates communities otherwise (invenio.cfg).

Created and submitted at once from the "Request a community" page (ui/pages, `/communities-request`); its
topic is the user who asks. Its page: templates/semantic-ui/invenio_requests/community_founding/index.html.
"""

import re

from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_communities.communities.records.models import CommunityMetadata
from invenio_communities.proxies import current_communities
from invenio_i18n import gettext
from invenio_i18n import lazy_gettext as _
from invenio_notifications.services.uow import NotificationOp
from invenio_requests.customizations import RequestType, actions
from invenio_requests.proxies import current_requests_service
from marshmallow import fields, validate
from oarepo_requests.notifications.builders.base import RequestActionNotificationBuilder
from oarepo_requests.notifications.generators import EntityRecipientGenerator

TYPE_ID = "community_founding"


class CommunityFoundingSubmitNotificationBuilder(RequestActionNotificationBuilder):
    """To the administrators."""

    type = "community-founding-request-event.submit"
    recipients = (EntityRecipientGenerator(key="request.receiver"),)


class CommunityFoundingAcceptNotificationBuilder(RequestActionNotificationBuilder):
    type = "community-founding-request-event.accept"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


class CommunityFoundingDeclineNotificationBuilder(RequestActionNotificationBuilder):
    type = "community-founding-request-event.decline"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


SLUG = re.compile(r"^[a-z0-9][a-z0-9_-]{1,99}$")


def slug_taken(slug):
    # deleted communities keep theirs
    return CommunityMetadata.query.filter_by(slug=slug).first() is not None


def free_slug(slug):
    """The requested slug, with -2, -3, ... when it was taken meanwhile."""
    base, n = slug, 1
    while slug_taken(slug):
        n += 1
        slug = f"{base}-{n}"
    return slug


class CommunityFoundingSubmitAction(actions.CreateAndSubmitAction):
    def execute(self, identity, uow):
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityFoundingSubmitNotificationBuilder.build(request=self.request)))


class CommunityFoundingAcceptAction(actions.AcceptAction):
    def execute(self, identity, uow):
        payload = self.request["payload"]
        service = current_communities.service
        # created by the system, so nobody is its owner yet (invenio's OwnershipComponent): the user then
        community = service.create(
            system_identity,
            {
                "slug": free_slug(payload["community_slug"]),
                "access": {"visibility": "public"},
                # a ROR or custom affiliations item (CommunityOrganizationsComponent creates it if needed)
                "metadata": {
                    "title": payload["community_name"],
                    "organizations": [
                        {"id": payload["institution_id"]} if payload.get("institution_id") else {"name": payload["institution"]}
                    ],
                },
            },
            uow=uow,
        )
        service.members.add(
            system_identity,
            community.id,
            {"members": [{"type": "user", "id": str(self.request.created_by.resolve().id)}], "role": "owner"},
            uow=uow,
        )
        self.request["payload"]["community"] = community["slug"]
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityFoundingAcceptNotificationBuilder.build(request=self.request)))


class CommunityFoundingDeclineAction(actions.DeclineAction):
    def execute(self, identity, uow):
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityFoundingDeclineNotificationBuilder.build(request=self.request)))


class CommunityFoundingRequestType(RequestType):
    type_id = TYPE_ID
    name = _("Community founding")

    create_action = "create"
    available_actions = {
        **RequestType.available_actions,
        "create": CommunityFoundingSubmitAction,
        "accept": CommunityFoundingAcceptAction,
        "decline": CommunityFoundingDeclineAction,
    }

    creator_can_be_none = False
    topic_can_be_none = False
    allowed_creator_ref_types = ["user"]
    allowed_receiver_ref_types = ["group"]
    allowed_topic_ref_types = ["user"]

    payload_schema = {
        "community_name": fields.String(required=True, validate=validate.Length(min=1, max=250)),
        "community_slug": fields.String(required=True, validate=validate.Regexp(SLUG)),
        "full_name": fields.String(required=True, validate=validate.Length(min=1, max=200)),
        "research_group": fields.String(required=True, validate=validate.Length(min=1, max=300)),
        "institution": fields.String(required=True, validate=validate.Length(min=1, max=300)),
        # the institution picked from ROR or MBDB's organizations (affiliations vocabulary id), if any
        "institution_id": fields.String(validate=validate.Length(max=100)),
        "reason": fields.String(required=True, validate=validate.Length(min=1, max=5000)),
        # the slug of the community created on accepting
        "community": fields.String(),
    }
    # the fields of the form (ui/pages)
    form_fields = ("community_name", "community_slug", "full_name", "research_group", "institution", "reason")


def open_request(user_id):
    """The user's request waiting for the administrators, if any."""
    results = current_requests_service.search(
        system_identity,
        params={"q": f'type:{TYPE_ID} AND created_by.user:"{user_id}" AND status:submitted', "size": 1},
    )
    return next(iter(results.hits), None)


def request_community(user, payload):
    """Creates and submits the request; the identity is the system's, the creator the user."""
    administrators = current_datastore.find_role("administrator")
    return current_requests_service.create(
        system_identity,
        {"title": gettext("Community: {name}").format(name=payload["community_name"]), "payload": payload},
        CommunityFoundingRequestType,
        receiver={"group": str(administrators.id)},
        creator={"user": str(user.id)},
        # oarepo-requests expects a topic everywhere: the user who asks
        topic={"user": str(user.id)},
    )
