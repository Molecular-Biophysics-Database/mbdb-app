import React from "react";
import { useFormConfig } from "@js/oarepo_ui/forms";

// "reviewing" in the reviewer's read-only form (common.ui.ReviewFormMixin sets
// the form config's review_only), else "depositing"
const MethodTitle = ({ method }) => {
  const { config } = useFormConfig() ?? {};
  return (
    <h2 className="mbdb-method-title">
      You are {config?.review_only ? "reviewing" : "depositing"} {method} data
    </h2>
  );
};

// The section with "You are depositing MST data" on top; `method` is the form's
// method code (MST, BLI, …).
export const withMethodTitle = (method, Section) => {
  const TitledSection = (props) => (
    <>
      <MethodTitle method={method} />
      <Section {...props} />
    </>
  );
  return TitledSection;
};
