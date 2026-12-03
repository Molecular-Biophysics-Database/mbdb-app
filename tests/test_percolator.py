"""The OAI-PMH percolator index has room for the fields of all models; no services needed."""

from common.percolator import percolator_mapping


def _index(field, limit=None):
    settings = {"index": {"mapping": {"total_fields": {"limit": str(limit)}}}} if limit else {"index": {}}
    return {"aliases": {}, "mappings": {"properties": {field: {"type": "keyword"}}}, "settings": settings}


def test_limit_is_the_sum_of_the_merged_indices():
    mapping = percolator_mapping({"mst": _index("a"), "bli": _index("b", 3000)})
    assert mapping["settings"]["index.mapping.total_fields.limit"] == 4000
    assert set(mapping["mappings"]["properties"]) == {"a", "b"}
