import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { Button, Icon } from "mbdb-semantic-ui-react";
import { FieldGroup } from "@js/mbdb/forms/building-blocks/FieldGroup";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";
import { QualityCheck } from "./QualityCheck";
import { PurityFields } from "./PurityFields";
import { IdentityFields } from "./IdentityFields";
import { HomogeneityFields } from "./HomogeneityFields";

const CHECKS = [
  { field: "purity", Fields: PurityFields },
  { field: "identity", Fields: IdentityFields },
  { field: "homogeneity", Fields: HomogeneityFields },
];

// "+ Purity": adds a check not specified yet, answered Yes (why add it
// otherwise); No stays one click away in its box.
const AddCheck = ({ fieldPath }) => {
  const { setFieldValue } = useFormikContext();
  const { label } = useModelFieldData(fieldPath);
  return (
    <Button
      type="button"
      icon
      labelPosition="left"
      size="small"
      onClick={() => setFieldValue(fieldPath, { assessed: "Yes" })}
    >
      <Icon name="add" />
      {label}
    </Button>
  );
};

AddCheck.propTypes = { fieldPath: PropTypes.string.isRequired };

// Purity, Identity, Homogeneity (design QualityControls), as in rdm-12: a box
// for each specified check, then one row of "+ check" buttons for the rest.
export const QualityControls = ({ fieldPath }) => {
  const { values } = useFormikContext();
  const missing = CHECKS.filter(
    ({ field }) => getIn(values, `${fieldPath}.${field}`) === undefined
  );
  return (
    <FieldGroup fieldPath={fieldPath}>
      {CHECKS.map(({ field, Fields }) => (
        <QualityCheck key={field} fieldPath={`${fieldPath}.${field}`}>
          <Fields fieldPath={`${fieldPath}.${field}`} />
        </QualityCheck>
      ))}
      {missing.length > 0 && (
        <div className="mbdb-qc-add">
          {missing.map(({ field }) => (
            <AddCheck key={field} fieldPath={`${fieldPath}.${field}`} />
          ))}
        </div>
      )}
    </FieldGroup>
  );
};

QualityControls.propTypes = {
  // the Quality_controls OBJECT path (`${itemPath}.quality_controls`)
  fieldPath: PropTypes.string.isRequired,
};
