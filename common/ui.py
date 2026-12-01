from marshmallow import ValidationError
from oarepo_ui.resources.components import UIResourceComponent


class DraftIncompleteComponent(UIResourceComponent):
    """Tell the record page whether a draft still fails validation, so it can say the record is incomplete."""

    def before_ui_detail(self, *, api_record, identity, render_kwargs, **kwargs):
        render_kwargs["draft_incomplete"] = False
        if not render_kwargs.get("is_draft"):
            return
        try:
            self.resource.api_service.validate_draft(identity, api_record.id, ignore_field_permissions=True)
        except ValidationError:
            render_kwargs["draft_incomplete"] = True
