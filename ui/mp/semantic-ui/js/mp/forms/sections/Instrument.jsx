import React from "react";
import {
  LENGTH_UNITS,
  MbdbVocabularyField,
  ValueUnitField,
} from "@js/mbdb/forms";
import { INSTRUMENT_PATH, LASER_WAVELENGTH_PATH } from "./constants";

// Like rdm-12: only MP instruments (an instrument with no technique stays).
export const isMpInstrument = (option) =>
  !option.props?.technique || option.props.technique.startsWith("MP");

const InstrumentSectionComponent = () => (
  <>
    <MbdbVocabularyField
      fieldPath={INSTRUMENT_PATH}
      vocabularyName="instruments"
      optionFilter={isMpInstrument}
    />
    <ValueUnitField
      fieldPath={LASER_WAVELENGTH_PATH}
      units={LENGTH_UNITS}
      defaultUnit="nm"
    />
  </>
);

export const InstrumentSection = {
  key: "instrument",
  label: "Instrument",
  component: InstrumentSectionComponent,
  includesPaths: [INSTRUMENT_PATH, LASER_WAVELENGTH_PATH],
};
