import React from "react";
import PropTypes from "prop-types";
import { HelpIcon } from "mbdb-semantic-ui-react";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";

// The label of one field, resolved the same way the form blocks resolve theirs
// (variant-aware, R0), so a nested label is never another variant's. One tiny
// component per label, because the lookup uses hooks (rows are few).
// `withHelp` adds the model's help as a "?" icon after it (field rows and
// mini-table column titles, so a read-only review still explains each field).
// `label` replaces the model's label (a column's own title), keeping its help.
export const DetailLabel = ({
  path,
  fallback,
  label: own,
  withHelp = false,
}) => {
  const { label, helpText } = useModelFieldData(path, { label: own });
  const text = label ?? fallback;
  if (!withHelp || !helpText) return text;
  return (
    <>
      {text} <HelpIcon help={helpText} label={text} />
    </>
  );
};
DetailLabel.propTypes = {
  path: PropTypes.string.isRequired,
  fallback: PropTypes.string.isRequired,
  label: PropTypes.string,
  withHelp: PropTypes.bool,
};
