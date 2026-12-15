"""The definition every MBDB method model shares; a method's `model.py` names only what is its own.

    mst_model = method_model("mst", "Microscale thermophoresis", MST_FACETS, __file__, version="1.0.0")

The method's YAML (`<code>-metadata.yaml`, `<code>-definitions.yaml`) is read from the folder of `model_file`.
`version` is the method's own: it names its search index (`<code>-metadata-v<version>`) and JSON Schema.
"""

from __future__ import annotations

from invenio_i18n import lazy_gettext as _
from oarepo_communities.model.presets import communities_preset
from oarepo_formats.rocrate import AddROCrateAIPExport
from oarepo_model.api import model
from oarepo_model.customizations import AddMetadataExport, AddToList, PrependMixin, SetIndexTotalFieldsLimit
from oarepo_model.datatypes.registry import from_yaml
from oarepo_model.presets.internal_relations import internal_relations_preset
from oarepo_rdm.model import rdm_minimal_preset
from oarepo_requests.model.presets.requests import requests_preset
from oarepo_workflows.model.presets import workflows_preset

from common.datacite import DataCiteJSONSerializer, ISO690CitationSerializer
from common.internal_relations import FreshInternalRelationsComponent
from common.requests.draft_requests import DraftRequestsComponent
from common.workflows.community import CommunityDraftComponent

from .facets import facet_customizations
from .mst.files import (
    FileMetadataComponent,
    FileMetadataServiceMixin,
    MstFileServiceConfigMixin,
    RecordFilesSchemaMixin,
)
from .synthetic import SYNTHETIC_METADATA_CUSTOMIZATIONS
from .text_search import TEXT_SEARCH_CUSTOMIZATIONS, TEXT_SEARCH_TYPES


def method_model(code, description, facets, model_file, *, version):
    return model(
        code,
        version=version,
        description=f"{description}\n\n",
        presets=[
            rdm_minimal_preset,
            workflows_preset,
            requests_preset,
            communities_preset,
            # same-record relations, e.g. measurements -> entities_of_interest
            internal_relations_preset,
        ],
        types=[
            TEXT_SEARCH_TYPES,
            from_yaml("../general_parameters-definitions-rdm.yaml", model_file),
            from_yaml(f"{code}-metadata.yaml", model_file),
            from_yaml(f"{code}-definitions.yaml", model_file),
        ],
        metadata_type="Metadata",
        customizations=[
            # file metadata of every method is MST's (identical schema in mbdb-app-rdm-12)
            PrependMixin("FileServiceConfig", MstFileServiceConfigMixin),
            PrependMixin("DraftFileServiceConfig", MstFileServiceConfigMixin),
            PrependMixin("RecordService", FileMetadataServiceMixin),
            PrependMixin("RecordSchema", RecordFilesSchemaMixin),
            # oarepo-model leaves drafts on RDM's shared "records-drafts" queue, whose consumer resolves ids
            # against RDM's draft table, so a bulk reindex (`run.sh index rebuild`) dropped every method draft
            PrependMixin(
                "RecordServiceConfig", type("DraftQueue", (), {"draft_indexer_queue_name": f"{code}_draft_indexer"})
            ),
            AddToList(
                "indexers_registry_list",
                (lambda ext: ext.records_service.draft_indexer, lambda _ext: f"{code}-drafts"),
            ),
            AddToList("record_service_components", FileMetadataComponent),
            AddToList("record_service_components", FreshInternalRelationsComponent),
            AddToList("record_service_components", CommunityDraftComponent),
            AddToList("record_service_components", DraftRequestsComponent),
            *facet_customizations(facets),
            *TEXT_SEARCH_CUSTOMIZATIONS,
            *SYNTHETIC_METADATA_CUSTOMIZATIONS,
            # as in mbdb-app-rdm-12 (all its models had 3000); the default 1000 refuses larger records
            SetIndexTotalFieldsLimit(3000),
            AddMetadataExport(
                code="datacite",
                name=_("Datacite export"),
                mimetype="application/vnd.datacite.datacite+json",
                serializer=DataCiteJSONSerializer(),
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
        configuration={"ui_blueprint_name": f"{code}_ui"},
    )
