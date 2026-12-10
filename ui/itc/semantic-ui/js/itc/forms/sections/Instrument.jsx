import React from "react";
import {
  FieldRow,
  MbdbVocabularyField,
  SelectField,
  TEMPERATURE_UNITS,
  ValueUnitField,
} from "@js/mbdb/forms";
import { InjectionModeFields } from "./InjectionMode";
import {
  FEEDBACK_MODES,
  INSTRUMENT_PATH,
  METHOD_PATH,
  POWER_UNITS,
  STIRRING_SPEED_UNITS,
  VOLUME_UNITS,
} from "./constants";

// Like rdm-12: only ITC instruments (an instrument with no technique stays).
export const isItcInstrument = (option) =>
  !option.props?.technique || option.props.technique.startsWith("ITC");

const SETTINGS = [
  "cell_temperature",
  "cell_volume",
  "reference_power",
  "stirring_speed",
  "feedback_mode",
  "injection_mode",
].map((field) => `${METHOD_PATH}.${field}`);

const InstrumentSectionComponent = () => (
  <>
    <MbdbVocabularyField
      fieldPath={INSTRUMENT_PATH}
      vocabularyName="instruments"
      optionFilter={isItcInstrument}
    />
    <FieldRow widths="equal">
      <ValueUnitField
        fieldPath={`${METHOD_PATH}.cell_temperature`}
        units={TEMPERATURE_UNITS}
        defaultUnit="°C"
      />
      <ValueUnitField
        fieldPath={`${METHOD_PATH}.cell_volume`}
        units={VOLUME_UNITS}
      />
    </FieldRow>
    <FieldRow widths="equal">
      <ValueUnitField
        fieldPath={`${METHOD_PATH}.reference_power`}
        units={POWER_UNITS}
      />
      <ValueUnitField
        fieldPath={`${METHOD_PATH}.stirring_speed`}
        units={STIRRING_SPEED_UNITS}
        defaultUnit="RPM"
      />
      <SelectField
        fieldPath={`${METHOD_PATH}.feedback_mode`}
        options={FEEDBACK_MODES}
      />
    </FieldRow>
    <InjectionModeFields />
  </>
);

export const InstrumentSection = {
  key: "instrument",
  label: "Instrument",
  component: InstrumentSectionComponent,
  includesPaths: [INSTRUMENT_PATH, ...SETTINGS],
};
