"""Metadata of uploaded files.

As in mbdb-app-rdm-12, the option values are capitalized (unlike
models/files.yaml). The deposit form learns which fields are required from
MstFileMetadataSchema through FileMetadataFormComponent.
"""

from __future__ import annotations

import marshmallow as ma
from invenio_i18n import gettext as _
from invenio_rdm_records.services.schemas.files import FileSchema as RDMFileSchema
from invenio_rdm_records.services.schemas.files import FilesSchema as RDMFilesSchema
from invenio_records_resources.services.files.components import FileServiceComponent
from invenio_records_resources.services.files.schema import FileSchema
from invenio_records_resources.services.uow import RecordIndexOp
from invenio_records_resources.services.records.components import ServiceComponent
from oarepo_ui.resources.components import UIResourceComponent
from marshmallow import fields as ma_fields
from marshmallow.validate import OneOf
from marshmallow_utils.fields import NestedAttribute, SanitizedUnicode
from oarepo_runtime import current_runtime


def _not_blank(value):
    if not value.strip():
        raise ma.ValidationError("Missing data for required field.")


class ProcessingStepSchema(ma.Schema):
    class Meta:
        unknown = ma.RAISE

    name = ma_fields.String(required=True, validate=_not_blank)
    description = ma_fields.String(required=True, validate=_not_blank)
    software_name = ma_fields.String()
    software_version = ma_fields.String()
    link_to_source_code = ma_fields.String()


class MstFileMetadataSchema(ma.Schema):
    class Meta:
        unknown = ma.RAISE

    content_type = ma_fields.String(required=True, validate=OneOf(["Text", "Binary", "Text and binary"]))
    context = ma_fields.String(
        required=True,
        validate=OneOf(["Raw measurement data", "Derived measurement data", "Quality control report"]),
    )
    originates_from = ma_fields.String(required=True, validate=OneOf(["Instrument software", "User", "MBDB"]))
    creation_date = ma_fields.String(required=True)
    description = ma_fields.String()
    recommended_software = ma_fields.String()
    # optional; each step given needs its name and description
    processing_steps = ma_fields.List(ma_fields.Nested(ProcessingStepSchema))
    # written by Invenio's image and zip processors, sent back by the form unchanged
    width = ma_fields.Integer()
    height = ma_fields.Integer()
    zip_toc_position = ma_fields.Integer()

    @ma.validates("creation_date")
    def _validate_creation_date(self, value, **kwargs):
        ma_fields.Date(format="%Y-%m-%d").deserialize(value)


def required_file_fields():
    """The required fields of a file's metadata, for the deposit form."""
    return [name for name, field in MstFileMetadataSchema().fields.items() if field.required]


class FileMetadataFormComponent(UIResourceComponent):
    """Tell the deposit form which file details are required (stars, completeness)."""

    def form_config(self, *, form_config, **kwargs):
        form_config["file_required_fields"] = required_file_fields()


class MstFileSchema(FileSchema):
    # sent by the deposit form together with the file
    metadata = ma_fields.Nested(MstFileMetadataSchema, required=True)


class _RecordFileSchema(RDMFileSchema):
    # RDM's keeps only width, height, page...: the user's context, description... were missing from the record
    metadata = ma_fields.Dict()


class _RecordFilesSchema(RDMFilesSchema):
    entries = ma_fields.Dict(keys=SanitizedUnicode(), values=NestedAttribute(_RecordFileSchema), dump_only=True)


class RecordFilesSchemaMixin(ma.Schema):
    """`files.entries` of the serialized record (API, JSON export) with all of each file's metadata."""

    files = NestedAttribute(_RecordFilesSchema)


class ReindexOnFileChangeComponent(FileServiceComponent):
    """Reindex the record when a file is added or removed, so its indexed files.count (models.facets
    FilesCountDumperExt, the "Files" facet) does not wait for the next save of the draft."""

    def _reindex(self, record):
        indexer = current_runtime.get_record_service_for_record(record).indexer
        self.uow.register(RecordIndexOp(record, indexer=indexer, index_refresh=True))

    def commit_file(self, identity, id_, file_key, record, **kwargs):
        self._reindex(record)

    def delete_file(self, identity, id_, file_key, record, deleted_file, **kwargs):
        self._reindex(record)


class MstFileServiceConfigMixin:
    file_schema = MstFileSchema

    @property
    def components(self):
        return [*super().components, ReindexOnFileChangeComponent]


def file_metadata_error(record):
    """Return an error message when the record has files turned off or a file with incomplete metadata, None otherwise."""
    # MBDB records always carry their data files: no metadata-only records
    if not record.files.enabled:
        return _("A record must have files, metadata-only records are not allowed.")
    schema = MstFileMetadataSchema()
    keys = sorted(key for key, file in record.files.items() if schema.validate(file.metadata or {}))
    if not keys:
        return None
    return _("Required file details are missing or not valid: %(files)s", files=", ".join(keys))


class FileMetadataComponent(ServiceComponent):
    """Report incomplete file metadata when a draft is saved."""

    def update_draft(self, identity, data=None, record=None, errors=None, **kwargs):
        message = file_metadata_error(record)
        if message and errors is not None:
            errors.append({"field": "files.enabled", "messages": [message]})


class FileMetadataServiceMixin:
    """Refuse incomplete file metadata on submit and publish."""

    def _validate_draft(self, identity, draft, *args, **kwargs):
        super()._validate_draft(identity, draft, *args, **kwargs)
        message = file_metadata_error(draft)
        if message:
            raise ma.ValidationError(message, field_name="files.enabled")
