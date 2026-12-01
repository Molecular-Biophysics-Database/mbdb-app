import React from "react";
import { MbdbVocabularyField, SelectField } from "@js/mbdb/forms";
import { EXPERIMENT_TYPES, INSTRUMENT_PATH, METHOD_PATH } from "./constants";

// Like rdm-12: only BLI instruments (an instrument with no technique stays).
export const isBliInstrument = (option) =>
  !option.props?.technique || option.props.technique.startsWith("BLI");

const InstrumentSectionComponent = () => (
  <>
    <MbdbVocabularyField
      fieldPath={INSTRUMENT_PATH}
      vocabularyName="instruments"
      optionFilter={isBliInstrument}
    />
    <SelectField
      fieldPath={`${METHOD_PATH}.experiment_type`}
      options={EXPERIMENT_TYPES}
    />
  </>
);

export const InstrumentSection = {
  key: "instrument",
  label: "Instrument",
  component: InstrumentSectionComponent,
  includesPaths: [INSTRUMENT_PATH, `${METHOD_PATH}.experiment_type`],
};
