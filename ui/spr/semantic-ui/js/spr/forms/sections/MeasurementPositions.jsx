import React from "react";
import PropTypes from "prop-types";
import { useReviewMode } from "mbdb-semantic-ui-react";
import {
  ENTITIES_OF_INTEREST_PATH,
  FieldRow,
  ModalArrayField,
  Protocol,
  ReferenceField,
  ReferenceNames,
  TextField,
  ToggleFieldGroup,
} from "@js/mbdb/forms";
import { POSITIONS_PATH } from "./constants";

const PositionForm = ({ fieldPath }) => {
  const ligand = `${fieldPath}.ligand`;
  return (
    <>
      <FieldRow widths="equal">
        <TextField fieldPath={`${fieldPath}.name`} />
        <TextField fieldPath={`${fieldPath}.flow_cell`} />
        <TextField fieldPath={`${fieldPath}.position`} />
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
    </>
  );
};
PositionForm.propTypes = { fieldPath: PropTypes.string.isRequired };

const MeasurementPositionsSectionComponent = () => {
  const reviewMode = useReviewMode();
  return (
    <ModalArrayField
      key={reviewMode ? "review" : "edit"}
      fieldPath={POSITIONS_PATH}
      minItems={1}
      withIds
      navTitle="Measurement positions"
      // the other required field, to tell positions apart
      navDescription={(v) => v?.flow_cell}
      itemLabel={(v) => v?.name || "New measurement position"}
      newItemOptions={[{ label: "measurement position", value: {} }]}
      columns={[
        { label: "Name", value: (v) => v?.name ?? "" },
        { label: "Flow cell", value: (v) => v?.flow_cell ?? "" },
        { label: "Position", value: (v) => v?.position ?? "" },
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
      crumbNoun="measurement position"
      renderForm={(itemPath) => <PositionForm fieldPath={itemPath} />}
    />
  );
};

export const MeasurementPositionsSection = {
  key: "measurement-positions",
  label: "Measurement positions",
  component: MeasurementPositionsSectionComponent,
  includesPaths: [POSITIONS_PATH],
};
