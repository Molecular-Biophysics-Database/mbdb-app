"""Two-step publication: a reviewer accepts the draft, then its owner publishes it."""

from .delete_published_record import MbdbDeletePublishedRecordRequestType
from .publish_approved import PublishApprovedDraftRequestType
from .return_to_draft import ReturnToDraftRequestType
from .review import (
    ReviewAcceptNotificationBuilder,
    ReviewChangedMetadataRequestType,
    ReviewDeclineNotificationBuilder,
    ReviewDraftRequestType,
    ReviewNewVersionRequestType,
    ReviewSubmitCreatorNotificationBuilder,
    ReviewSubmitNotificationBuilder,
)

REQUEST_TYPES = [
    ReviewDraftRequestType(),
    ReviewNewVersionRequestType(),
    ReviewChangedMetadataRequestType(),
    PublishApprovedDraftRequestType(),
    ReturnToDraftRequestType(),
    MbdbDeletePublishedRecordRequestType(),
]

NOTIFICATION_BUILDERS = {
    builder.type: builder
    for builder in (
        ReviewSubmitNotificationBuilder,
        ReviewSubmitCreatorNotificationBuilder,
        ReviewAcceptNotificationBuilder,
        ReviewDeclineNotificationBuilder,
    )
}
