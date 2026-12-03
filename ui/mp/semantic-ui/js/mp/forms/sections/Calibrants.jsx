import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  FieldRow,
  ModalArrayField,
  ModificationTable,
  MolecularWeight,
  SelectField,
  Size,
  StringTableField,
  TextField,
} from "@js/mbdb/forms";
import { CALIBRANTS_PATH, CALIBRANT_TYPES } from "./constants";

const CalibrantForm = ({ fieldPath }) => (
  <>
    <FieldRow widths="equal">
      <TextField fieldPath={`${fieldPath}.name`} />
      <SelectField fieldPath={`${fieldPath}.type`} options={CALIBRANT_TYPES} />
    </FieldRow>
    <MolecularWeight fieldPath={`${fieldPath}.molecular_weight`} />
    <Size fieldPath={`${fieldPath}.size`} />
    <ModificationTable fieldPath={`${fieldPath}.modifications`} />
    <StringTableField
      fieldPath={`${fieldPath}.additional_specifications`}
      columnLabel="Specification"
      addButtonLabel="Add specification"
    />
  </>
);
CalibrantForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const weight = (v) =>
  v?.molecular_weight?.value != null
    ? `${v.molecular_weight.value} ${v.molecular_weight.unit ?? ""}`.trim()
    : "";

const CalibrantsSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={CALIBRANTS_PATH}
      minItems={1}
      itemLabel={(v) => v?.name || "New calibrant"}
      newItemOptions={[{ label: "calibrant", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        { label: "Type", value: (v) => v?.type ?? "" },
        { label: "Molecular weight", value: weight },
      ]}
      detailProps={{ exclude: ["name"] }}
      crumbNoun="calibrant"
      renderForm={(itemPath) => <CalibrantForm fieldPath={itemPath} />}
    />
  );
};

export const CalibrantsSection = {
  key: "calibrants",
  label: "Calibrants",
  component: CalibrantsSectionComponent,
  includesPaths: [CALIBRANTS_PATH],
};
