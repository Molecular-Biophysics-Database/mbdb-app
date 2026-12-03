import { METHOD_PATH } from "@js/mst/forms/sections/constants";

export {
  INSTRUMENT_PATH,
  METHOD_PATH,
  MEASUREMENTS_PATH,
} from "@js/mst/forms/sections/constants";

export const LASER_WAVELENGTH_PATH = `${METHOD_PATH}.primary_laser_wavelength`;
export const CALIBRANTS_PATH = `${METHOD_PATH}.calibrants`;
export const MODE_PATH = `${METHOD_PATH}.mode`;

// Copied from the enums in models/mp/mp-definitions.yaml
export const CALIBRANT_TYPES = [
  "polyribonucleotide",
  "polydeoxyribonucleotide",
  "polypeptide(D)",
  "polypeptide(L)",
  "chemical",
  "molecular assembly",
  "virion",
  "nanoparticle",
];
export const MODES = ["Flow", "Static"];
export const FLOWRATE_UNITS = ["mL/min", "µl/s"];
