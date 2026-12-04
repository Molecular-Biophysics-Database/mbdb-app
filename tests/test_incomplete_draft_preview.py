"""Incomplete drafts open with the "This record is incomplete" notice, not oarepo-ui's 404; no services needed."""

import pytest

from common.ui import IncompleteDraftPreviewMixin
from ui.bli import BliUIResource
from ui.itc import ItcUIResource
from ui.mp import MpUIResource
from ui.mst import MstUIResource
from ui.spr import SprUIResource


@pytest.mark.parametrize("resource", [MstUIResource, BliUIResource, MpUIResource, SprUIResource, ItcUIResource])
def test_incomplete_draft_preview_is_not_refused(resource):
    assert resource._validate_draft_preview is IncompleteDraftPreviewMixin._validate_draft_preview
