"""``metadata.title`` for code that expects the RDM field (e.g. the administration's Drafts list).

MBDB keeps the title under ``general_parameters.record_information``. oarepo-model's synthetic
metadata gives ``record.metadata["title"]`` on the server, but it is not serialized; the UI
JSON (``application/vnd.inveniordm.v1+json``) therefore gets it added here.
"""

from __future__ import annotations

from typing import Any

from oarepo_model.customizations import PrependMixin, SetSyntheticMetadata


def title(metadata: dict[str, Any]) -> str | None:
    return ((metadata.get("general_parameters") or {}).get("record_information") or {}).get("title")


SYNTHETIC_METADATA = {"title": title}


def with_synthetic_metadata(obj: dict[str, Any]) -> dict[str, Any]:
    """Copy of the serialized record with the synthetic fields in its metadata; stored values win."""
    metadata = obj.get("metadata")
    if not isinstance(metadata, dict):
        return obj
    synthetic = {key: fn(metadata) for key, fn in SYNTHETIC_METADATA.items() if key not in metadata}
    return {**obj, "metadata": {**{k: v for k, v in synthetic.items() if v is not None}, **metadata}}


class SyntheticMetadataUISchemaMixin:
    def dump(self, obj: Any, **kwargs: Any) -> Any:
        if isinstance(obj, dict):
            obj = with_synthetic_metadata(obj)
        return super().dump(obj, **kwargs)


SYNTHETIC_METADATA_CUSTOMIZATIONS = [
    SetSyntheticMetadata(**SYNTHETIC_METADATA),
    PrependMixin("RecordUISchema", SyntheticMetadataUISchemaMixin),
]
