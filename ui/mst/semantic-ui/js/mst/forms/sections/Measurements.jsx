import React, { useState } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { Button, Confirm, useReviewMode } from "mbdb-semantic-ui-react";
import { useFormConfig } from "@js/oarepo_ui/forms";
import {
  CHEMICAL_ENVIRONMENTS_PATH,
  ENTITY_CONCENTRATION_ITEM_SPEC,
  EntityConcentrationTable,
  FieldGroup,
  FieldRow,
  ModalArrayField,
  Protocol,
  ReferenceField,
  SelectField,
  TextField,
} from "@js/mbdb/forms";
import {
  DATA_ANALYSIS_PATH,
  MEASUREMENTS_PATH,
  MEASUREMENT_CONTAINERS,
} from "./constants";
import { describeMeasurement, nextMeasurement } from "./measurement";
import { RawDataImport, RawDataPreview } from "./RawDataImport";

const MeasurementForm = ({ fieldPath }) => {
  const sample = `${fieldPath}.sample`;
  return (
    <>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.name`} />
        <TextField fieldPath={`${fieldPath}.position`} />
      </FieldRow>
      <FieldGroup fieldPath={sample}>
        <FieldRow widths="equal">
          <ReferenceField
            fieldPath={`${sample}.chemical_environment`}
            targetPath={CHEMICAL_ENVIRONMENTS_PATH}
            label="Chemical environment"
            help="Name (id) of the chemical environment of the sample (from the chemical environments defined in the record)"
            required
          />
          <SelectField
            fieldPath={`${sample}.measurement_container`}
            options={MEASUREMENT_CONTAINERS}
          />
        </FieldRow>
        <EntityConcentrationTable
          fieldPath={`${sample}.targets`}
          addButtonLabel="Add target"
        />
        <EntityConcentrationTable
          fieldPath={`${sample}.ligands`}
          addButtonLabel="Add ligand"
        />
        <Protocol fieldPath={`${sample}.preparation_protocol`} />
      </FieldGroup>
    </>
  );
};
MeasurementForm.propTypes = { fieldPath: PropTypes.string.isRequired };

export const MEASUREMENT_GROUPS = [
  {
    title: "Sample",
    fields: [
      {
        field: "sample",
        children: {
          targets: ENTITY_CONCENTRATION_ITEM_SPEC,
          ligands: ENTITY_CONCENTRATION_ITEM_SPEC,
        },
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

// Local development only (form config `development`, common.ui.DevelopmentFormComponent):
// clears the measurements, e.g. between imports of the same files. The data
// analyses stay, without their links to the removed measurements.
export const RemoveAllMeasurements = () => {
  const { values, setFieldValue } = useFormikContext();
  const { config } = useFormConfig();
  const [confirming, setConfirming] = useState(false);
  const count = (getIn(values, MEASUREMENTS_PATH) ?? []).length;
  if (!config?.development || !count) return null;
  const remove = () => {
    setConfirming(false);
    setFieldValue(MEASUREMENTS_PATH, undefined);
    const analyses = getIn(values, DATA_ANALYSIS_PATH);
    if (analyses?.length)
      setFieldValue(
        DATA_ANALYSIS_PATH,
        analyses.map(({ measurements, ...rest }) => rest)
      );
  };
  return (
    <>
      <Button
        type="button"
        basic
        negative
        size="small"
        icon="trash alternate outline"
        content={`Remove all ${count} measurements (development)`}
        onClick={() => setConfirming(true)}
      />
      <Confirm
        open={confirming}
        header={`Remove all ${count} measurements?`}
        content="The data analyses stay, without their links to the measurements. Nothing is saved until you save the draft."
        confirmButton="Remove all"
        onCancel={() => setConfirming(false)}
        onConfirm={remove}
      />
    </>
  );
};

const MeasurementsSectionComponent = () => {
  const { values } = useFormikContext();
  const reviewMode = useReviewMode();
  return (
    <>
      {reviewMode ? <RawDataPreview /> : <RawDataImport />}
      {!reviewMode && <RemoveAllMeasurements />}
      <ModalArrayField
        key={reviewMode ? "review" : "edit"}
        fieldPath={MEASUREMENTS_PATH}
        minItems={1}
        withIds
        navTitle="Measurements"
        // numbered, so a long list of similar measurements stays traceable
        navNumbered
        itemLabel={(v) => describeMeasurement(v ?? {}) || "New measurement"}
        newItemOptions={[
          {
            label: "measurement",
            value: nextMeasurement(getIn(values, MEASUREMENTS_PATH)),
          },
        ]}
        columns={[
          { label: "Name", value: (v) => v?.name ?? "" },
          { label: "Position", value: (v) => v?.position ?? "" },
          { label: "Targets", value: (v) => amounts(v?.sample?.targets) },
          { label: "Ligands", value: (v) => amounts(v?.sample?.ligands) },
        ]}
        detailGroups={MEASUREMENT_GROUPS}
        detailProps={{ exclude: ["id", "name", "position"] }}
        crumbNoun="measurement"
        renderForm={(itemPath) => <MeasurementForm fieldPath={itemPath} />}
      />
    </>
  );
};

export const MeasurementsSection = {
  key: "measurements",
  label: "Measurements",
  component: MeasurementsSectionComponent,
  includesPaths: [MEASUREMENTS_PATH],
};
