import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  ButtonGroupField,
  ENTITIES_OF_INTEREST_PATH,
  FieldRow,
  ModalArrayField,
  Protocol,
  ReferenceField,
  ReferenceNames,
  TIME_UNITS,
  TextField,
  ToggleFieldGroup,
  ValueUnitField,
} from "@js/mbdb/forms";
import { SENSORS_PATH } from "./constants";
import { SupplierFields } from "./Plates";

const SensorForm = ({ fieldPath }) => {
  const ligand = `${fieldPath}.ligand`;
  return (
    <>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.name`} />
        <TextField fieldPath={`${fieldPath}.sensor_id`} />
      </FieldRow>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.surface_properties`} />
        <ButtonGroupField
          fieldPath={`${fieldPath}.previously_used`}
          options={[
            { value: true, text: "Yes" },
            { value: false, text: "No" },
          ]}
        />
        <ValueUnitField
          fieldPath={`${fieldPath}.hydration_time`}
          units={TIME_UNITS}
        />
      </FieldRow>
      <ToggleFieldGroup fieldPath={ligand}>
        <FieldRow widths="equal">
          {/* relations have no label in the ui model */}
          <ReferenceField
            fieldPath={`${ligand}.entity`}
            targetPath={ENTITIES_OF_INTEREST_PATH}
            label="Entity"
            help="Name (id) of the ligand (entity that is immobilized, from the list of entities of interest defined in the record)"
          />
          <TextField fieldPath={`${ligand}.immobilization_chemistry`} />
        </FieldRow>
        <Protocol fieldPath={`${ligand}.immobilization_protocol`} />
      </ToggleFieldGroup>
      <SupplierFields fieldPath={`${fieldPath}.supplier`} />
    </>
  );
};
SensorForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const SensorsSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={SENSORS_PATH}
      minItems={1}
      withIds
      navTitle="Sensors"
      itemLabel={(v) => v?.name || "New sensor"}
      newItemOptions={[{ label: "sensor", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        {
          label: "Surface properties",
          value: (v) => v?.surface_properties ?? "",
        },
        {
          label: "Ligand",
          value: (v) => (
            <ReferenceNames
              value={v?.ligand?.entity}
              targetPath={ENTITIES_OF_INTEREST_PATH}
            />
          ),
        },
      ]}
      detailProps={{ exclude: ["id", "name"] }}
      crumbNoun="sensor"
      renderForm={(itemPath) => <SensorForm fieldPath={itemPath} />}
    />
  );
};

export const SensorsSection = {
  key: "sensors",
  label: "Sensors",
  component: SensorsSectionComponent,
  includesPaths: [SENSORS_PATH],
};
