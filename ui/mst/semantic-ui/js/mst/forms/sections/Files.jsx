import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Formik, useFormikContext } from "formik";
import { useDispatch, useSelector } from "react-redux";
import { useQuery } from "@tanstack/react-query";
import {
  FormConfigProvider,
  computeFilesSectionCompletion,
  useFormConfig,
} from "@js/oarepo_ui/forms";
import { httpApplicationJson } from "@js/oarepo_ui/util";
import {
  deleteFile,
  importParentFiles,
} from "@js/invenio_rdm_records/src/deposit/state/actions";
import { humanReadableBytes } from "react-invenio-forms";
import {
  Button,
  Form,
  Icon,
  Label,
  Message,
  Progress,
  ReviewModeProvider,
  Table,
  useReviewMode,
} from "mbdb-semantic-ui-react";
import {
  DetailView,
  FieldRow,
  ModalArrayField,
  SelectField,
  SummaryItem,
  TextField,
} from "@js/mbdb/forms";
import { EditModal } from "@js/mbdb/forms/building-blocks/EditModal";
import { FILE_CONTENT_TYPES, FILE_CONTEXTS, FILE_ORIGINS } from "./constants";
import {
  PROCESSING_COLUMNS,
  PROCESSING_GROUPS,
  ProcessingStepForm,
} from "./DataAnalysis";
import {
  fileUiModel,
  isComplete,
  toFormikErrors,
  toPayload,
} from "./fileMetadata";
import { pendingUploads } from "./newFile";
import { startUpload } from "./uploader";

const FILE_GROUPS = [
  {
    title: "File",
    fields: [
      "creation_date",
      "originates_from",
      "context",
      "content_type",
      "description",
      "recommended_software",
    ],
  },
  {
    title: "Processing",
    fields: [
      {
        field: "processing_steps",
        itemColumns: PROCESSING_COLUMNS,
        itemGroups: PROCESSING_GROUPS,
      },
    ],
  },
];

const FileMetadataForm = () => (
  <>
    <FieldRow widths="equal">
      <TextField fieldPath="metadata.creation_date" type="date" />
      <SelectField
        fieldPath="metadata.originates_from"
        options={FILE_ORIGINS}
      />
    </FieldRow>
    <FieldRow widths="equal">
      <SelectField fieldPath="metadata.context" options={FILE_CONTEXTS} />
      <SelectField
        fieldPath="metadata.content_type"
        options={FILE_CONTENT_TYPES}
      />
    </FieldRow>
    <FieldRow widths="equal">
      <TextField fieldPath="metadata.description" />
      <TextField fieldPath="metadata.recommended_software" />
    </FieldRow>
    <ModalArrayField
      fieldPath="metadata.processing_steps"
      itemLabel={(v) => v?.name || "New processing step"}
      newItemOptions={[{ label: "processing step", value: {} }]}
      columns={PROCESSING_COLUMNS}
      detailGroups={PROCESSING_GROUPS}
      detailProps={{ exclude: ["name", "description"] }}
      crumbNoun="processing step"
      renderForm={(itemPath) => <ProcessingStepForm fieldPath={itemPath} />}
    />
  </>
);

// A file's details in a modal; saved to the file's own endpoint on Done.
// the required file details, from the server's file schema
const useRequiredFields = () =>
  useFormConfig().config.file_required_fields ?? [];

const EditFileModal = ({ file, onClose, onSaved }) => {
  const required = useRequiredFields();
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);
  return (
    <Formik
      initialValues={{ metadata: file.metadata ?? {} }}
      onSubmit={() => {}}
    >
      {({ values, setErrors }) => {
        const save = async () => {
          if (saving) return;
          if (!isComplete(values.metadata, required)) {
            setProblem("Fill in the required details (marked with *).");
            return;
          }
          setSaving(true);
          try {
            await httpApplicationJson.put(file.links.self, {
              metadata: toPayload(values.metadata),
            });
            onSaved();
            onClose();
          } catch (error) {
            setErrors(toFormikErrors(error.response?.data?.errors));
            setProblem("The file details could not be saved.");
            setSaving(false);
          }
        };
        return (
          <EditModal
            open
            header={`Edit ${file.key}`}
            onCancel={onClose}
            onDone={save}
            doneLabel={saving ? "Saving…" : "Save"}
          >
            <FileMetadataForm />
            {problem && (
              <Message negative visible>
                {problem}
              </Message>
            )}
          </EditModal>
        );
      }}
    </Formik>
  );
};
EditFileModal.propTypes = {
  file: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaved: PropTypes.func.isRequired,
};

