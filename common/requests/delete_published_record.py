from typing import override

from invenio_i18n import lazy_gettext as _
from oarepo_requests.actions.delete_published_record import DeletePublishedRecordSubmitAction
from oarepo_requests.types import DeletePublishedRecordRequestType
from oarepo_requests.utils import classproperty

from .titles import request_title


class DeleteSubmitAction(DeletePublishedRecordSubmitAction):
    @override
    def apply(self, identity, uow, *args, **kwargs):
        self.request["title"] = request_title(self.topic)
        super().apply(identity, uow, *args, **kwargs)


class MbdbDeletePublishedRecordRequestType(DeletePublishedRecordRequestType):
    """The owner asks to delete a published record, an administrator accepts it.

    Accepting leaves a tombstone with the reason. No note: oarepo shows it on the public tombstone page.
    """

    payload_schema = {"removal_reason": DeletePublishedRecordRequestType.payload_schema["removal_reason"]}
    form = [
        {
            "section": "",
            "fields": [
                {
                    "field": "removal_reason",
                    "ui_widget": "Input",
                    "props": {
                        "label": _("Removal Reason"),
                        "placeholder": _("Write down the removal reason."),
                        "required": True,
                    },
                }
            ],
        }
    ]

    @classproperty
    def available_actions(cls):  # noqa N805
        return {**super().available_actions, "submit": DeleteSubmitAction}
