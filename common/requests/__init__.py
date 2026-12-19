"""Two-step publication: a reviewer accepts the draft, then its owner publishes it."""

from .add_to_community import (
    AddToCommunityAcceptNotificationBuilder,
    AddToCommunityDeclineNotificationBuilder,
    AddToCommunityRequestType,
    AddToCommunitySubmitNotificationBuilder,
    RemoveFromCommunityRequestType,
)
from .delete_published_record import MbdbDeletePublishedRecordRequestType
from .community_deletion import (
    CommunityDeletionAcceptNotificationBuilder,
    CommunityDeletionDeclineNotificationBuilder,
    CommunityDeletionRequestType,
    CommunityDeletionSubmitNotificationBuilder,
)
from .community_founding import (
    CommunityFoundingAcceptNotificationBuilder,
    CommunityFoundingDeclineNotificationBuilder,
    CommunityFoundingRequestType,
    CommunityFoundingSubmitNotificationBuilder,
)
from .publish_approved import PublishApprovedDraftRequestType
from .return_to_draft import ReturnToDraftRequestType
from .review_assignment import ReviewReleaseNotificationBuilder, ReviewTakeOverNotificationBuilder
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
    AddToCommunityRequestType(),
    RemoveFromCommunityRequestType(),
    CommunityFoundingRequestType(),
    CommunityDeletionRequestType(),
]

NOTIFICATION_BUILDERS = {
    builder.type: builder
    for builder in (
        ReviewSubmitNotificationBuilder,
        ReviewSubmitCreatorNotificationBuilder,
        ReviewAcceptNotificationBuilder,
        ReviewDeclineNotificationBuilder,
        ReviewReleaseNotificationBuilder,
        ReviewTakeOverNotificationBuilder,
        CommunityFoundingSubmitNotificationBuilder,
        CommunityFoundingAcceptNotificationBuilder,
        CommunityFoundingDeclineNotificationBuilder,
        CommunityDeletionSubmitNotificationBuilder,
        CommunityDeletionAcceptNotificationBuilder,
        CommunityDeletionDeclineNotificationBuilder,
        AddToCommunitySubmitNotificationBuilder,
        AddToCommunityAcceptNotificationBuilder,
        AddToCommunityDeclineNotificationBuilder,
    )
}