// A new file and its details in a modal; the upload starts on Upload and its
// progress shows in the files table.
const AddFileModal = ({ draft, takenNames, onClose, onFailed }) => {
  const dispatch = useDispatch();
  const { config } = useFormConfig();
  const required = useRequiredFields();
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  return (
    <Formik initialValues={{ metadata: {} }} onSubmit={() => {}}>
      {({ values }) => {
        const upload = () => {
          if (!file) {
            setProblem("Choose a file.");
            return;
          }
          const name = file.name.normalize();
          if (takenNames.has(name)) {
            setProblem(`There already is a file named ${file.name}.`);
            return;
          }
          if (!isComplete(values.metadata, required)) {
            setProblem("Fill in the required details (marked with *).");
            return;
          }
          pendingUploads.set(name, {
            metadata: values.metadata,
            size: file.size,
          });
          // Invenio's uploader: in parts when the file is big
          startUpload({ dispatch, config, draft, file }).then(
            (uploaded) => uploaded || onFailed(file.name)
          );
          onClose();
        };
        return (
          <EditModal
            open
            header="Add a file"
            onCancel={onClose}
            onDone={upload}
            doneLabel="Upload"
          >
            <Form.Field required>
              <label htmlFor="mbdb-new-file">File</label>
              <input
                id="mbdb-new-file"
                type="file"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setProblem(null);
                }}
              />
            </Form.Field>
            <FileMetadataForm />
            {problem && (
              <Message negative visible>
                {problem}
              </Message>
            )}
          </EditModal>
        );
      }}
    </Formik>
  );
};
AddFileModal.propTypes = {
  draft: PropTypes.object.isRequired,
  takenNames: PropTypes.instanceOf(Set).isRequired,
  onClose: PropTypes.func.isRequired,
  onFailed: PropTypes.func.isRequired,
};

// How far a file's upload is, as in mbdb-app-rdm-12: a progress bar with the
// share and the bytes sent, then "finishing" while the server commits it.
const UploadProgress = ({ entry }) => {
  const { config } = useFormConfig();
  const size = (bytes) => humanReadableBytes(bytes, config.decimal_size_display);
  if (entry.status === "error")
    return (
      <Label basic color="red" size="mini">
        Upload failed
      </Label>
    );
  if (entry.status === "finished") return "Loading…";
  const total = pendingUploads.get(entry.name.normalize())?.size;
  // a pending file the page did not start (an earlier visit) never finishes
  if (!total) return "Upload not finished";
  const percent = entry.progressPercentage ?? 0;
  return (
    <>
      <Progress
        percent={percent}
        size="tiny"
        color="blue"
        className="mbdb-upload-progress"
      />
      {`${percent} % · ${size((total * percent) / 100)} of ${size(total)}`}
      {percent >= 100 && " · finishing…"}
    </>
  );
};
UploadProgress.propTypes = { entry: PropTypes.object.isRequired };

