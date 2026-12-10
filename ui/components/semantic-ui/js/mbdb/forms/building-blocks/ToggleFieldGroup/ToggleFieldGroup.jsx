import React, { useState } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import cloneDeep from "lodash/cloneDeep";
import {
  Button,
  Confirm,
  FieldHelp,
  Form,
  HelpLabel,
  Icon,
  Segment,
} from "mbdb-semantic-ui-react";
import {
  hasData,
  useFieldErrors,
  useOwnErrorMessages,
} from "@js/mbdb/forms/building-blocks/errors";
import { ErrorMessages } from "@js/mbdb/forms/building-blocks/ErrorMessages";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";
import { useUnsetField } from "@js/mbdb/forms/building-blocks/unset";

// A small optional object (design/building-blocks/ToggleFieldGroup.md), as in
// rdm-12: absent, it is a "+ label" button (neighbouring ones share a row, as
// the empty lists do); open, its title with a trash on the right that removes
// it, and its fields under it.
export const ToggleFieldGroup = ({
  fieldPath,
  label,
  help,
  initialValue = {},
  children,
}) => {
  const { values, setFieldValue } = useFormikContext();
  const unset = useUnsetField();
  const [confirming, setConfirming] = useState(false);
  // An explicit local "open" so checking does not have to write `{}` into
  // Formik (guide §7). checked = a value exists OR the user just opened it.
  const [open, setOpen] = useState(false);
  const data = useModelFieldData(fieldPath, { label, helpText: help });
  const text = data.label;
  // Red header reads errors ∪ initialErrors so it survives edits
  const { hasError } = useFieldErrors(fieldPath);
  // object-level messages only (a string sitting exactly at fieldPath)
  const objectMessages = useOwnErrorMessages(fieldPath);

  const value = getIn(values, fieldPath);
  // an error at the object keeps it open, so the message is not hidden
  const checked = value !== undefined || open || hasError;

  const onToggle = (next) => {
    if (next) {
      // only write initialValue when it actually holds data; with `{}` write
      // nothing — the open flag alone keeps the body visible (guide §7)
      if (hasData(initialValue))
        setFieldValue(fieldPath, cloneDeep(initialValue));
      setOpen(true);
    } else if (hasData(value)) {
      setConfirming(true);
    } else {
      unset(fieldPath);
      setOpen(false);
    }
  };

  if (!checked)
    return (
      <Form.Field id={fieldPath} className="mbdb-collapsed-list">
        <Button
          type="button"
          icon
          labelPosition="left"
          size="small"
          onClick={() => onToggle(true)}
        >
          <Icon name="add" />
          {text}
        </Button>
      </Form.Field>
    );

  return (
    <>
      {/* No `error` on this Form.Field: Semantic's error rules are descendant
          selectors, so one error under a child field would colour every input
          and label of the group (guide §8). The header label carries the
          state instead; the children live in a sibling, outside the field. */}
      <Form.Field id={fieldPath}>
        {/* on the right, as in rdm-12 */}
        <Button
          basic
          icon
          size="small"
          floated="right"
          type="button"
          className="mbdb-toggle-group-remove"
          aria-label={`Remove ${text}`}
          title="Remove"
          onClick={() => onToggle(false)}
        >
          <Icon name="trash alternate outline" />
        </Button>
        {/* htmlFor points at the field path (also the Form.Field id) so
            OARepo error scrolling finds it */}
        <label
          htmlFor={fieldPath}
          className={hasError ? "mbdb-error-text" : undefined}
        >
          <HelpLabel label={text} help={data.helpText} />
        </label>
        {data.helpText && <FieldHelp help={data.helpText} />}
        <ErrorMessages messages={objectMessages} />
      </Form.Field>
      <Segment basic className="mbdb-indent">
        {children}
      </Segment>
      <Confirm
        open={confirming}
        header={`Remove ${text}?`}
        content="The entered data will be removed."
        confirmButton="Remove"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          unset(fieldPath);
          setOpen(false);
        }}
      />
    </>
  );
};

ToggleFieldGroup.propTypes = {
  fieldPath: PropTypes.string.isRequired,
  label: PropTypes.string,
  help: PropTypes.string,
  initialValue: PropTypes.object,
  children: PropTypes.node.isRequired,
};
