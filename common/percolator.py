"""The OAI-PMH percolator index of oarepo-rdm, which merges the mappings of all models into one index."""

from oarepo_rdm.oai.percolator import _create_default_percolator_mapping

DEFAULT_TOTAL_FIELDS_LIMIT = 1000


def _total_fields_limit(index: dict) -> int:
    settings = index.get("settings", {}).get("index", {})
    return int(settings.get("mapping", {}).get("total_fields", {}).get("limit", DEFAULT_TOTAL_FIELDS_LIMIT))


def percolator_mapping(mappings: dict[str, dict]) -> dict:
    """oarepo-rdm's merged mapping, with room for the fields of all the merged indices.

    oarepo-rdm keeps only the analyzers of the merged indices, so the percolator index would fall
    back to OpenSearch's limit of 1000 fields, which MST and BLI together exceed.
    """
    mapping = _create_default_percolator_mapping(mappings)
    mapping["settings"]["index.mapping.total_fields.limit"] = sum(map(_total_fields_limit, mappings.values()))
    return mapping