// One row per file: uploaded ones with their details, the others with the
// state of their upload.
const FileRow = ({ entry, file, readOnly, onEdit }) => {
  const dispatch = useDispatch();
  const required = useRequiredFields();
  const { config } = useFormConfig();
  const remove = readOnly ? undefined : () => dispatch(deleteFile(entry));
  const sending =
    entry.status === "uploading" ||
    (entry.status === "pending" &&
      pendingUploads.has(entry.name.normalize()));
  if (entry.status !== "finished" || !file) {
    return (
      <Table.Row>
        <Table.Cell />
        <Table.Cell>{entry.name}</Table.Cell>
        <Table.Cell colSpan={3}>
          <UploadProgress entry={entry} />
        </Table.Cell>
        <Table.Cell collapsing textAlign="right">
          {remove && !sending && (
            <Button
              basic
              icon
              size="mini"
              type="button"
              aria-label={`Remove ${entry.name}`}
              onClick={remove}
            >
              <Icon name="close" />
            </Button>
          )}
        </Table.Cell>
      </Table.Row>
    );
  }
  return (
    // a Formik of its own: SummaryItem and DetailView read the values from it
    <Formik
      initialValues={{ metadata: file.metadata ?? {} }}
      enableReinitialize
      onSubmit={() => {}}
    >
      <SummaryItem
        fieldPath="metadata"
        itemName={file.key}
        cells={[
          () => (
            <>
              {file.key}{" "}
              <Label basic color="green" size="mini">
                <Icon name="check" />
                Uploaded
              </Label>{" "}
              {!isComplete(file.metadata, required) && (
                <Label basic color="red" size="mini">
                  Details missing
                </Label>
              )}
            </>
          ),
          (m) => m?.context,
          (m) => m?.description,
          () => humanReadableBytes(entry.size, config.decimal_size_display),
        ]}
        onEdit={() => onEdit(file)}
        onRemove={remove}
        detail={
          <DetailView
            fieldPath="metadata"
            groups={FILE_GROUPS}
            exclude={["width", "height", "zip_toc_position"]}
          />
        }
      />
    </Formik>
  );
};
FileRow.propTypes = {
  entry: PropTypes.object.isRequired,
  file: PropTypes.object,
  readOnly: PropTypes.bool.isRequired,
  onEdit: PropTypes.func.isRequired,
};

// The details of the uploaded files, refetched when a file is uploaded,
// deleted or imported (names repeat when a file is uploaded again, checksums
// tell them apart).
const useFileDetails = (entries) => {
  const filesUrl = useSelector((state) => state.deposit.record?.links?.files);
  const uploaded = Object.values(entries)
    .filter((f) => f.status === "finished")
    .map((f) => `${f.name}\n${f.checksum}`)
    .sort()
    .join("\n\n");
  const { data, isError, refetch } = useQuery(
    ["file-metadata", filesUrl, uploaded],
    async () => (await httpApplicationJson.get(filesUrl)).data.entries ?? [],
    {
      enabled: Boolean(filesUrl && uploaded),
      keepPreviousData: true,
      refetchOnWindowFocus: false,
    }
  );
  const byName = new Map(
    (data ?? []).filter((f) => f.file_id).map((f) => [f.key.normalize(), f])
  );
  return { byName, isError, refetch };
};

const FilesTable = ({ entries, readOnly }) => {
  const { byName, isError, refetch } = useFileDetails(entries);
  const [editing, setEditing] = useState(null);
  const rows = Object.values(entries);
  if (isError)
    return (
      <Message negative visible>
        The file details could not be loaded.{" "}
        <Button type="button" size="small" onClick={() => refetch()}>
          Try again
        </Button>
      </Message>
    );
  return (
    <>
      <Table compact>
        <Table.Header>
          <Table.Row>
            <Table.HeaderCell />
            <Table.HeaderCell>File</Table.HeaderCell>
            <Table.HeaderCell>Context</Table.HeaderCell>
            <Table.HeaderCell>Description</Table.HeaderCell>
            <Table.HeaderCell>Size</Table.HeaderCell>
            <Table.HeaderCell />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((entry) => (
            <FileRow
              key={entry.name}
              entry={entry}
              file={byName.get(entry.name.normalize())}
              readOnly={readOnly}
              onEdit={setEditing}
            />
          ))}
        </Table.Body>
      </Table>
      {editing && (
        <EditFileModal
          file={editing}
          onClose={() => setEditing(null)}
          onSaved={() => refetch()}
        />
      )}
    </>
  );
};
FilesTable.propTypes = {
  entries: PropTypes.object.isRequired,
  readOnly: PropTypes.bool.isRequired,
};

