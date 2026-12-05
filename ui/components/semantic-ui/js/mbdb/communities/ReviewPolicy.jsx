import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { Form, Icon, Radio } from "semantic-ui-react";
import { i18next } from "@translations/invenio_communities/i18next";

// The community settings' "Review policy" (custom field pi_review, invenio.cfg): who sends the members'
// drafts to the method reviewers (common/workflows/community.py, IfPIReview). Laid out as invenio's
// submission policy page: a radio per option with its explanation below.
export const ReviewPolicy = ({ fieldPath }) => {
  const { values, setFieldValue } = useFormikContext();
  // not set before the PI saves it: members send their drafts themselves
  const piReview = getIn(values, fieldPath) === true;
  const options = [
    {
      value: false,
      icon: "paper plane outline",
      label: i18next.t("Members send their drafts to the method reviewers"),
      help: i18next.t(
        "A member's publish request goes straight to the reviewers of the record's method."
      ),
    },
    {
      value: true,
      icon: "user check",
      label: i18next.t("The PI checks every member's draft first"),
      help: i18next.t(
        "A member's publish request goes to the PI. The PI's Accept forwards it to the method reviewers, Decline returns it to the member."
      ),
    },
  ];
  return (
    <Form.Field className="mbdb-review-policy">
      <p className="helptext">
        {i18next.t(
          "Every record is reviewed by the reviewers of its method before it is published. The PI's own drafts always go straight to them."
        )}
      </p>
      {options.map(({ value, icon, label, help }) => (
        <div key={String(value)} className="rel-mt-1">
          <Radio
            id={`${fieldPath}-${value}`}
            name={fieldPath}
            checked={piReview === value}
            onChange={() => setFieldValue(fieldPath, value)}
            label={
              <label htmlFor={`${fieldPath}-${value}`}>
                <Icon name={icon} />
                {label}
              </label>
            }
          />
          <p className="helptext rel-ml-2">{help}</p>
        </div>
      ))}
    </Form.Field>
  );
};

ReviewPolicy.propTypes = {
  fieldPath: PropTypes.string.isRequired,
};

export default ReviewPolicy;
