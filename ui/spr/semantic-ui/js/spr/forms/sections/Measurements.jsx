import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  CHEMICAL_ENVIRONMENTS_PATH,
  ENTITY_CONCENTRATION_ITEM_SPEC,
  EntityConcentrationTable,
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
import { MEASUREMENTS_PATH, POSITIONS_PATH, PROTOCOL_PATH } from "./constants";

const [ENTITY, CONCENTRATION] = ENTITY_CONCENTRATION_ITEM_SPEC.itemColumns;
const amounts = (items) =>
  (items ?? []).map((v) => (
    <div key={v?.entity?.id}>
      {ENTITY.value(v)} {CONCENTRATION.value(v)}
    </div>
  ));

// relations have no label in the ui model, so they are given here (texts from spr-definitions.yaml)
const SampleForm = ({ fieldPath }) => (
  <>
    <FieldRow widths="equal">
      <ReferenceField
        fieldPath={`${fieldPath}.measurement_step`}
        targetPath={PROTOCOL_PATH}
        label="Measurement step"
        help="Name (id) of the measurement step in the measurement protocol where the sample was measured"
        required
      />
      <TextField fieldPath={`${fieldPath}.position`} />
      <ReferenceField
        fieldPath={`${fieldPath}.chemical_environment`}
        targetPath={CHEMICAL_ENVIRONMENTS_PATH}
        label="Chemical environment"
        help="Name (id) of the chemical environment of the sample (from the chemical environments defined in the record)"
        required
      />
    </FieldRow>
    <EntityConcentrationTable
      fieldPath={`${fieldPath}.analytes`}
      addButtonLabel="Add analyte"
    />
    <ValueUnitField
      fieldPath={`${fieldPath}.temperature`}
      units={TEMPERATURE_UNITS}
      defaultUnit="°C"
    />
    <Protocol fieldPath={`${fieldPath}.preparation_protocol`} />
  </>
);
SampleForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const SAMPLE_GROUPS = [
  {
    title: "Analytes",
    fields: [{ field: "analytes", ...ENTITY_CONCENTRATION_ITEM_SPEC }],
  },
];

const SampleList = ({ fieldPath, minItems, noun, navTitle }) => (
  <ModalArrayField
    fieldPath={fieldPath}
    minItems={minItems}
    navTitle={navTitle}
    itemLabel={(v) => v?.measurement_step?.name || `New ${noun}`}
    newItemOptions={[{ label: noun, value: {} }]}
    columns={[
      {
        label: "Measurement step",
        value: (v) => (
          <ReferenceNames
            value={v?.measurement_step}
            targetPath={PROTOCOL_PATH}
          />
        ),
      },
      { label: "Position", value: (v) => v?.position ?? "" },
      { label: "Analytes", value: (v) => amounts(v?.analytes) },
    ]}
    detailGroups={SAMPLE_GROUPS}
    detailProps={{ exclude: ["analytes"] }}
    crumbNoun={noun}
    renderForm={(itemPath) => <SampleForm fieldPath={itemPath} />}
  />
);
SampleList.propTypes = {
  fieldPath: PropTypes.string.isRequired,
  minItems: PropTypes.number,
  noun: PropTypes.string.isRequired,
  navTitle: PropTypes.string.isRequired,
};

const MeasurementForm = ({ fieldPath }) => (
  <>
    <TextField fieldPath={`${fieldPath}.name`} />
    <FieldRow widths="equal">
      <ReferenceField
        fieldPath={`${fieldPath}.measurement_position`}
        targetPath={POSITIONS_PATH}
        label="Measurement position"
        help="Name (id) of the measurement position"
        required
      />
      <ReferenceField
        fieldPath={`${fieldPath}.reference_measurement_position`}
        targetPath={POSITIONS_PATH}
        label="Reference measurement position"
        help="Name (id) of the measurement position"
      />
    </FieldRow>
    <SampleList
      fieldPath={`${fieldPath}.samples`}
      minItems={1}
      noun="sample"
      navTitle="Samples"
    />
    <SampleList
      fieldPath={`${fieldPath}.reference_samples`}
      noun="reference sample"
      navTitle="Reference samples"
    />
  </>
);
MeasurementForm.propTypes = { fieldPath: PropTypes.string.isRequired };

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
      navChildren={{ samples: "Sample", reference_samples: "Reference sample" }}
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
          label: "Position",
          value: (v) => (
            <ReferenceNames
              value={v?.measurement_position}
              targetPath={POSITIONS_PATH}
            />
          ),
        },
        {
          label: "Reference position",
          value: (v) => (
            <ReferenceNames
              value={v?.reference_measurement_position}
              targetPath={POSITIONS_PATH}
            />
          ),
        },
        { label: "Samples", value: (v) => v?.samples?.length ?? 0 },
      ]}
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
