import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  FieldGroup,
  FieldRow,
  ModalArrayField,
  ReferenceField,
  SelectField,
  TIME_UNITS,
  TableArrayField,
  TextField,
  ValueUnitField,
} from "@js/mbdb/forms";
import { valueUnitText } from "@js/mbdb/forms/building-blocks/DetailView/values";
import {
  FLOW_DIRECTIONS,
  FLOWRATE_UNITS,
  POSITIONS_PATH,
  PROTOCOL_PATH,
  PROTOCOL_STEP_TYPES,
} from "./constants";

// flow.path: a list of lists of measurement positions; a row is one serial
// flow (its positions in order), the rows are parallel flows
export const FlowPathField = ({ fieldPath }) => (
  <TableArrayField
    fieldPath={fieldPath}
    minItems={1}
    addButtonLabel="Add parallel flow"
    defaultNewValue={[]}
    columns={[
      {
        field: "positions",
        label: "Measurement positions (serially connected)",
        render: (row, index) => (
          <ReferenceField
            fieldPath={`${fieldPath}.${index}`}
            targetPath={POSITIONS_PATH}
            multiple
            required
          />
        ),
      },
    ]}
  />
);
FlowPathField.propTypes = { fieldPath: PropTypes.string.isRequired };

const ProtocolStepForm = ({ fieldPath }) => {
  const flow = `${fieldPath}.flow`;
  return (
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
      </FieldRow>
      <FieldGroup fieldPath={flow}>
        <FieldRow widths="equal">
          <ValueUnitField
            fieldPath={`${flow}.rate`}
            units={FLOWRATE_UNITS}
            defaultUnit="µl/s"
          />
          <SelectField
            fieldPath={`${flow}.direction`}
            options={FLOW_DIRECTIONS}
          />
        </FieldRow>
        <FlowPathField fieldPath={`${flow}.path`} />
      </FieldGroup>
    </>
  );
};
ProtocolStepForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const MeasurementProtocolSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={PROTOCOL_PATH}
      minItems={1}
      withIds
      navTitle="Measurement protocol"
      itemLabel={(v) => v?.name || "New protocol step"}
      newItemOptions={[{ label: "protocol step", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        { label: "Type", value: (v) => v?.type ?? "" },
        { label: "Start time", value: (v) => valueUnitText(v?.start_time) },
        { label: "Time length", value: (v) => valueUnitText(v?.time_length) },
        { label: "Flow rate", value: (v) => valueUnitText(v?.flow?.rate) },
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
