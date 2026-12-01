import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  FieldRow,
  ModalArrayField,
  SelectField,
  TIME_UNITS,
  TextField,
  ValueUnitField,
} from "@js/mbdb/forms";
import { valueUnitText } from "@js/mbdb/forms/building-blocks/DetailView/values";
import {
  PROTOCOL_PATH,
  PROTOCOL_STEP_TYPES,
  SHAKING_SPEED_UNITS,
} from "./constants";

const ProtocolStepForm = ({ fieldPath }) => (
  <>
    <FieldRow widths="equal">
      <TextField fieldPath={`${fieldPath}.name`} />
      <SelectField
        fieldPath={`${fieldPath}.type`}
        options={PROTOCOL_STEP_TYPES}
      />
    </FieldRow>
    <FieldRow widths="equal">
      <ValueUnitField
        fieldPath={`${fieldPath}.start_time`}
        units={TIME_UNITS}
        defaultUnit="seconds"
      />
      <ValueUnitField
        fieldPath={`${fieldPath}.time_length`}
        units={TIME_UNITS}
        defaultUnit="seconds"
      />
      <ValueUnitField
        fieldPath={`${fieldPath}.shaking_speed`}
        units={SHAKING_SPEED_UNITS}
        defaultUnit="RPM"
      />
    </FieldRow>
  </>
);
ProtocolStepForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const MeasurementProtocolSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={PROTOCOL_PATH}
      minItems={1}
      withIds
      itemLabel={(v) => v?.name || "New protocol step"}
      newItemOptions={[{ label: "protocol step", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        { label: "Type", value: (v) => v?.type ?? "" },
        { label: "Start time", value: (v) => valueUnitText(v?.start_time) },
        { label: "Time length", value: (v) => valueUnitText(v?.time_length) },
      ]}
      detailProps={{ exclude: ["id", "name"] }}
      crumbNoun="protocol step"
      renderForm={(itemPath) => <ProtocolStepForm fieldPath={itemPath} />}
    />
  );
};

export const MeasurementProtocolSection = {
  key: "measurement-protocol",
  label: "Measurement protocol",
  component: MeasurementProtocolSectionComponent,
  includesPaths: [PROTOCOL_PATH],
};
