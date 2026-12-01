import { METHOD_PATH } from "@js/mst/forms/sections/constants";

export {
  INSTRUMENT_PATH,
  METHOD_PATH,
  MEASUREMENTS_PATH,
} from "@js/mst/forms/sections/constants";

export const PLATES_PATH = `${METHOD_PATH}.plates`;
export const SENSORS_PATH = `${METHOD_PATH}.sensors`;
export const PROTOCOL_PATH = `${METHOD_PATH}.measurement_protocol`;

// Copied from the enums in models/bli/bli-definitions.yaml
export const EXPERIMENT_TYPES = ["Affinity", "Quantification", "Other"];
export const WELLS = ["96", "384"];
export const PROTOCOL_STEP_TYPES = [
  "Association",
  "Baseline",
  "Dissociation",
  "Regeneration",
  "Load",
  "Wash",
  "Activation",
];
export const SHAKING_SPEED_UNITS = ["RPM"];
