import React from "react";
import { getIn, useFormikContext } from "formik";
import {
  DiscriminatorField,
  FieldRow,
  Protocol,
  TextField,
  ValueUnitField,
} from "@js/mbdb/forms";
import { SupplierFields } from "@js/bli/forms/sections/Plates";
import { FLOWRATE_UNITS, MODES, MODE_PATH } from "./constants";

// Flow or static: the type decides which fields follow (a polymorphic MP_mode).
const ModeSectionComponent = () => {
  const { values } = useFormikContext();
  const type = getIn(values, `${MODE_PATH}.type`);
  const carrier = `${MODE_PATH}.sample_carrier`;
  return (
    <>
      <DiscriminatorField
        objectPath={MODE_PATH}
        field="type"
        options={MODES}
        keep={[]}
        required
      />
      {type === "Flow" && (
        <>
          <TextField fieldPath={`${MODE_PATH}.flow_cell`} />
          <FieldRow widths="equal">
            <ValueUnitField
              fieldPath={`${MODE_PATH}.sample_flowrate`}
              units={FLOWRATE_UNITS}
            />
            <ValueUnitField
              fieldPath={`${MODE_PATH}.buffer_flowrate`}
              units={FLOWRATE_UNITS}
            />
          </FieldRow>
        </>
      )}
      {type === "Static" && (
        <>
          <FieldRow widths="equal">
            <TextField fieldPath={`${carrier}.surface_modification`} />
            <TextField fieldPath={`${carrier}.material`} />
          </FieldRow>
          <SupplierFields fieldPath={`${carrier}.supplier`} />
          <Protocol fieldPath={`${carrier}.cleaning_protocol`} />
        </>
      )}
    </>
  );
};

export const ModeSection = {
  key: "mode",
  label: "Mode",
  component: ModeSectionComponent,
  includesPaths: [MODE_PATH],
};
