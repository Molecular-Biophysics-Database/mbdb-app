// Turns the server's proposal (models/mst/raw_data.py, GET /api/mst-raw-data/<id>)
// and the depositor's choices into MST form values. The exports only say
// "Target", "Ligand", "Red", "Unspecified": those are picked in the import modal
// from the record's own entities and the form's own option lists.
import { EXCITATION_LED_COLORS, MEASUREMENT_CONTAINERS } from "./constants";

// the traces the import needs: an export or the MO.Control project
// (models/mst/raw_data.py TRACES, NTP)
export const isTraceExport = (fileName) =>
  /MSTTraces?RawData\.xlsx$|\.ntp$/i.test(fileName ?? "");

export const rawDataUrl = (draftId) =>
  `/api/mst-raw-data/${encodeURIComponent(draftId)}`;

// "Red" in the export → the RED options of the form's list (the exact one
// depends on the instrument's LED pair, so the depositor still picks).
export const ledOptions = (excitationType) => {
  const prefix = (excitationType ?? "").trim().toUpperCase();
  const matching = prefix
    ? EXCITATION_LED_COLORS.filter((c) => c.startsWith(`${prefix} `))
    : [];
  return matching.length ? matching : EXCITATION_LED_COLORS;
};

// "Unspecified container/capillary type" (or anything not in the list) → no default
export const containerDefault = (capillaryType) =>
  MEASUREMENT_CONTAINERS.includes(capillaryType) ? capillaryType : undefined;

const ref = (item) => (item?.id ? { id: item.id, name: item.name } : undefined);

// drop undefined, empty arrays and empty objects: the form never stores [] or {}
const compact = (obj) =>
  Object.fromEntries(
    Object.entries(obj).filter(
      ([, v]) =>
        v !== undefined &&
        v !== null &&
        !(Array.isArray(v) && v.length === 0) &&
        !(typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)
    )
  );

export const REQUIRED_CHOICES = [
  ["target", "target entity"],
  ["ligand", "ligand entity"],
  ["chemicalEnvironment", "chemical environment"],
  ["container", "measurement container"],
  ["ledColor", "excitation LED color"],
  ["unit", "concentration unit"],
];

// files without the target concentration (an MO.Control project): the
// depositor gives it once, it is the same in every capillary
export const needsTargetConcentration = (proposal) =>
  (proposal?.measurements ?? []).some((m) => m.target_concentration == null);

export const missingChoices = (choices, proposal) => [
  ...REQUIRED_CHOICES.filter(([key]) => !choices?.[key]).map(
    ([, label]) => label
  ),
  ...(needsTargetConcentration(proposal) && !(choices?.targetConcentration > 0)
    ? ["target concentration"]
    : []),
];

// Returns the values to set: method-level settings, measurements, data analyses.
// `existing` holds the current measurements / data_analysis; with `replace`
// they are dropped (an analysis would otherwise point at removed measurements).
export const buildImport = (
  proposal,
  choices,
  newId,
  existing = {},
  replace = true
) => {
  const concentration = (value) =>
    value == null ? undefined : { value, unit: choices.unit };
  const measurements = proposal.measurements.map((m) => ({
    id: newId(),
    name: m.name,
    position: m.position,
    sample: compact({
      targets: [
        compact({
          entity: ref(choices.target),
          concentration: concentration(
            m.target_concentration ?? choices.targetConcentration
          ),
        }),
      ],
      ligands: [
        compact({
          entity: ref(choices.ligand),
          concentration: concentration(m.ligand_concentration),
        }),
      ],
      chemical_environment: ref(choices.chemicalEnvironment),
      measurement_container: choices.container,
    }),
  }));
  const dataAnalysis = proposal.analyses.map((a) =>
    compact({
      measurements: proposal.measurements
        .map((m, i) => [m, measurements[i]])
        .filter(([m]) => m.analysis === a.key && !m.outlier)
        .map(([, made]) => ({ id: made.id, name: made.name })),
      results: choices.results?.[a.key]
        ? [ref(choices.results[a.key])]
        : undefined,
      f_cold_and_hot: a.f_cold_and_hot ?? undefined,
      data_fitting: a.data_fitting,
      data_processing: a.data_processing,
    })
  );
  const s = proposal.settings ?? {};
  return {
    settings: compact({
      excitation_led_color: choices.ledColor,
      excitation_led_power: s.excitation_led_power ?? undefined,
      ir_mst_laser_power: s.ir_mst_laser_power ?? undefined,
      temperature: s.temperature ?? choices.temperature ?? undefined,
    }),
    measurements: replace
      ? measurements
      : [...(existing.measurements ?? []), ...measurements],
    data_analysis: replace
      ? dataAnalysis
      : [...(existing.data_analysis ?? []), ...dataAnalysis],
  };
};
