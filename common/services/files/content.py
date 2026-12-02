from invenio_files_rest import current_files_rest
from invenio_records_resources.services.files.components import (
    FileContentComponent as BaseFileContentComponent,
)
from invenio_records_resources.services.files.transfer.constants import (
    MULTIPART_TRANSFER_TYPE,
)
from invenio_records_resources.services.files.transfer.providers.multipart import (
    MultipartStorageExt,
)

from common.services.files.transfer import is_no_such_upload


class FileContentComponent(BaseFileContentComponent):
    """Lets a pending (not committed) multipart upload be deleted.

    Upstream MultipartTransfer.delete_file looks the file up on the record after
    FileService.delete_file already removed it, so the DELETE fails with KeyError (500)
    and the half-uploaded file can never be dropped. Abort the S3 upload from the
    deleted file record instead.
    """

    def delete_file(self, identity, id_, file_key, record, deleted_file):
        transfer = deleted_file.transfer
        if transfer.transfer_type == MULTIPART_TRANSFER_TYPE:
            storage = MultipartStorageExt(
                current_files_rest.storage_factory(fileinstance=deleted_file.file)
            )
            try:
                storage.multipart_abort_upload(**transfer["multipart_metadata"])
            except Exception as e:
                # a bucket lifecycle rule may have aborted it already; the entry must still go
                if not is_no_such_upload(e):
                    raise
            return
        super().delete_file(identity, id_, file_key, record, deleted_file)
