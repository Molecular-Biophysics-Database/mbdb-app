import React from "react";
import { getIn, useFormikContext } from "formik";
import cloneDeep from "lodash/cloneDeep";
import { Button, Icon } from "mbdb-semantic-ui-react";
import { useFormConfig } from "@js/oarepo_ui/forms";
import { ModalObjectField } from "@js/mbdb/forms/building-blocks/ModalObjectField";
import { PersonForm, PERSON_GROUPS } from "./PersonForm";
import { Contributors } from "./Contributors";
import { DEPOSITORS_PATH } from "./path";

// The depositors of the record: the required Depositor and Principal
// contact, then the optional Contributors. Every person is a summary row
// edited in a modal. Titles, help and required come from the model (the
// depositors subtree is in the ui_model). Adding the Depositor starts from
// the signed-in user (their name and ORCID iD, common/ui.py
// DepositorFormComponent), to check and complete; the others start empty.
// The Principal contact can be a copy of the Depositor ("Same as depositor",
// issue #110), edited afterwards as any other person.
export const Depositors = () => {
  const me = useFormConfig().config?.current_user_person;
  const { values, setFieldValue } = useFormikContext();
  const depositor = getIn(values, `${DEPOSITORS_PATH}.depositor`);
  return (
    <>
      {["depositor", "principal_contact"].map((person) => (
        <ModalObjectField
          key={person}
          fieldPath={`${DEPOSITORS_PATH}.${person}`}
          summary={(v) => [v?.given_name ?? "", v?.family_name ?? ""]}
          detailGroups={PERSON_GROUPS}
          initialValue={person === "depositor" && me ? me : {}}
          addActions={
            person === "principal_contact" && depositor ? (
              <Button
                type="button"
                icon
                labelPosition="left"
                size="small"
                onClick={() =>
                  setFieldValue(`${DEPOSITORS_PATH}.principal_contact`, cloneDeep(depositor))
                }
              >
                <Icon name="copy" />
                Same as depositor
              </Button>
            ) : null
          }
          renderForm={(path) => <PersonForm fieldPath={path} />}
        />
      ))}
      <Contributors />
    </>
  );
};
