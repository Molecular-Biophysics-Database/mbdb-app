"""Keep the internal-relation lookup in step with the data a save sets."""

from invenio_records_resources.services.records.components import ServiceComponent


class FreshInternalRelationsComponent(ServiceComponent):
    """Drop the record's cached internal-relation lookup once the new data is in.

    oarepo_runtime caches the lookup (which entity, environment, … ids the
    record has) on the record object the first time it is read. When that
    happens before a save replaces the metadata, the commit validates the
    relations against the old ids: a save that adds an entity of interest and
    refers to it (e.g. as a ligand) fails with "Invalid value <new id>".
    Listed after the metadata component, so the next lookup is built from the
    saved data.
    """

    def _reset(self, record):
        getattr(record, "_obj_cache", {}).pop("internal_relations", None)

    def create(self, identity, data=None, record=None, **kwargs):
        self._reset(record)

    def update_draft(self, identity, data=None, record=None, **kwargs):
        self._reset(record)
