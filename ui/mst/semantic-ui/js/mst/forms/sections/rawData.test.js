import {
  buildImport,
  containerDefault,
  isTraceExport,
  ledOptions,
  missingChoices,
} from "./rawData";

// the shape GET /api/mst-raw-data/<id> returns (models/mst/raw_data.py)
const proposal = {
  settings: {
    excitation_led_power: 80,
    ir_mst_laser_power: 60,
    excitation_type: "Red",
    temperature: null,
  },
  measurements: [
    {
      name: "run rep1 cap1",
      position: "1",
      ligand_concentration: 25000,
      target_concentration: 25,
      analysis: "run",
      outlier: true,
    },
    {
      name: "run rep1 cap2",
      position: "2",
      ligand_concentration: 12500,
      target_concentration: 25,
      analysis: "run",
      outlier: false,
    },
    {
      name: "other rep1 cap1",
      position: "1",
      ligand_concentration: 10,
      target_concentration: 25,
      analysis: null,
      outlier: false,
    },
  ],
  analyses: [
    {
      key: "run",
      f_cold_and_hot: {
        time_unit: "seconds",
        f_cold_start: -1,
        f_cold_end: 0,
        f_hot_start: 1.5,
        f_hot_end: 2.5,
      },
      data_fitting: {
        model: "Kd model",
        software_name: "MO.Affinity Analysis",
      },
      data_processing: [],
      kd: { value: 13.2, error: 7.5, unit: "nM" },
    },
  ],
};

const choices = {
  target: { id: "t", name: "RNAP" },
  ligand: { id: "l", name: "delta" },
  chemicalEnvironment: { id: "c", name: "buffer" },
  container: "Monolith Standard Capillary",
  ledColor: "RED (ex 605-645nm, em 660-720nm)",
  unit: "nM",
  results: { run: { id: "r", name: "KD" } },
};

let n = 0;
const newId = () => `id-${++n}`;
beforeEach(() => {
  n = 0;
});

describe("isTraceExport", () => {
  it("knows both NanoTemper trace export names", () => {
    expect(isTraceExport("Lys max_MSTTraceRawData.xlsx")).toBe(true);
    expect(isTraceExport("T1_1stMeasurement__MSTTracesRawData.xlsx")).toBe(
      true
    );
    expect(isTraceExport("T1_CapillaryScanRawData.xlsx")).toBe(false);
    expect(isTraceExport("report.pdf")).toBe(false);
  });
  it("knows the MO.Control project", () => {
    expect(isTraceExport("RNAP_EfTu2026.ntp")).toBe(true);
    expect(isTraceExport("RNAP.NTP")).toBe(true);
  });
});

describe("ledOptions", () => {
  it("narrows the export's color to the form's options of that color", () => {
    expect(ledOptions("Red")).toEqual([
      "RED (ex 605-645nm, em 660-720nm)",
      "RED (ex 610-645nm, em 680-720nm)",
    ]);
    expect(ledOptions("Blue")).toHaveLength(2);
  });
  it("offers every option for an unknown or missing color", () => {
    expect(ledOptions("Infrared")).toHaveLength(8);
    expect(ledOptions(undefined)).toHaveLength(8);
  });
});

describe("containerDefault", () => {
  it("keeps only a container from the form's list", () => {
    expect(containerDefault("Monolith Premium Capillary")).toBe(
      "Monolith Premium Capillary"
    );
    expect(
      containerDefault("Unspecified container/capillary type")
    ).toBeUndefined();
  });
});

describe("missingChoices", () => {
  it("names what the files cannot tell", () => {
    expect(missingChoices(choices)).toEqual([]);
    expect(
      missingChoices({ ...choices, ligand: undefined, ledColor: undefined })
    ).toEqual(["ligand entity", "excitation LED color"]);
  });
  it("asks for the target concentration only when the files lack it", () => {
    const noTarget = {
      measurements: [
        { ...proposal.measurements[0], target_concentration: null },
      ],
    };
    expect(missingChoices(choices, proposal)).toEqual([]);
    expect(missingChoices(choices, noTarget)).toEqual(["target concentration"]);
    expect(
      missingChoices({ ...choices, targetConcentration: 0 }, noTarget)
    ).toEqual(["target concentration"]);
    expect(
      missingChoices({ ...choices, targetConcentration: 50 }, noTarget)
    ).toEqual([]);
  });
});

describe("buildImport", () => {
  it("fills measurements with the chosen references and units", () => {
    const out = buildImport(proposal, choices, newId);
    expect(out.measurements).toHaveLength(3);
    expect(out.measurements[0]).toEqual({
      id: "id-1",
      name: "run rep1 cap1",
      position: "1",
      sample: {
        targets: [
          {
            entity: { id: "t", name: "RNAP" },
            concentration: { value: 25, unit: "nM" },
          },
        ],
        ligands: [
          {
            entity: { id: "l", name: "delta" },
            concentration: { value: 25000, unit: "nM" },
          },
        ],
        chemical_environment: { id: "c", name: "buffer" },
        measurement_container: "Monolith Standard Capillary",
      },
    });
  });

  it("links an analysis to its measurements without the outliers", () => {
    const [analysis] = buildImport(proposal, choices, newId).data_analysis;
    expect(analysis.measurements).toEqual([
      { id: "id-2", name: "run rep1 cap2" },
    ]);
    expect(analysis.results).toEqual([{ id: "r", name: "KD" }]);
    expect(analysis.f_cold_and_hot.time_unit).toBe("seconds");
    // the form never stores an empty list
    expect(analysis).not.toHaveProperty("data_processing");
  });

  it("leaves an unlinked result out and keeps the settings from the files", () => {
    const out = buildImport(proposal, { ...choices, results: {} }, newId);
    expect(out.data_analysis[0]).not.toHaveProperty("results");
    expect(out.settings).toEqual({
      excitation_led_color: "RED (ex 605-645nm, em 660-720nm)",
      excitation_led_power: 80,
      ir_mst_laser_power: 60,
    });
  });

  it("leaves a concentration the files do not have to the depositor", () => {
    const noTarget = {
      ...proposal,
      measurements: [
        { ...proposal.measurements[0], target_concentration: null },
      ],
    };
    const [m] = buildImport(noTarget, choices, newId).measurements;
    expect(m.sample.targets[0]).not.toHaveProperty("concentration");
    expect(m.sample.ligands[0].concentration).toEqual({
      value: 25000,
      unit: "nM",
    });
  });

  it("puts the target concentration given once in every capillary", () => {
    const noTarget = {
      ...proposal,
      measurements: proposal.measurements.map((m) => ({
        ...m,
        target_concentration: null,
      })),
    };
    const out = buildImport(
      noTarget,
      { ...choices, targetConcentration: 50 },
      newId
    );
    expect(
      out.measurements.map((m) => m.sample.targets[0].concentration)
    ).toEqual(Array(3).fill({ value: 50, unit: "nM" }));
  });

  it("replaces or appends to what the form has", () => {
    const existing = {
      measurements: [{ id: "old" }],
      data_analysis: [{ measurements: [{ id: "old" }] }],
    };
    expect(
      buildImport(proposal, choices, newId, existing, true).measurements
    ).toHaveLength(3);
    const appended = buildImport(proposal, choices, newId, existing, false);
    expect(appended.measurements[0]).toEqual({ id: "old" });
    expect(appended.measurements).toHaveLength(4);
    expect(appended.data_analysis).toHaveLength(2);
  });
});