const FileDetailsProvider = ({ children }) => {
  const formConfig = useFormConfig();
  const { config } = formConfig;
  return (
    <FormConfigProvider
      value={{
        ...formConfig,
        config: {
          ...config,
          ui_model: fileUiModel(
            config.ui_model,
            config.file_required_fields ?? []
          ),
        },
      }}
    >
      {children}
    </FormConfigProvider>
  );
};
FileDetailsProvider.propTypes = { children: PropTypes.node };

const FilesSectionComponent = ({ record }) => {
  const review = useReviewMode();
  const { filesLocked, config } = useFormConfig();
  const { values: draft } = useFormikContext();
  const dispatch = useDispatch();
  const entries = useSelector((state) => state.files.entries) ?? {};
  const importing = useSelector((state) => state.files.isFileImportInProgress);
  const hasParentRecord = useSelector(
    (state) => state.deposit.record?.versions?.index > 1
  );
  const [adding, setAdding] = useState(false);
  // names of the files whose upload failed (the plugin removed them)
  const [failed, setFailed] = useState([]);
  const locked = Boolean(record?.is_published && filesLocked);
  const readOnly = review || locked;
  const count = Object.keys(entries).length;
  const maxFiles = config.quota?.maxFiles;
  const uploading = Object.values(entries).filter(
    (f) => f.status === "uploading" || f.status === "pending"
  ).length;

  // leaving the page would stop the uploads
  useEffect(() => {
    if (!uploading) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  return (
    <>
      <p>
        Information about the file(s) containing the raw data. Maximum number of
        uploaded files is {maxFiles}.
      </p>
      {uploading > 0 && (
        <Message info visible>
          {`Uploading ${uploading} ${uploading === 1 ? "file" : "files"}. `}
          Please do not close this page until the upload finishes.
        </Message>
      )}
      {failed.length > 0 && (
        <Message negative visible onDismiss={() => setFailed([])}>
          {`The upload of ${failed.join(", ")} failed. Please add ${
            failed.length === 1 ? "it" : "them"
          } again.`}
        </Message>
      )}
      {locked && !review && (
        <Message info visible>
          The files of a published record cannot be changed.
        </Message>
      )}
      {count === 0 ? (
        <p className="mbdb-muted-text">No files uploaded</p>
      ) : (
        <FileDetailsProvider>
          {/* review mode hides Edit and Remove, a locked record shows the same */}
          <ReviewModeProvider review={readOnly}>
            <FilesTable entries={entries} readOnly={readOnly} />
          </ReviewModeProvider>
        </FileDetailsProvider>
      )}
      {!readOnly && (
        <>
          <Button
            type="button"
            icon
            labelPosition="left"
            size="small"
            disabled={count >= maxFiles}
            onClick={() => setAdding(true)}
          >
            <Icon name="add" />
            Add file
          </Button>
          {!record?.is_published && hasParentRecord && count === 0 && (
            <Button
              type="button"
              size="small"
              loading={importing}
              onClick={() => dispatch(importParentFiles())}
            >
              Import files from the previous version
            </Button>
          )}
          <span className="mbdb-muted-text">{`${count} of ${maxFiles} files`}</span>
        </>
      )}
      {adding && (
        <FileDetailsProvider>
          <AddFileModal
            draft={draft}
            takenNames={new Set(Object.keys(entries).map((n) => n.normalize()))}
            onClose={() => setAdding(false)}
            onFailed={(name) => setFailed((names) => [...names, name])}
          />
        </FileDetailsProvider>
      )}
    </>
  );
};
FilesSectionComponent.propTypes = { record: PropTypes.object };

export const FilesSection = {
  key: "files",
  label: "Raw measurement files",
  component: FilesSectionComponent,
  includesPaths: ["files.enabled"],
  // no metadata-only records: complete only with files
  sectionCompletion: ({ reduxState }) =>
    computeFilesSectionCompletion({ reduxState }),
};
