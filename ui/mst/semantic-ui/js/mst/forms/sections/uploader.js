import Uppy from "@uppy/core";
import { RDMUppyUploaderPlugin } from "@js/invenio_rdm_records/src/deposit/fields/UppyUploader/RDMUppyUploaderPlugin";
import {
  deleteFile,
  finalizeUpload,
  initializeFileUpload,
  saveAndFetchDraft,
  setUploadProgress,
  uploadPart,
} from "@js/invenio_rdm_records/src/deposit/state/actions";

// Invenio's uploader without its dashboard: RDMUppyUploaderPlugin sends a big
// file in parts (multipart, straight to S3 when configured) and a small one
// in one request, and reports to the deposit form's Redux store like
// Invenio's own UppyUploader does. Not tied to React, so an upload goes on
// when the files tab is left. One Uppy per file: the plugin cancels all files
// of its Uppy when an upload completes, which would stop the other uploads.
//
// `dispatch` of the deposit form's store, `config` its form config, `draft`
// the Formik values (saved before the upload starts). Resolves to true when
// the file was uploaded; a failed file is removed from the draft by the plugin.
export const startUpload = async ({ dispatch, config, draft, file }) => {
  const uppy = new Uppy({ autoProceed: false }).use(RDMUppyUploaderPlugin, {
    limit: config.fileUploadConcurrency ?? 3,
    transferType: config.transfer_types,
    isTransferSupported: (type) =>
      (config.enabled_transfer_types ?? []).includes(type),
    // the same Redux actions Invenio's UppyUploader binds
    initializeFileUpload: (draftRecord, f) =>
      dispatch(initializeFileUpload(draftRecord, f)),
    finalizeUpload: (f) => dispatch(finalizeUpload(f.meta.links.commit, f)),
    saveAndFetchDraft: (d) => dispatch(saveAndFetchDraft(d)),
    setUploadProgress: (f, percent) => dispatch(setUploadProgress(f, percent)),
    uploadPart: (params) => dispatch(uploadPart(params)),
    abortUpload: (f) => dispatch(deleteFile(f)),
    checkPartIntegrity: true,
    draftRecord: draft,
  });
  try {
    uppy.addFile({
      name: file.name,
      type: file.type,
      data: file,
      source: "Local",
    });
    const result = await uppy.upload();
    return Boolean(result?.successful?.length);
  } catch {
    return false;
  } finally {
    uppy.close();
  }
};
