"""
Bio-layer interferometry


"""
from __future__ import annotations

from invenio_i18n import lazy_gettext as _
from oarepo_rdm.model import rdm_minimal_preset
from oarepo_model.presets.drafts import drafts_preset
from oarepo_model.presets.relations import relations_preset
from oarepo_model.presets.internal_relations import internal_relations_preset
from oarepo_model.presets.ui import ui_preset
from oarepo_model.presets.custom_fields import custom_fields_preset
from oarepo_model.api import model
from oarepo_model.customizations import (
    AddMetadataExport,
    AddToList,
    PrependMixin,
    SetIndexTotalFieldsLimit,
)
from oarepo_model.datatypes.registry import from_yaml
from oarepo_model.presets.records_resources import records_resources_preset
from oarepo_communities.model.presets import communities_preset
from oarepo_requests.model.presets.requests import requests_preset
from oarepo_workflows.model.presets import workflows_preset

from ..facets import BLI_FACETS, facet_customizations
from ..text_search import TEXT_SEARCH_CUSTOMIZATIONS, TEXT_SEARCH_TYPES
from ..synthetic import SYNTHETIC_METADATA_CUSTOMIZATIONS
# same file metadata as MST (identical schema in mbdb-app-rdm-12)
from ..mst.files import FileMetadataComponent, FileMetadataServiceMixin, MstFileServiceConfigMixin
from common.internal_relations import FreshInternalRelationsComponent
from common.requests.draft_requests import DraftRequestsComponent
from common.workflows.community import CommunityDraftComponent
from oarepo_formats.rocrate import AddROCrateAIPExport
from .serializers import DataCiteJSONSerializer, ISO690CitationSerializer

# TODO: Consider letting users add an image/icon for the model,
# so that the deposit model selection page is more visually appealing.
bli_model = model(
    "bli",
    version="1.0.0",
    description="Bio-layer interferometry\n\n",
    presets=[
        # drafts_preset,
        rdm_minimal_preset,
        workflows_preset,
        requests_preset,
        communities_preset,
        # same-record relations, e.g. measurements -> entities_of_interest
        internal_relations_preset,
    ],
    types=[
        TEXT_SEARCH_TYPES,
        from_yaml("../general_parameters-definitions-rdm.yaml", __file__),
        from_yaml("bli-metadata.yaml", __file__),
        from_yaml("bli-definitions.yaml", __file__),
    ],
    metadata_type="Metadata",
    customizations=[
        # Add your customizations here, such as custom exports and class mixins. 
        # The list of available extensions is at https://github.com/oarepo/oarepo-model.
        # If you do not find a customization that suits your needs or need a
        # help with using customizations, please contact us at support@cesnet.cz and
        # specify the keyword "Invenio repository development" inside the subject or
        # mail body of the request.

        PrependMixin("FileServiceConfig", MstFileServiceConfigMixin),
        PrependMixin("DraftFileServiceConfig", MstFileServiceConfigMixin),
        PrependMixin("RecordService", FileMetadataServiceMixin),
        AddToList("record_service_components", FileMetadataComponent),
        AddToList("record_service_components", FreshInternalRelationsComponent),
        AddToList("record_service_components", CommunityDraftComponent),
        AddToList("record_service_components", DraftRequestsComponent),

        *facet_customizations(BLI_FACETS),
        *TEXT_SEARCH_CUSTOMIZATIONS,
        *SYNTHETIC_METADATA_CUSTOMIZATIONS,
        # as in mbdb-app-rdm-12: the BLI mapping is close to the default 1000 fields
        SetIndexTotalFieldsLimit(3000),

        # export for datacite
        AddMetadataExport(
            code="datacite",
            name=_("Datacite export"),
            mimetype="application/vnd.datacite.datacite+json",
            serializer=DataCiteJSONSerializer()
        ),
        # citation on the tombstone of a deleted record (common.requests.delete_published_record)
        AddMetadataExport(
            code="iso690",
            name=_("Citation (ISO 690)"),
            mimetype="text/x-iso-690+plain",
            serializer=ISO690CitationSerializer(),
        ),
        # RO-Crate archive of the record (built from the datacite export), only for holders of aip-access:
        # 403 for anyone else, offered in the record page's Download menu (has_aip_access)
        AddROCrateAIPExport(),
    ],
    configuration={
        "ui_blueprint_name": "bli_ui"
    }
)
