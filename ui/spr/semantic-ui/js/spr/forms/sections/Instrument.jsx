import React from "react";
import { MbdbVocabularyField, SelectField } from "@js/mbdb/forms";
import { EXPERIMENT_TYPES, INSTRUMENT_PATH, METHOD_PATH } from "./constants";

// Like rdm-12: only SPR instruments (an instrument with no technique stays).
export const isSprInstrument = (option) =>
  !option.props?.technique || option.props.technique.startsWith("SPR");

const InstrumentSectionComponent = () => (
  <>
    <MbdbVocabularyField
      fieldPath={INSTRUMENT_PATH}
      vocabularyName="instruments"
      optionFilter={isSprInstrument}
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
