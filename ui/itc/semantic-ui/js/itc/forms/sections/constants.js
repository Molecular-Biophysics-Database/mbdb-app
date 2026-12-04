import { METHOD_PATH } from "@js/mst/forms/sections/constants";

export {
  INSTRUMENT_PATH,
  METHOD_PATH,
  MEASUREMENTS_PATH,
} from "@js/mst/forms/sections/constants";

export const INJECTION_MODE_PATH = `${METHOD_PATH}.injection_mode`;

// Copied from the enums in models/itc/itc-definitions.yaml
export const INJECTION_MODES = ["Single injection", "Titration"];
export const VOLUME_UNITS = ["ml", "µl"];
export const POWER_UNITS = ["µcal/s", "µJ/s"];
export const STIRRING_SPEED_UNITS = ["RPM"];
export const FEEDBACK_MODES = ["None", "Low", "High"];
export const ANALYSIS_TYPES = ["Simple model", "Complex model"];
