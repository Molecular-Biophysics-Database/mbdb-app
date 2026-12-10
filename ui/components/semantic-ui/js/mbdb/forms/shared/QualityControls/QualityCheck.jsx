import React, { useState } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import omit from "lodash/omit";
import {
  Button,
  Confirm,
  FieldHelp,
  Header,
  HelpLabel,
  Icon,
  Segment,
} from "mbdb-semantic-ui-react";
import { DiscriminatorField } from "@js/mbdb/forms/building-blocks/DiscriminatorField";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";
import { hasData, useFieldErrors } from "@js/mbdb/forms/building-blocks/errors";
import { useUnsetField } from "@js/mbdb/forms/building-blocks/unset";
import { ASSESSED } from "./constants";

// One specified quality control (Purity / Identity / Homogeneity) as a box,
// as in rdm-12: the check's title with its Assessed choice on the same line,
// and, under Yes, its fields. The trash on the right removes the check (asking
// first when data besides the answer would be lost), and it goes back to its
// "+ check" button (QualityControls).
export const QualityCheck = ({ fieldPath, children }) => {
  const { values } = useFormikContext();
  // the box is titled by the check ("Purity"), not by its discriminator
  // ("Assessed"): both texts come from the model, read one level up
  const check = useModelFieldData(fieldPath);
  // red title when anything in the check has an error
  const { hasError } = useFieldErrors(fieldPath);
  const unset = useUnsetField();
  const [confirming, setConfirming] = useState(false);
  const value = getIn(values, fieldPath);
  if (value === undefined) return null;
  const remove = () =>
    hasData(omit(value, "assessed")) ? setConfirming(true) : unset(fieldPath);
  return (
    <Segment className="mbdb-qc-card">
      <div className="mbdb-qc-head">
        <Header as="h5" id={fieldPath} color={hasError ? "red" : undefined}>
          <HelpLabel label={check.label} help={check.helpText} />
        </Header>
        <DiscriminatorField
          objectPath={fieldPath}
          field="assessed"
          options={ASSESSED}
          variant="buttons"
          keep={[]}
          // the title beside it names the choice
          label=""
          help=""
        />
        <Button
          basic
          icon
          size="small"
          type="button"
          className="mbdb-qc-remove"
          aria-label={`Remove ${check.label}`}
          title="Remove"
          onClick={remove}
        >
          <Icon name="trash alternate outline" />
        </Button>
      </div>
      <FieldHelp help={check.helpText} />
      {value.assessed === "Yes" && children}
      <Confirm
        open={confirming}
        header={`Remove ${check.label}?`}
        content="The entered data will be removed."
        confirmButton="Remove"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          unset(fieldPath);
        }}
      />
    </Segment>
  );
};

QualityCheck.propTypes = {
  fieldPath: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};
