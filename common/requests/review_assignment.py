"""A method reviewer assigns a review request to themselves, so the other reviewers know someone works on it.

Informational only: any reviewer may still accept or decline, or take the request over. The assignee is the
request's `reviewers` field of invenio-requests (REQUESTS_REVIEWERS_ENABLED), set from the request page
(ui/.../mbdb/requests/ReviewAssignment.jsx); invenio-requests logs each change in the request's timeline.
"""

from typing import override

from invenio_notifications.services.uow import NotificationOp
from invenio_records_resources.services.records.components import ServiceComponent
from invenio_requests.notifications.filters import UserRecipientFilter
from oarepo_requests.notifications.builders.base import RequestActionNotificationBuilder
from oarepo_requests.notifications.generators import (
    EntityRecipientGenerator,
    ReferenceSavingEntityResolve,
)

REVIEW_REQUEST_TYPES = {"publish_draft", "publish_new_version", "publish_changed_metadata"}


class _ReviewerChangeNotificationBuilder(RequestActionNotificationBuilder):
    """`executing_user` is who released the request or took it over."""

    context = (
        *RequestActionNotificationBuilder.context,
        ReferenceSavingEntityResolve(key="executing_user"),
    )

    @classmethod
    @override
    def build(cls, request, executing_user, **context):
        notification = super().build(request=request)
        notification.context.update(executing_user=executing_user, **context)
        return notification


class ReviewReleaseNotificationBuilder(_ReviewerChangeNotificationBuilder):
    """To the method's other reviewers: the request has nobody again."""

    type = "mbdb-review-request-event.release"
    recipients = (EntityRecipientGenerator(key="request.receiver"),)
    recipient_filters = (
        *RequestActionNotificationBuilder.recipient_filters,
        UserRecipientFilter("executing_user"),
    )


class ReviewTakeOverNotificationBuilder(_ReviewerChangeNotificationBuilder):
    """To the reviewer whose request another reviewer took over."""

    type = "mbdb-review-request-event.take-over"
    context = (
        *_ReviewerChangeNotificationBuilder.context,
        ReferenceSavingEntityResolve(key="previous_reviewer"),
    )
    recipients = (EntityRecipientGenerator(key="previous_reviewer"),)


def _users(reviewers):
    return [str(r["user"]) for r in reviewers or [] if "user" in r]


class ReviewAssignmentComponent(ServiceComponent):
    """Emails on a review request's reviewer change. Runs before invenio's RequestReviewersComponent, which
    validates the change, checks the permission (action_accept) and stores it: an error there rolls these back."""

    @override
    def update(self, identity, data=None, record=None, **kwargs):
        if "reviewers" not in data or record.type.type_id not in REVIEW_REQUEST_TYPES:
            return
        old, new = _users(record.get("reviewers")), _users(data["reviewers"])
        executing_user = {"user": str(identity.id)}
        if old and not new:
            self.uow.register(NotificationOp(ReviewReleaseNotificationBuilder.build(record, executing_user)))
            return
        for previous in old:
            if previous not in new and previous != executing_user["user"]:
                self.uow.register(
                    NotificationOp(
                        ReviewTakeOverNotificationBuilder.build(
                            record, executing_user, previous_reviewer={"user": previous}
                        )
                    )
                )
