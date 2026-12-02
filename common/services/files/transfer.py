from botocore.exceptions import ClientError
from invenio_records_resources.services.files.transfer import MultipartTransfer


def is_no_such_upload(error):
    """S3 forgot the upload: aborted by a bucket lifecycle rule or already aborted."""
    return isinstance(error, ClientError) and error.response.get("Error", {}).get("Code") == "NoSuchUpload"


class ResumableMultipartTransfer(MultipartTransfer):
    """Marks each part link with whether S3 already has that part, so an interrupted upload can resume."""

    def expand_links(self, identity, self_url):
        links = super().expand_links(identity, self_url)
        storage = self._get_storage()
        if not hasattr(storage, "multipart_file"):  # not S3: no way to list parts
            return links
        metadata = self.multipart_metadata
        try:
            parts = storage.multipart_file(metadata["uploadId"]).get_parts(int(metadata["parts"]))
        except ClientError as e:
            if not is_no_such_upload(e):
                raise
            parts = []  # upload is gone; commit will fail and the client starts over
        uploaded = {p["PartNumber"] for p in parts}
        for link in links.get("parts", []):
            link["uploaded"] = link["part"] in uploaded
        return links
