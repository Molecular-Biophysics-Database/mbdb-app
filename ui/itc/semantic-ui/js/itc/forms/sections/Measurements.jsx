import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  CHEMICAL_ENVIRONMENTS_PATH,
  ENTITY_CONCENTRATION_ITEM_SPEC,
  EntityConcentrationTable,
  FieldGroup,
  ModalArrayField,
  Protocol,
  ReferenceField,
  ReferenceNames,
  TextField,
} from "@js/mbdb/forms";
import { nextMeasurement } from "@js/mst/forms/sections/measurement";
import { MEASUREMENTS_PATH } from "./constants";

const SAMPLES = ["sample_in_cell", "sample_in_syringe"];

// relations have no label in the ui model, so they are given here (texts from itc-definitions.yaml)
const SampleFields = ({ fieldPath }) => (
  <FieldGroup fieldPath={fieldPath}>
    <ReferenceField
      fieldPath={`${fieldPath}.chemical_environment`}
      targetPath={CHEMICAL_ENVIRONMENTS_PATH}
      label="Chemical environment"
      help="Name (id) of the chemical environment of the sample (from the chemical environments defined in the record)"
      required
    />
    <EntityConcentrationTable
      fieldPath={`${fieldPath}.targets`}
      addButtonLabel="Add target"
    />
    <Protocol fieldPath={`${fieldPath}.preparation_protocol`} />
  </FieldGroup>
);
SampleFields.propTypes = { fieldPath: PropTypes.string.isRequired };

const MeasurementForm = ({ fieldPath }) => (
  <>
    <TextField fieldPath={`${fieldPath}.name`} />
    {SAMPLES.map((sample) => (
      <SampleFields key={sample} fieldPath={`${fieldPath}.${sample}`} />
    ))}
  </>
);
MeasurementForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const MEASUREMENT_GROUPS = [
  {
    title: "Sample in cell",
    fields: [
      {
        field: "sample_in_cell",
        children: { targets: ENTITY_CONCENTRATION_ITEM_SPEC },
      },
    ],
  },
  {
    title: "Sample in syringe",
    fields: [
      {
        field: "sample_in_syringe",
        children: { targets: ENTITY_CONCENTRATION_ITEM_SPEC },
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
          label: "Chemical environment",
          value: (v) => (
            <ReferenceNames
              value={v?.sample_in_cell?.chemical_environment}
              targetPath={CHEMICAL_ENVIRONMENTS_PATH}
            />
          ),
        },
        { label: "In cell", value: (v) => amounts(v?.sample_in_cell?.targets) },
        {
          label: "In syringe",
          value: (v) => amounts(v?.sample_in_syringe?.targets),
        },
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
