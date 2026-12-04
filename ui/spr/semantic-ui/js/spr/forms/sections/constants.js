import { METHOD_PATH } from "@js/mst/forms/sections/constants";

export {
  INSTRUMENT_PATH,
  METHOD_PATH,
  MEASUREMENTS_PATH,
} from "@js/mst/forms/sections/constants";

export const SENSOR_PATH = `${METHOD_PATH}.sensor`;
export const POSITIONS_PATH = `${METHOD_PATH}.measurement_positions`;
export const PROTOCOL_PATH = `${METHOD_PATH}.measurement_protocol`;

// Copied from the enums in models/spr/spr-definitions.yaml
export const EXPERIMENT_TYPES = ["Affinity", "Quantification", "Other"];
export const SENSOR_INITIALIZATIONS = ["Air", "Glycerol"];
export const PROTOCOL_STEP_TYPES = [
  "Association",
  "Baseline",
  "Dissociation",
  "Regeneration",
  "Load",
  "Wash",
  "Activation",
  "Enhancement",
];
export const FLOW_DIRECTIONS = ["Vertical", "Horizontal"];
export const FLOWRATE_UNITS = ["mL/min", "µl/s"];
