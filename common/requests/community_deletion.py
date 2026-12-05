"""The PI asks the administrators (role `administrator`) to delete their community; accepting deletes it.

Only administrators delete communities (common/workflows/community_policy.py): the PI asks from the
"Danger zone" of the community settings (mbdb/communities/DangerZone, the form posts to ui/pages,
`/communities/<slug>/request-deletion`). A community still holding records or drafts is not deleted
(CommunityRecordsComponent): accepting then fails with that message, the records are moved first.
Its page: templates/semantic-ui/invenio_requests/community_deletion/user_dashboard.html.
"""

from invenio_access.permissions import system_identity
from invenio_accounts.proxies import current_datastore
from invenio_communities.proxies import current_communities
from invenio_i18n import gettext
from invenio_i18n import lazy_gettext as _
from invenio_notifications.services.uow import NotificationOp
from invenio_requests.customizations import RequestType, actions
from invenio_requests.proxies import current_requests_service
from marshmallow import fields, validate
from oarepo_requests.notifications.builders.base import RequestActionNotificationBuilder
from oarepo_requests.notifications.generators import EntityRecipientGenerator

TYPE_ID = "community_deletion"


class CommunityDeletionSubmitNotificationBuilder(RequestActionNotificationBuilder):
    """To the administrators."""

    type = "community-deletion-request-event.submit"
    recipients = (EntityRecipientGenerator(key="request.receiver"),)


class CommunityDeletionAcceptNotificationBuilder(RequestActionNotificationBuilder):
    type = "community-deletion-request-event.accept"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


class CommunityDeletionDeclineNotificationBuilder(RequestActionNotificationBuilder):
    type = "community-deletion-request-event.decline"
    recipients = (EntityRecipientGenerator(key="request.created_by"),)


class CommunityDeletionSubmitAction(actions.CreateAndSubmitAction):
    def execute(self, identity, uow):
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityDeletionSubmitNotificationBuilder.build(request=self.request)))


class CommunityDeletionAcceptAction(actions.AcceptAction):
    def execute(self, identity, uow):
        # refused while the community holds records or has open membership requests and invitations
        current_communities.service.delete(system_identity, self.request.topic.resolve().id, uow=uow)
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityDeletionAcceptNotificationBuilder.build(request=self.request)))


class CommunityDeletionDeclineAction(actions.DeclineAction):
    def execute(self, identity, uow):
        super().execute(identity, uow)
        uow.register(NotificationOp(CommunityDeletionDeclineNotificationBuilder.build(request=self.request)))


class CommunityDeletionRequestType(RequestType):
    type_id = TYPE_ID
    name = _("Community deletion")

    create_action = "create"
    available_actions = {
        **RequestType.available_actions,
        "create": CommunityDeletionSubmitAction,
        "accept": CommunityDeletionAcceptAction,
        "decline": CommunityDeletionDeclineAction,
    }

    creator_can_be_none = False
    topic_can_be_none = False
    allowed_creator_ref_types = ["user"]
    allowed_receiver_ref_types = ["group"]
    allowed_topic_ref_types = ["community"]

    payload_schema = {
        "reason": fields.String(required=True, validate=validate.Length(min=1, max=5000)),
        # for the request page and emails, also after the community is deleted
        "community_name": fields.String(),
        "community_slug": fields.String(),
    }


def open_request(community_id):
    """The community's deletion request waiting for the administrators, if any."""
    results = current_requests_service.search(
        system_identity,
        params={"q": f'type:{TYPE_ID} AND topic.community:"{community_id}" AND status:submitted', "size": 1},
    )
    return next(iter(results.hits), None)


def request_deletion(user, community, reason):
    """Creates and submits the request; the identity is the system's, the creator the PI (the caller checks)."""
    administrators = current_datastore.find_role("administrator")
    name = community.metadata["title"]
    return current_requests_service.create(
        system_identity,
        {
            "title": gettext("Delete community: {name}").format(name=name),
            "payload": {"reason": reason, "community_name": name, "community_slug": community.slug},
        },
        CommunityDeletionRequestType,
        receiver={"group": str(administrators.id)},
        creator={"user": str(user.id)},
        topic={"community": str(community.id)},
    )


def create_blueprint(app):
    """`/api/mbdb/communities/<id>/deletion-request` for the settings' Danger zone (invenio_base.api_blueprints:
    invenio-rest checks the CSRF token): GET its open request, POST {"reason"} to ask. Only the PI."""
    from flask import Blueprint, abort, request
    from flask_login import current_user
    from invenio_communities.communities.records.api import Community

    from .add_to_community import is_member

    blueprint = Blueprint("mbdb_community_deletion", __name__)

    def pi_community(community_id):
        if not current_user.is_authenticated:
            abort(401)
        community = Community.pid.resolve(community_id)
        if not is_member(community.id, current_user.id, "owner"):
            abort(403)
        return community

    def link(open_):
        return {"request": open_["links"]["self_html"]} if open_ else {"request": None}

    @blueprint.get("/mbdb/communities/<community_id>/deletion-request")
    def get_deletion_request(community_id):
        return link(open_request(pi_community(community_id).id))

    @blueprint.post("/mbdb/communities/<community_id>/deletion-request")
    def post_deletion_request(community_id):
        community = pi_community(community_id)
        if existing := open_request(community.id):
            return link(existing), 409
        reason = ((request.get_json(silent=True) or {}).get("reason") or "").strip()
        if not reason:
            return {"message": gettext("Say why the community should be deleted.")}, 400
        return link(request_deletion(current_user, community, reason).to_dict()), 201

    return blueprint
