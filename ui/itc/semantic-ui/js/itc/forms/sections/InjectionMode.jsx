import React from "react";
import { getIn, useFormikContext } from "formik";
import {
  DiscriminatorField,
  NumberField,
  TableArrayField,
  ValueUnitField,
} from "@js/mbdb/forms";
import {
  INJECTION_MODES,
  INJECTION_MODE_PATH,
  VOLUME_UNITS,
} from "./constants";

const injectionParameters = `${INJECTION_MODE_PATH}.injection_parameters`;

// Single injection or titration: the type decides which fields follow (a polymorphic Injection_mode).
const InjectionModeSectionComponent = () => {
  const { values } = useFormikContext();
  const type = getIn(values, `${INJECTION_MODE_PATH}.type`);
  return (
    <>
      <DiscriminatorField
        objectPath={INJECTION_MODE_PATH}
        field="type"
        options={INJECTION_MODES}
        keep={[]}
      />
      {type === "Single injection" && (
        <ValueUnitField
          fieldPath={`${INJECTION_MODE_PATH}.volume`}
          units={VOLUME_UNITS}
        />
      )}
      {type === "Titration" && (
        <>
          <NumberField
            fieldPath={`${INJECTION_MODE_PATH}.number_injections`}
            min={1}
          />
          <TableArrayField
            fieldPath={injectionParameters}
            minItems={0}
            addButtonLabel="Add injections"
            defaultNewValue={{}}
            columns={[
              { field: "n_injections", type: "number", width: 4 },
              {
                field: "volume",
                label: "Volume",
                required: true,
                // eslint-disable-next-line react/display-name
                render: (row, index) => (
                  <ValueUnitField
                    fieldPath={`${injectionParameters}.${index}.volume`}
                    units={VOLUME_UNITS}
                    label=""
                    help=""
                    aria-label="Volume"
                  />
                ),
              },
            ]}
          />
        </>
      )}
    </>
  );
};

export const InjectionModeSection = {
  key: "injection-mode",
  label: "Injection mode",
  component: InjectionModeSectionComponent,
  includesPaths: [INJECTION_MODE_PATH],
};
