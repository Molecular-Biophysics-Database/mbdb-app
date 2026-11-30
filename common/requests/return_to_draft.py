from typing import override

from invenio_i18n import lazy_gettext as _
from oarepo_requests.actions.generic import OARepoAcceptAction, OARepoSubmitAction
from oarepo_requests.actions.publish_draft import MakeTopicDraftMixin

from .publish_approved import PublishApprovedDraftRequestType
from .titles import request_title


class ReturnToDraftSubmitAction(MakeTopicDraftMixin, OARepoSubmitAction):
    """No notification, the request is accepted right away."""

    @override
    def apply(self, identity, uow, *args, **kwargs):
        self.request["title"] = request_title(self.topic)


class ReturnToDraftAcceptAction(MakeTopicDraftMixin, OARepoAcceptAction):
    """Nothing to do here: the workflow transition (accepted -> draft) unlocks the draft."""

    name = _("Return to draft")


class ReturnToDraftRequestType(PublishApprovedDraftRequestType):
    """The owner unlocks a draft accepted by a reviewer to edit it; it is reviewed again.

    Same topics as publishing the approved draft: a new record, a new version or changed metadata.
    """

    type_id = "return_approved_draft"
    name = _("Return to draft")
    description = _("Unlock the accepted draft for edits; it has to be reviewed again")
    submit_action = ReturnToDraftSubmitAction
    accept_action = ReturnToDraftAcceptAction

    @classmethod
    @override
    def validate_topic(cls, identity, topic):
        """Unlocking does not need a publishable draft."""
