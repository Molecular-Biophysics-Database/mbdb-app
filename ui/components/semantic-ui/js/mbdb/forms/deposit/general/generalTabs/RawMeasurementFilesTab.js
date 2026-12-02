import React, { forwardRef, useImperativeHandle, useEffect, useState } from "react";
import FormWrapper from "../../buildingBlocks/FormWrapper";
import ArrayFieldCopyPaste from "../../buildingBlocks/ArrayFieldCopyPaste";
import RawMeasurementFile from "../rawMeasurementFiles/RawMeasurementFile";
import { useFormikContext, getIn } from "formik";
import _isEqual from "lodash/isEqual";
import Spinner from "../../buildingBlocks/Spinner";
import UseDefault from "@mbdb_deposit/buildingBlocks/UseDefault";

// There are completely separate end points for submitting record's metadata and for submitting files
// therefore it will not be possible to just send file related things as part of record's metadata
// my advice is to treat the files section as a separate form, with its own formik provider, that will
// hold the information about the files and their metadata. Then when you wish to save
// (both record's metadata and its files), you can call save() (note that save must be taken from top formik provider)
// and you can also call submitFiles function right after that will save the files

function remapFileErrors(errors, index) {
  return errors.map((error) => typeof error === "string"
    ? { field: `files.${index}.key`, messages: [error] }
    : ({
    ...error,
    field: error.field?.startsWith("0.")
      ? error.field.replace(/^0\./, `${index}.`)
      : error.field,
  }));
}

const MULTIPART_LIMIT = 20 * 1024 * 1024;
const MIN_PART_SIZE = 10 * 1024 * 1024;
// S3 allows at most 10 000 parts per upload; stay under it so files over ~100 GB still work.
const MAX_PARTS = 9000;
// browsers open at most 6 connections per host over HTTP/1.1
const PART_UPLOAD_CONCURRENCY = 6;
const PUT_RETRIES = 3;

function partSizeFor(size) {
  return Math.max(MIN_PART_SIZE, Math.ceil(size / MAX_PARTS));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// fetch() has no upload progress events, so content PUTs go through XHR.
function putWithProgress(url, body, onProgress) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () =>
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        statusText: xhr.statusText,
      });
    xhr.onerror = () => resolve({ ok: false, status: 0, statusText: "Network error" });
    xhr.send(body);
  });
}

// one flaky request should not throw away an upload: retry network errors, 5xx, 408 and 429
async function putWithRetry(url, body, onProgress) {
  for (let attempt = 1; ; attempt++) {
    onProgress(0);
    const resp = await putWithProgress(url, body, onProgress);
    const retryable = resp.status === 0 || resp.status >= 500 || [408, 429].includes(resp.status);
    if (resp.ok || !retryable || attempt === PUT_RETRIES) return resp;
    await sleep(1000 * 2 ** attempt);
  }
}

// Which local file a pending multipart upload belongs to, so a later save (even after a reload)
// resumes it only with the very same file. Kept in localStorage, keyed by the file entry URL.
const resumeKey = (entry) => `mbdb-upload:${entry.links?.self}`;
const fingerprint = (browserFile) => `${browserFile.size}:${browserFile.lastModified}`;

function rememberUpload(entry, browserFile) {
  try {
    localStorage.setItem(resumeKey(entry), fingerprint(browserFile));
  } catch (e) {} // storage unavailable (private mode): the upload just cannot be resumed
}

function forgetUpload(entry) {
  try {
    localStorage.removeItem(resumeKey(entry));
  } catch (e) {}
}

function canResume(entry, browserFile) {
  let saved = null;
  try {
    saved = localStorage.getItem(resumeKey(entry));
  } catch (e) {}
  return (
    entry.transfer?.type === "M" &&
    entry.links?.parts?.length > 0 &&
    entry.size === browserFile.size &&
    saved === fingerprint(browserFile)
  );
}

function partRange(partNumber, partSize, fileSize) {
  const start = (partNumber - 1) * partSize;
  return [start, Math.min(start + partSize, fileSize)];
}

async function uploadPart(partLink, browserFile, fileName, partSize, onProgress) {
  const partNumber = partLink.part;
  const [start, end] = partRange(partNumber, partSize, browserFile.size);
  const partResp = await putWithRetry(partLink.url, browserFile.slice(start, end), onProgress);

  if (!partResp.ok) {
    const error = new Error(
      `Failed to upload part ${partNumber} of file "${fileName}": ${partResp.statusText}`
    );
    error.status = partResp.status;
    throw error;
  }
}

