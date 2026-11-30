import { RDMDepositFileApiClient } from "@js/invenio_rdm_records/src/deposit/api/DepositApiClient";
import { toPayload } from "./fileMetadata";

// The files added in the modal, by file name: { metadata, size }. Outside of
// React: the API client reads the details when the upload of a file starts,
// the files table the size to show how much has been sent.
export const pendingUploads = new Map();

// Sends the details together with the file.
export class MstFileApiClient extends RDMDepositFileApiClient {
  initializeFileUpload(url, filename, transferOptions = {}) {
    // the add modal checked the details; the server refuses incomplete ones
    const metadata = pendingUploads.get(filename.normalize())?.metadata ?? {};
    const {
      fileSize = 0,
      type = this.defaultTransferType,
      ...opts
    } = transferOptions;
    return this.axiosWithConfig.post(
      url,
      [
        {
          key: filename,
          size: fileSize,
          transfer: { type, ...opts },
          metadata: toPayload(metadata),
        },
      ],
      {}
    );
  }
}
