import React from "react";
import PropTypes from "prop-types";
import { useFormikContext } from "formik";
import { copySources } from "@js/mbdb/forms/shared/copies";
import { ModalArrayField } from "@js/mbdb/forms/building-blocks/ModalArrayField";
import { ComponentFields } from "./ComponentFields";
import { COMPONENT_TYPES } from "./constants";
import { COMPONENT_COLUMNS, componentDetailGroups } from "./columns";

// The parts of an assembly: a summary table with the copy number and the
// item's identity (Details) visible, each component edited in a second-level
// modal (design Components). Components have no `id` in the model, so no
// `withIds`. The columns live in ./spec so the entity's details mini table
// shows the same ones.
export const Components = ({ fieldPath }) => {
  const { values } = useFormikContext();
  return (
    <ModalArrayField
      fieldPath={fieldPath}
      // the model: required, minItems 1, in every use
      minItems={1}
      navTitle="Components"
      addNoun="component"
      // the left list shows name and weight only
      navType={false}
      itemLabel={(v) => v?.name || `New ${v?.type ?? ""} component`}
      columns={COMPONENT_COLUMNS}
      newItemOptions={COMPONENT_TYPES.map((type) => ({
        label: type,
        value: { type },
      }))}
      // a copy of an entity of interest, of any assembly's component (this
      // one's too: subunit alpha -> beta) or of an environment's constituent
      // or solvent
      copyOptions={copySources(values, { types: COMPONENT_TYPES })}
      renderForm={(itemPath) => <ComponentFields fieldPath={itemPath} />}
      detailGroups={componentDetailGroups}
      // Name, Type and Copy number are already in the row: do not repeat them
      detailProps={{ exclude: ["name", "type", "copy_number"] }}
      // a nested modal's Done button reads "Done, back to component"
      crumbNoun="component"
    />
  );
};

Components.propTypes = {
  // the array path (`${itemPath}.components`)
  fieldPath: PropTypes.string.isRequired,
};