// Uploads parts of a single file concurrently (bounded pool), instead of one at a time,
// since sequential PUTs left most of the upload time waiting on round-trips rather than transferring data.
async function uploadPartsConcurrently(partLinks, browserFile, fileName, partSize, onProgress) {
  // parts S3 already has (from an interrupted earlier attempt) are skipped but count as sent
  const queue = partLinks.filter((p) => !p.uploaded);
  let firstError = null;
  const loadedPerPart = {};
  for (const p of partLinks.filter((p) => p.uploaded)) {
    const [start, end] = partRange(p.part, partSize, browserFile.size);
    loadedPerPart[p.part] = end - start;
  }
  const reportPart = (part) => (loaded) => {
    loadedPerPart[part] = loaded;
    onProgress(Object.values(loadedPerPart).reduce((a, b) => a + b, 0));
  };

  async function worker() {
    while (queue.length && !firstError) {
      const partLink = queue.shift();
      try {
        await uploadPart(partLink, browserFile, fileName, partSize, reportPart(partLink.part));
      } catch (error) {
        if (!firstError) firstError = error;
      }
    }
  }

  const workerCount = Math.min(PART_UPLOAD_CONCURRENCY, queue.length);
  await Promise.all(Array.from({ length: workerCount }, worker));

  return firstError;
}

// pendingEntry: an interrupted multipart upload of this same file to resume instead of starting over
async function SubmitFile(file, recordMetadata, setIsPending, onProgress, pendingEntry) {
  if (!file) return { code: 400, errors: ["No file selected."] };
  setIsPending(true);

  const fileName = file.name;

  const browserFile = file.fileContent;
  const useMultipart = browserFile.size > MULTIPART_LIMIT;
  const partSize = partSizeFor(browserFile.size);
  const parts = Math.ceil(browserFile.size / partSize);

  const payload = {
    key: file.key,
    metadata: file.metadata || {},
  };

  if (useMultipart) {
    payload.size = browserFile.size;
    payload.transfer = {
      type: "M",
      parts: parts,
      part_size: partSize,
    };
  }

  let fileObject = pendingEntry;
  if (!fileObject) {
    // Submit the file name
    let resp = await fetch(recordMetadata?.links?.files, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify([payload]),
    });

    const data = await resp.json().catch(() => null);

    if (!resp.ok) {
      setIsPending(false);
      return {
        code: resp.status,
        message: data?.message || `Failed to submit file "${file.name}"`,
        errors: data?.errors || [],
        raw: data,
      };
    }

    fileObject = data.entries.find((f) => f.key === file.key);
    if (useMultipart) rememberUpload(fileObject, browserFile);
  }

  try {
    if (pendingEntry && !_isEqual(file.metadata || {}, pendingEntry.metadata || {})) {
      await replaceMetadata({ ...file, links: pendingEntry.links });
    }
    return await uploadAndCommit(
      fileObject,
      browserFile,
      fileName,
      useMultipart,
      fileObject.transfer?.part_size || partSize,
      onProgress,
      setIsPending
    );
  } catch (e) {
    await discardPendingFile(fileObject);
    setIsPending(false);
    return { code: 500, errors: [`Upload of file "${fileName}" failed: ${e.message}`] };
  }
}

async function uploadAndCommit(fileObject, browserFile, fileName, useMultipart, partSize, onProgress, setIsPending) {
  let resp;
  // Upload the file content
  if (useMultipart) {
    const partLinks = fileObject.links?.parts;

    if (!partLinks || !partLinks.length) {
      await discardPendingFile(fileObject);
      setIsPending(false);
      return {
        code: 500,
        errors: [
          `Multipart upload was requested, but no part links were returned for "${fileName}".`,
        ],
      };
    }

    const partError = await uploadPartsConcurrently(
      partLinks,
      browserFile,
      fileName,
      partSize,
      onProgress
    );

    if (partError) {
      // keep the pending upload: the parts already sent stay in S3 and the next save resumes from them
      setIsPending(false);
      return {
        code: partError.status || 500,
        errors: [`${partError.message}. Save again to resume the upload.`],
      };
    }
  } else {
    resp = await putWithRetry(fileObject.links.content, browserFile, onProgress);

    if (!resp.ok) {
      await discardPendingFile(fileObject);
      setIsPending(false);
      return {
        code: resp.status,
        errors: [
          `Failed to upload content of file "${fileName}": ${resp.statusText}`,
        ],
      };
    }
  }

  // Commit the result
  resp = await fetch(fileObject.links.commit, {
    method: "POST",
  });

  if (!resp.ok) {
    await discardPendingFile(fileObject);
    setIsPending(false);
    return {
      code: resp.status,
      errors: [
        `Failed to commit uploaded file "${fileName}": ${resp.statusText}`,
      ],
    };
  }

  const res = await resp.json();
  forgetUpload(fileObject);

  setIsPending(false);

  // update the page to place values in inside the form case extraction took place
  // also serves signal to let the user know that file uploading has completed
  //setTimeout(() => {
  //  window.location.href = "/";
  //}, 1500); // 1.5 seconds delay
  //window.location.reload();
  return {
    code: resp.status,
    data: res,
  };
}

