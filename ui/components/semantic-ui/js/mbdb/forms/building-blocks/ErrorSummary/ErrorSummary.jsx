import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import {
  FieldDataContext,
  FormFeedbackPanel,
  useFieldData,
  useFormConfig,
} from "@js/oarepo_ui/forms";
import { resolveFieldModelData } from "@js/mbdb/forms/building-blocks/fieldData";
import { requestOpenField } from "@js/mbdb/forms/building-blocks/openFieldRequest";
import { focusField } from "@js/mbdb/forms/building-blocks/focusField";

// An item in an error's path: its name, else its type and position
const itemName = (item, index) =>
  item?.name || `${item?.type ? `${item.type} ` : ""}#${index + 1}`;

// Where an error is, readable: each list on the way and the item in it, then
// the field — "Entities of interest › Lysozyme › Components › water › Name".
// `labelOf(path)` is the field's label.
export const describeErrorPath = (fieldPath, values, labelOf) => {
  const parts = fieldPath.split(".");
  const crumbs = [];
  parts.forEach((part, i) => {
    if (!/^\d+$/.test(part)) return;
    const listPath = parts.slice(0, i).join(".");
    crumbs.push(
      labelOf(listPath),
      itemName(getIn(values, `${listPath}.${part}`), Number(part))
    );
  });
  if (!/^\d+$/.test(parts[parts.length - 1])) crumbs.push(labelOf(fieldPath));
  return crumbs.join(" › ");
};

// oarepo's error summary (the "Summary (n)" button and its list), with each
// error named by where it is and, on click, the modals on its way opened so
// the field itself shows (oarepo alone only scrolls to the list). oarepo
// labels the errors through getFieldData, so a FieldDataContext around it
// gives the readable path; its own click handling (tab switch, scroll) runs
// after ours.
export const ErrorSummary = ({ sections }) => {
  const fieldData = useFieldData();
  const { values } = useFormikContext() ?? {};
  let uiModel;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    uiModel = useFormConfig()?.config?.ui_model;
  } catch {
    uiModel = undefined;
  }
  // pure, no hooks: one call per path part (oarepo's getFieldData is a hook)
  const labelOf = (fieldPath) =>
    resolveFieldModelData({
      uiModel,
      values,
      getFieldData: () => ({ label: fieldPath }),
      fieldPath,
    }).label;
  const value = {
    ...fieldData,
    getFieldData: (args) =>
      args.fieldRepresentation === "text" && args.fieldPath !== "files.enabled"
        ? { label: describeErrorPath(args.fieldPath, values, labelOf) }
        : fieldData.getFieldData(args),
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- only observes the links' clicks
    <div
      onClickCapture={(e) => {
        const link = e.target.closest?.('a[href^="#"]');
        if (!link) return;
        const fieldPath = link.getAttribute("href").slice(1);
        requestOpenField(fieldPath);
        // a field outside modals: the cursor in it once oarepo has switched
        // the tab (it scrolls after 100 ms); one in a modal is focused by
        // the modal, which is then the only place it is found
        setTimeout(() => {
          if (!document.querySelector(".ui.modal.mbdb-edit-modal"))
            focusField(fieldPath);
        }, 150);
      }}
    >
      <FieldDataContext.Provider value={value}>
        <FormFeedbackPanel sections={sections} />
      </FieldDataContext.Provider>
    </div>
  );
};

ErrorSummary.propTypes = {
  sections: PropTypes.array,
};
