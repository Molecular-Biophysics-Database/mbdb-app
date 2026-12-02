import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  CHEMICAL_ENVIRONMENTS_PATH,
  ENTITY_CONCENTRATION_ITEM_SPEC,
  EntityConcentrationTable,
  FieldGroup,
  FieldRow,
  ModalArrayField,
  Protocol,
  ReferenceField,
  ReferenceNames,
  TEMPERATURE_UNITS,
  TextField,
  ValueUnitField,
} from "@js/mbdb/forms";
import { nextMeasurement } from "@js/mst/forms/sections/measurement";
import {
  MEASUREMENTS_PATH,
  PLATES_PATH,
  PROTOCOL_PATH,
  SENSORS_PATH,
} from "./constants";

// relations have no label in the ui model, so they are given here (texts from bli-definitions.yaml)
const MeasurementForm = ({ fieldPath }) => {
  const sample = `${fieldPath}.sample`;
  return (
    <>
      <TextField fieldPath={`${fieldPath}.name`} />
      <FieldRow widths="equal">
        <ReferenceField
          fieldPath={`${fieldPath}.sensor`}
          targetPath={SENSORS_PATH}
          label="Sensor"
          help="Link to the sensor used for the measurement"
          required
        />
        <ReferenceField
          fieldPath={`${fieldPath}.measurement_protocol_step`}
          targetPath={PROTOCOL_PATH}
          label="Measurement protocol step"
          help="Link to one of the measurement steps"
          required
        />
      </FieldRow>
      <FieldGroup fieldPath={sample}>
        <FieldRow widths="equal">
          <ReferenceField
            fieldPath={`${sample}.plate`}
            targetPath={PLATES_PATH}
            label="Plate"
            help="Link to one of the plates"
            required
          />
          <TextField fieldPath={`${sample}.well_position`} />
          <ReferenceField
            fieldPath={`${sample}.chemical_environment`}
            targetPath={CHEMICAL_ENVIRONMENTS_PATH}
            label="Chemical environment"
            help="Name (id) of the chemical environment of the sample (from the chemical environments defined in the record)"
            required
          />
        </FieldRow>
        <EntityConcentrationTable
          fieldPath={`${sample}.analytes`}
          addButtonLabel="Add analyte"
          minItems={0}
        />
        <ValueUnitField
          fieldPath={`${sample}.temperature`}
          units={TEMPERATURE_UNITS}
          defaultUnit="°C"
        />
        <Protocol fieldPath={`${sample}.preparation_protocol`} />
      </FieldGroup>
    </>
  );
};
MeasurementForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const MEASUREMENT_GROUPS = [
  {
    title: "Sample",
    fields: [
      {
        field: "sample",
        children: { analytes: ENTITY_CONCENTRATION_ITEM_SPEC },
      },
    ],
  },
];

const [ENTITY, CONCENTRATION] = ENTITY_CONCENTRATION_ITEM_SPEC.itemColumns;
const amounts = (items) =>
  (items ?? []).map((v) => (
    <div key={v?.entity?.id}>
      {ENTITY.value(v)} {CONCENTRATION.value(v)}
    </div>
  ));

const MeasurementsSectionComponent = () => {
  const { values } = useFormikContext();
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={MEASUREMENTS_PATH}
      minItems={1}
      withIds
      navTitle="Measurements"
      // numbered, so a long list of similar measurements stays traceable
      navNumbered
      itemLabel={(v) => v?.name || "New measurement"}
      newItemOptions={[
        {
          label: "measurement",
          value: nextMeasurement(getIn(values, MEASUREMENTS_PATH)),
        },
      ]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        {
          label: "Sensor",
          value: (v) => (
            <ReferenceNames value={v?.sensor} targetPath={SENSORS_PATH} />
          ),
        },
        {
          label: "Protocol step",
          value: (v) => (
            <ReferenceNames
              value={v?.measurement_protocol_step}
              targetPath={PROTOCOL_PATH}
            />
          ),
        },
        { label: "Well", value: (v) => v?.sample?.well_position ?? "" },
        { label: "Analytes", value: (v) => amounts(v?.sample?.analytes) },
      ]}
      detailGroups={MEASUREMENT_GROUPS}
      detailProps={{ exclude: ["id", "name"] }}
      crumbNoun="measurement"
      renderForm={(itemPath) => <MeasurementForm fieldPath={itemPath} />}
    />
  );
};

export const MeasurementsSection = {
  key: "measurements",
  label: "Measurements",
  component: MeasurementsSectionComponent,
  includesPaths: [MEASUREMENTS_PATH],
};