// An uncommitted entry points at a missing S3 object and breaks the files-archive download.
async function discardPendingFile(fileObject) {
  forgetUpload(fileObject);
  try {
    await deleteFile(fileObject);
  } catch (e) {
    console.error(`Failed to clean up pending file "${fileObject.key}":`, e);
  }
}

async function deleteFile(file) {
  const response = await fetch(file.links.self, {
    method: "DELETE",
  });

  if (!response.ok) {
    throw new Error(`Failed to delete file: ${response.statusText}`);
  }

  return response;
}

async function replaceMetadata(file) {
  const response = await fetch(file.links.self, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      metadata: file.metadata,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to replace file: ${response.statusText}`);
  }
  const res = await response.json();

  return res;
}

function percent({ loaded, total }) {
  return total ? Math.floor((loaded / total) * 100) : 100;
}

const RawMeasurementFilesTab = forwardRef(
  ({ name, save, recordMetadata, setFileUploadErrors }, ref) => {
    const { values, setFieldValue } = useFormikContext();
    const [isPending, setIsPending] = useState(false);
    // { fileName, current, count, loaded, total } while a file's content is being sent
    const [progress, setProgress] = useState(null);
    // summary shown after a save that uploaded files: { uploaded, failed }
    const [uploadSummary, setUploadSummary] = useState(null);

    UseDefault(name, [{ key: "" }]);
    const files = getIn(values, name);

    useEffect(() => {
      if (!progress) return;
      const warn = (e) => {
        e.preventDefault();
        e.returnValue = "";
      };
      window.addEventListener("beforeunload", warn);
      return () => window.removeEventListener("beforeunload", warn);
    }, [!!progress]);

    useEffect(() => {
      if (isPending) {
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = "";
      }

      return () => {
        document.body.style.overflow = "";
      };
    }, [isPending]);

    //console.log(ref);
    const submitFiles = async () => {
      setFileUploadErrors([]);
      setIsPending(false);
      setUploadSummary(null);

      const filesList = files;
      const filesStatus = [];
      const allErrors = [];

      // before submitting one fetch to fetch current status of files from the server
      const serverFilesState = await fetch(recordMetadata?.links?.files).then(
        (response) => response.json()
      );
      // Entries left half-uploaded (e.g. the page was closed mid-upload) break the files-archive download:
      // resume those the same local file was chosen for again, drop the rest.
      const serverEntries = serverFilesState?.entries || [];
      const resumable = {};
      for (const entry of serverEntries.filter((f) => f.status !== "completed")) {
        const local = filesList.find((f) => f?.key === entry.key && f.fileContent);
        if (local && canResume(entry, local.fileContent)) {
          resumable[entry.key] = entry;
        } else {
          await discardPendingFile(entry);
        }
      }
      serverFilesState.entries = serverEntries.filter((f) => f.status === "completed");
      const uploadedFilesKeys = serverFilesState.entries.map(
        (file) => file.key
      );
      const toUploadCount = filesList.filter(
        (f) => f?.key && f.fileContent && !uploadedFilesKeys.includes(f.key)
      ).length;
      let current = 0;
      let uploaded = 0;
      let failed = 0;

      // forEach was introduced before async await, so async await does not work very well
      // with it. Using for of instead
      for (const [index, file] of filesList.entries()) {
        // If file has no key it cannot be uploaded so pass
        if (!file?.key) {
          continue;
        }
        if (!uploadedFilesKeys.includes(file.key) && !file.fileContent) {
          // half-uploaded entry that was just dropped, and there is no local content to re-send
          allErrors.push(...remapFileErrors(
            [`File "${file.key}" was not uploaded completely and was removed. Please choose it again.`],
            index
          ));
          continue;
        }
        if (!uploadedFilesKeys.includes(file.key)) {
          // if file with such key does not exist on the server upload it and its metadata
          current += 1;
          const total = file.fileContent?.size || 0;
          const base = { fileName: file.key, current, count: toUploadCount, total };
          setProgress({ ...base, loaded: 0 });
          const response = await SubmitFile(
            file,
            recordMetadata,
            setIsPending,
            (loaded) => setProgress({ ...base, loaded: Math.min(loaded, total) }),
            resumable[file.key]
          );
          setProgress(null);

          if (response?.errors?.length) {
            failed += 1;
            allErrors.push(...remapFileErrors(response.errors, index));
            filesStatus.push(file);
            continue;
          }

          if (response?.data) {
            uploaded += 1;
            filesStatus.push(response.data);
          }
        } else if (
          // if file with such key exits, but it has different metadata than the one
          // on the server make put to replace the metadata
          uploadedFilesKeys.includes(file.key) &&
          !_isEqual(
            file.metadata,
            serverFilesState.entries.find((f) => f.key === file.key).metadata
          )
        ) {
          const modifiedFile = await replaceMetadata(file);
          filesStatus.push(modifiedFile);
        } else {
          // else just put the file object into the array
          filesStatus.push(file);
        }
      }
  
      setFileUploadErrors(allErrors);
      setFieldValue("files", filesStatus);
      if (uploaded || failed) setUploadSummary({ uploaded, failed });
    };
    //console.log(ref);
    useImperativeHandle(ref, () => ({
      submitFiles,
    }));

    const handleDeleteFile = async (file) => {
      try {
        const response = await deleteFile(file);
        if (response.status === 204) {
          const newFiles = values.files.filter((f) => f.key !== file.key);
          if (newFiles.length === 0) {
            setFieldValue("files", [{}]);
          } else {
            setFieldValue("files", newFiles);
          }
        }
      } catch (error) {
        console.error("Error deleting file:", error);
      }
    };

    return (
      <>
        {/* just for testing purposes 
          <Button
            primary
            style={{ backgroundColor: "#023850", color: "white" }}
            onClick={() => submitFiles()}
          >
            Submit files
          </Button>
        */}

        {isPending && (
          <div className="fixed inset-0 flex flex-col items-center justify-center bg-zinc-900 bg-opacity-50 z-[200]">
            <Spinner />
            {progress ? (
              <div className="mt-4 w-[28rem] max-w-[90vw] text-center text-white">
                <h2 className="text-white">
                  Uploading file {progress.current} of {progress.count}
                </h2>
                <div className="truncate mb-2">{progress.fileName}</div>
                <div
                  className="h-3 w-full rounded-full bg-white/30 overflow-hidden"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percent(progress)}
                >
                  <div
                    className="h-full bg-secondary transition-all"
                    style={{ width: `${percent(progress)}%` }}
                  />
                </div>
                <div className="mt-2">
                  {percent(progress)}% · {formatBytes(progress.loaded)} of{" "}
                  {formatBytes(progress.total)}
                  {progress.loaded >= progress.total && " · finishing…"}
                </div>
                <div className="mt-2 text-sm">Please do not close this page.</div>
              </div>
            ) : (
              <h2 className="text-primary mt-4">Saving metadata and files..</h2>
            )}
          </div>
        )}

        {uploadSummary && (
          <div
            role="status"
            className={`mb-3 w-fit p-3 rounded-normal text-white ${
              uploadSummary.failed ? "bg-accent" : "bg-green-700"
            }`}
          >
            {uploadSummary.uploaded > 0 &&
              `✓ ${uploadSummary.uploaded} file(s) uploaded completely. `}
            {uploadSummary.failed > 0 &&
              `${uploadSummary.failed} file(s) failed to upload, see the errors and save again.`}
          </div>
        )}

        <div className="mb-3 w-fit">
          <FormWrapper>
            Information about the file(s) containing the raw data. Maximum number of uploaded files is 255.
          </FormWrapper>
        </div>
        <div>
          <ArrayFieldCopyPaste
            name={name}
            label="Raw measurement file"
            required
            method="file"
            initialValue={{ key: "" }}
            tooltip="List of file(s) containing the raw measurements"
            renderChild={({ arrayName, index, item: file }) => (
              <FormWrapper
                headline={`Raw measurement file ${index + 1}`}
                tooltip="List of file(s) containing the raw measurements"
                name={`${name}.enabled`}
              >
                <RawMeasurementFile
                  file={file}
                  key={index}
                  name={`${arrayName}.${index}`}
                  index={index}
                  save={save}
                  onDeleteFile={handleDeleteFile}
                />
              </FormWrapper>
            )}
          />
        </div>
      </>
    );
  }
);

export default RawMeasurementFilesTab;
