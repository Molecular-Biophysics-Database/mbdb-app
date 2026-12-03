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
  NumberField,
  Protocol,
  ReferenceField,
  ReferenceNames,
  TEMPERATURE_UNITS,
  TIME_UNITS,
  TextField,
  ToggleFieldGroup,
  ValueUnitField,
} from "@js/mbdb/forms";
import { nextMeasurement } from "@js/mst/forms/sections/measurement";
import { MEASUREMENTS_PATH } from "./constants";

// relations have no label in the ui model, so they are given here (texts from mp-definitions.yaml)
const MeasurementForm = ({ fieldPath }) => {
  const sample = `${fieldPath}.sample`;
  const dilution = `${fieldPath}.sample_dilution`;
  return (
    <>
      <TextField fieldPath={`${fieldPath}.name`} />
      <FieldGroup fieldPath={sample}>
        <ReferenceField
          fieldPath={`${sample}.chemical_environment`}
          targetPath={CHEMICAL_ENVIRONMENTS_PATH}
          label="Chemical environment"
          help="Name (id) of the chemical environment of the sample (from the chemical environments defined in the record)"
          required
        />
        <EntityConcentrationTable
          fieldPath={`${sample}.targets`}
          addButtonLabel="Add target"
        />
        <Protocol fieldPath={`${sample}.preparation_protocol`} />
      </FieldGroup>
      <ToggleFieldGroup fieldPath={dilution}>
        <FieldRow widths="equal">
          <ReferenceField
            fieldPath={`${dilution}.dilution_buffer.chemical_environment`}
            targetPath={CHEMICAL_ENVIRONMENTS_PATH}
            label="Dilution buffer"
            help="Name (id) of the chemical environment that was used as the dilution buffer (from the chemical environments defined in the record)"
            required
          />
          <NumberField
            fieldPath={`${dilution}.dilution_factor`}
            min={0}
            step="any"
          />
        </FieldRow>
      </ToggleFieldGroup>
      <FieldRow widths="equal">
        <ValueUnitField
          fieldPath={`${fieldPath}.duration`}
          units={TIME_UNITS}
        />
        <ValueUnitField
          fieldPath={`${fieldPath}.temperature`}
          units={TEMPERATURE_UNITS}
          defaultUnit="°C"
        />
      </FieldRow>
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
              value={v?.sample?.chemical_environment}
              targetPath={CHEMICAL_ENVIRONMENTS_PATH}
            />
          ),
        },
        { label: "Targets", value: (v) => amounts(v?.sample?.targets) },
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
