from collections.abc import Mapping
from functools import cached_property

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


def _plain(value):
    """A deep copy with every mapping a dict and every sequence a list."""
    if isinstance(value, Mapping):
        return {key: _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    return value


class PlainUiModelMixin:
    """The form gets the ui_model as plain JSON. Its relation nodes (entity, chemical_environment, …)
    are oarepo-model's lazy ReferenceUIModel mappings, which the page's tojson writes as
    "<ReferenceUIModel object …>", so the form lost their labels and help."""

    @cached_property
    def ui_model(self):
        return _plain(super().ui_model)
