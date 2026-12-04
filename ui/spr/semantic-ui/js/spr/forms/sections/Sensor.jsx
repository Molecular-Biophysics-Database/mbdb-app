import React from "react";
import {
  ButtonGroupField,
  FieldGroup,
  FieldRow,
  SelectField,
  StringTableField,
  TextField,
} from "@js/mbdb/forms";
import { SENSOR_INITIALIZATIONS, SENSOR_PATH } from "./constants";

// SPR has one sensor (an object, not BLI's list); its supplier is required
const SensorSectionComponent = () => {
  const supplier = `${SENSOR_PATH}.supplier`;
  return (
    <>
      <FieldRow widths="equal">
        <TextField fieldPath={`${SENSOR_PATH}.id`} />
        <TextField fieldPath={`${SENSOR_PATH}.surface_properties`} />
      </FieldRow>
      <FieldRow widths="equal">
        <SelectField
          fieldPath={`${SENSOR_PATH}.sensor_initialization`}
          options={SENSOR_INITIALIZATIONS}
        />
        <ButtonGroupField
          fieldPath={`${SENSOR_PATH}.previously_used`}
          options={[
            { value: true, text: "Yes" },
            { value: false, text: "No" },
          ]}
        />
      </FieldRow>
      <FieldGroup fieldPath={supplier}>
        <FieldRow widths="equal">
          <TextField fieldPath={`${supplier}.name`} />
          <TextField fieldPath={`${supplier}.catalog_number`} />
        </FieldRow>
        <StringTableField
          fieldPath={`${supplier}.further_information`}
          columnLabel="Further information"
          addButtonLabel="Add information"
        />
      </FieldGroup>
    </>
  );
};

export const SensorSection = {
  key: "sensor",
  label: "Sensor",
  component: SensorSectionComponent,
  includesPaths: [SENSOR_PATH],
};
