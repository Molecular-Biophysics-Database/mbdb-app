import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  FieldRow,
  ModalArrayField,
  Protocol,
  SelectField,
  StringTableField,
  TextField,
  ToggleFieldGroup,
} from "@js/mbdb/forms";
import { PLATES_PATH, WELLS } from "./constants";

// optional supplier of a plate or a sensor
export const SupplierFields = ({ fieldPath }) => (
  <ToggleFieldGroup fieldPath={fieldPath}>
    <FieldRow widths="equal">
      <TextField fieldPath={`${fieldPath}.name`} />
      <TextField fieldPath={`${fieldPath}.catalog_number`} />
    </FieldRow>
    <StringTableField
      fieldPath={`${fieldPath}.further_information`}
      columnLabel="Further information"
      addButtonLabel="Add information"
    />
  </ToggleFieldGroup>
);
SupplierFields.propTypes = { fieldPath: PropTypes.string.isRequired };

const PlateForm = ({ fieldPath }) => {
  const modification = `${fieldPath}.surface_modification`;
  return (
    <>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.name`} />
        <SelectField fieldPath={`${fieldPath}.wells`} options={WELLS} />
      </FieldRow>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.type`} />
        <TextField fieldPath={`${fieldPath}.sealing`} />
      </FieldRow>
      <SupplierFields fieldPath={`${fieldPath}.supplier`} />
      <ToggleFieldGroup fieldPath={modification}>
        <TextField fieldPath={`${modification}.type`} />
        <Protocol fieldPath={`${modification}.protocol`} minItems={1} />
      </ToggleFieldGroup>
    </>
  );
};
PlateForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const PlatesSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={PLATES_PATH}
      minItems={1}
      withIds
      navTitle="Plates"
      itemLabel={(v) => v?.name || "New plate"}
      newItemOptions={[{ label: "plate", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        { label: "Wells", value: (v) => v?.wells ?? "" },
        { label: "Type", value: (v) => v?.type ?? "" },
      ]}
      detailProps={{ exclude: ["id", "name"] }}
      crumbNoun="plate"
      renderForm={(itemPath) => <PlateForm fieldPath={itemPath} />}
    />
  );
};

export const PlatesSection = {
  key: "plates",
  label: "Plates",
  component: PlatesSectionComponent,
  includesPaths: [PLATES_PATH],
};
