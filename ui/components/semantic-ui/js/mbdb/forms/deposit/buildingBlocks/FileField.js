import React from "react";
import Tooltip from "@material-ui/core/Tooltip";
import { Typography } from "@material-ui/core";
import { useFormikContext, useField } from "formik";
import { useConfirmationModal, ConfirmationModal } from "@js/oarepo_ui";

function FileField({
  name,
  fieldName,
  tooltip,
  required,
  index,
  save,
  onDeleteFile,
  file,
}) {
  const nameCustomField =
    fieldName !== undefined ? `${name}.${fieldName}` : `${name}`;
  const [meta] = useField(nameCustomField);
  const { values, setFieldValue } = useFormikContext();
  const { isOpen: isModalOpen, close: closeModal, open: openModal } = useConfirmationModal();
  //console.log(index);
  //const handleOnClick = () => {
  //  console.log(values.id, "I doesnt exist");
  //  if (!values.id) {
  //    save({ saveWithoutDisplayingValidationErrors: true });
  //  }
  //};

  const handleChange = (e) => {
    let file = e.target.files[0];
    if (file) {
      setFieldValue(`${name}.fileContent`, file);
      setFieldValue(`${name}.${fieldName}`, file.name);
    }
  };

  const handleClear = async () => {
    if (file.file_id) {
      try {
        await onDeleteFile(file);
      } catch (error) {
        console.error("Error deleting file:", error);
      }
    } else {
      const newFiles = values.files.filter((f) => f.key !== file.key);
      if (newFiles.length === 0) {
        setFieldValue("files", [{}]);
      } else {
        setFieldValue("files", newFiles);
      }
    }
  };

  return (
    <div className="flex">
      <div>
        {file?.key ? (
          <>
            <div className="flex items-center">
              <span className="rounded-normal font-JostMedium bg-dark text-white p-3 text-16px">
                {file?.key}
              </span>
              <ConfirmationModal
                header="Remove file?"
                content={`Do you really want to remove "${file.key}"?${
                  file.file_id ? " The uploaded file will be deleted from the draft." : ""
                }`}
                isOpen={isModalOpen}
                close={closeModal}
                trigger={
                  <button
                    type="button"
                    className="ml-2 p-3 bg-accent font-JostMedium text-white rounded-normal"
                    onClick={openModal}
                  >
                    Remove file
                  </button>
                }
                actions={
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={closeModal}
                      className="flex justify-center w-[120px] py-3 text-20px bg-dark rounded-normal text-white hover:bg-secondary hover:text-dark transition-all"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        closeModal();
                        handleClear();
                      }}
                      className="flex justify-center w-[120px] py-3 text-20px bg-accent rounded-normal text-white transition-all"
                    >
                      Remove
                    </button>
                  </div>
                }
              />
            </div>
            <div className="mt-2">
              {file?.status === "completed" ? (
                <span className="text-green-700 font-JostMedium">✓ Uploaded</span>
              ) : file?.file_id && file?.fileContent ? (
                <span className="text-dark">File selected, the upload will resume when you save</span>
              ) : file?.file_id ? (
                <div className="flex items-center">
                  <span className="text-accent font-JostMedium">
                    Upload incomplete. Choose the same file again to resume it when you save.
                  </span>
                  <label
                    htmlFor={`${name}.file-resume`}
                    className="ml-2 rounded-normal font-JostMedium bg-dark text-white p-2 cursor-pointer"
                  >
                    Choose file again
                  </label>
                  <input
                    id={`${name}.file-resume`}
                    type="file"
                    className="hidden"
                    onChange={handleChange}
                  />
                </div>
              ) : (
                <span className="text-dark">Not uploaded yet, it will upload when you save</span>
              )}
            </div>
          </>
        ) : (
          <div className="flex">
            <label
              htmlFor={`${name}.file-upload`}
              className="rounded-normal font-JostMedium bg-dark text-white p-3 text-16px cursor-pointer"
            >
              Choose file
            </label>
            <input
              // very important must not hard code an id for element in an array. There must
              // not be duplicate ids in the DOM, it causes weird bugs
              id={`${name}.file-upload`}
              type="file"
              className="hidden"
              onChange={(e) => handleChange(e, index)}
              //onClick={handleOnClick}
              size="small"
              error={meta.touched && !!meta.error}
            />
          </div>
        )}
      </div>
      {required && (
        <div className="text-accent ml-1">
          <Tooltip
            title={
              <Typography style={{ color: "white", fontSize: 13 }}>
                This field is required and cannot be left blank or unset
              </Typography>
            }
            arrow
          >
            <span>*</span>
          </Tooltip>
        </div>
      )}
      {tooltip && (
        <div className="ml-1 -mt-1">
          <Tooltip
            title={
              <Typography style={{ color: "white", fontSize: 13 }}>
                {tooltip}
              </Typography>
            }
            arrow
          >
            <span>?</span>
          </Tooltip>
        </div>
      )}
    </div>
  );
}

export default FileField;
