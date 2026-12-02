"""File metadata schema (models/mst/files.py, used by MST and BLI); no services needed."""

from types import SimpleNamespace

from models.mst.files import MstFileMetadataSchema, file_metadata_error

METADATA = {
    "content_type": "Binary",
    "context": "Derived measurement data",
    "originates_from": "User",
    "creation_date": "2026-12-03",
    "processing_steps": [{"name": "export", "description": "exported to xlsx"}],
}


def test_metadata_written_by_invenio_processors_is_accepted():
    # Invenio's zip processor adds zip_toc_position after the upload, the image one width/height
    assert MstFileMetadataSchema().validate({**METADATA, "zip_toc_position": 59473365}) == {}
    assert MstFileMetadataSchema().validate({**METADATA, "width": 10, "height": 20}) == {}


def test_unknown_metadata_is_refused():
    assert "other" in MstFileMetadataSchema().validate({**METADATA, "other": 1})


class _Files(dict):
    enabled = True


def _record(enabled, **files):
    record_files = _Files({key: SimpleNamespace(metadata=metadata) for key, metadata in files.items()})
    record_files.enabled = enabled
    return SimpleNamespace(files=record_files)


def test_metadata_only_record_is_refused():
    assert "metadata-only" in file_metadata_error(_record(False))
    assert file_metadata_error(_record(True, **{"a.csv": METADATA})) is None
    assert "a.csv" in file_metadata_error(_record(True, **{"a.csv": {}}))


def test_processing_steps_are_optional():
    metadata = {key: value for key, value in METADATA.items() if key != "processing_steps"}
    assert MstFileMetadataSchema().validate(metadata) == {}
    assert MstFileMetadataSchema().validate({**METADATA, "processing_steps": []}) == {}


def test_a_processing_step_needs_name_and_description():
    errors = MstFileMetadataSchema().validate({**METADATA, "processing_steps": [{"name": "export"}]})
    assert "description" in errors["processing_steps"][0]
