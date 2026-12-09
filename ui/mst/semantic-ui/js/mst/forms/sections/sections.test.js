import React from "react";
import { ReviewModeProvider } from "mbdb-semantic-ui-react";
import { httpApplicationJson } from "@js/oarepo_ui/util";
import fs from "fs";
import path from "path";
import {
  clickOn,
  modelYamlPath,
  renderInForm,
  unmountForm,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { ChemicalEnvironmentsSection, ResultsSection } from "@js/mbdb/forms";
import { DataAnalysisSection } from "./DataAnalysis";
import { InstrumentSection, isMstInstrument } from "./Instrument";
import { MeasurementsSection } from "./Measurements";
import { TracesChart } from "./RawDataImport";

jest.mock("@js/oarepo_ui/forms", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms()
);
jest.mock("@js/oarepo_ui/util", () => ({
  httpApplicationJson: { get: jest.fn() },
}));
jest.mock("@js/oarepo_ui/api", () => ({
  EmptyDepositRecordSerializer: class {},
  OARepoDepositSerializer: class {},
}));
jest.mock("react-searchkit", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockReactSearchkit(() => "uid")
);
// Measurements' raw-data import reads the saved draft's id from the deposit store
jest.mock("react-redux", () => ({
  useSelector: (select) => select({ deposit: { record: { id: "draft-1" } } }),
}));
jest.mock("@js/mbdb/forms/shared/VocabularyFields/MbdbVocabularyField", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockVocabularyField()
);
jest.mock("@js/mbdb/forms/shared/VocabularyFields/vocabularyTitles", () => ({
  ...jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockVocabularyTitles(),
  itemLabel: () => "",
}));
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

const record = () => {
  const sample = path.join(
    path.dirname(modelYamlPath()),
    "../common/samples/mst/rdm12-MST-converted.json"
  );
  const { metadata } = JSON.parse(fs.readFileSync(sample, "utf8"));
  const gp = metadata.general_parameters;
  gp.results = [
    {
      id: "r0",
      name: "Kd of sigA",
      type: "Constant of dissociation KD",
      value: 1.5,
      unit: "nM",
      entities_involved: [
        { entity: { id: gp.entities_of_interest[0].id }, copy_number: 1 },
      ],
    },
  ];
  metadata.method_specific_parameters.data_analysis = [
    { results: [{ id: "r0" }], data_fitting: { model: "1:1 binding" } },
  ];
  return { metadata };
};

let container;
afterEach(() => unmountForm(container));

const buttons = (label) =>
  [...document.querySelectorAll("button")].filter(
    (b) => b.textContent === label
  );

describe.each([
  [ChemicalEnvironmentsSection, "Measurement buffer", "pH"],
  [MeasurementsSection, "1 nM hemoglobin + 10 mg/ml Human serum", "Position"],
  [ResultsSection, "1.5 nM", "Entity"],
  [DataAnalysisSection, "Kd of sigA", "Model"],
])("%#", (section, rowText, modalText) => {
  const Section = section.component;

  it(`${section.label}: shows the record and opens its modal`, async () => {
    container = renderInForm(<Section formConfig={{}} />, {
      initialValues: record(),
    });
    expect(container.textContent).toContain(rowText);
    await clickOn(buttons("Edit")[0]);
    expect(document.querySelector(".ui.modal").textContent).toContain(
      modalText
    );
  });
});

it("Instrument renders its fields", () => {
  const Section = InstrumentSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Excitation LED power");
});

it("offers MST instruments and those without a technique", () => {
  expect(isMstInstrument({ props: { technique: "MST" } })).toBe(true);
  expect(isMstInstrument({})).toBe(true);
  expect(isMstInstrument({ props: { technique: "SPR" } })).toBe(false);
});

describe("Remove all measurements", () => {
  const forms = jest.requireMock("@js/oarepo_ui/forms");
  const useFormConfig = forms.useFormConfig;
  afterEach(() => {
    forms.useFormConfig = useFormConfig;
  });
  const Section = MeasurementsSection.component;
  const removeButton = () =>
    [...document.querySelectorAll("button")].find((b) =>
      b.textContent.startsWith("Remove all")
    );

  it("is offered only in local development", () => {
    container = renderInForm(<Section />, { initialValues: record() });
    expect(removeButton()).toBeUndefined();
  });

  it("removes every measurement and unlinks them from the analyses", async () => {
    forms.useFormConfig = () => ({ config: { development: true } });
    const values = record();
    const ms = values.metadata.method_specific_parameters;
    ms.data_analysis[0].measurements = [{ id: ms.measurements[0].id }];
    const set = jest.fn();
    container = renderInForm(<Section />, {
      initialValues: values,
      onSetFieldValue: set,
    });
    expect(removeButton().textContent).toBe(
      `Remove all ${ms.measurements.length} measurements (development)`
    );
    await clickOn(removeButton());
    await clickOn(buttons("Remove all")[0]);
    expect(set).toHaveBeenCalledWith(
      "metadata.method_specific_parameters.measurements",
      undefined
    );
    expect(set).toHaveBeenCalledWith(
      "metadata.method_specific_parameters.data_analysis",
      [{ results: [{ id: "r0" }], data_fitting: { model: "1:1 binding" } }]
    );
  });
});

it("tells how many lines the traces chart draws", () => {
  const capillary = (position, concentration) => ({
    position,
    concentration,
    points: [
      [-1, 1],
      [1, 0.95],
    ],
  });
  const traces = {
    series: "GDP",
    capillaries: [capillary("1", 100), capillary("2", 50)],
  };
  container = renderInForm(
    <TracesChart traces={traces} total={98} unit="nM" />
  );
  expect(container.querySelector("figcaption").textContent).toBe(
    "MST traces · GDP, first replicate: 2 lines, one per capillary (darker: higher ligand concentration) · 98 measurements in all"
  );
  expect(container.querySelectorAll("polyline")).toHaveLength(2);
  // light grid: five fluorescence levels, every 5 s (here only 0 s, the laser
  // switching on, drawn dashed)
  const grid = [...container.querySelectorAll("line")];
  expect(grid).toHaveLength(6);
  expect(grid.filter((l) => l.getAttribute("stroke-dasharray"))).toHaveLength(
    1
  );
});

it("shows one capillary at a time and steps through them", async () => {
  const capillary = (position, concentration) => ({
    position,
    concentration,
    points: [
      [-1, 1],
      [1, 0.9],
    ],
  });
  const traces = {
    series: "GDP",
    capillaries: [capillary("1", 100), capillary("2", 50), capillary("3", 25)],
  };
  container = renderInForm(<TracesChart traces={traces} unit="nM" />);
  const shown = () =>
    container.querySelector(".mbdb-raw-chart-shown").textContent;
  const pressed = () =>
    [...container.querySelectorAll("[aria-pressed=true]")].map(
      (b) => b.textContent
    );
  // the picked line is drawn last (on top) and thicker, the others faded
  const lines = () =>
    [...container.querySelectorAll("polyline")].map((l) => [
      l.getAttribute("stroke-width"),
      l.getAttribute("stroke-opacity"),
    ]);
  expect(shown()).toBe("All capillaries");
  expect(pressed()).toEqual(["All"]);

  await clickOn(buttons("2")[0]);
  expect(shown()).toBe("Capillary 2 · ligand 50 nM");
  expect(pressed()).toEqual(["2"]);
  expect(lines()).toEqual([
    ["1.2", "0.15"],
    ["1.2", "0.15"],
    ["2.5", "1"],
  ]);

  const next = container.querySelector("[aria-label='Next capillary']");
  const previous = container.querySelector("[aria-label='Previous capillary']");
  await clickOn(next);
  await clickOn(next);
  // past the last capillary back to the first
  expect(pressed()).toEqual(["1"]);
  await clickOn(previous);
  expect(pressed()).toEqual(["3"]);
  await clickOn(buttons("All")[0]);
  expect(shown()).toBe("All capillaries");
});

describe("Instrument data for the reviewer", () => {
  const Section = MeasurementsSection.component;
  const inReview = () =>
    renderInForm(
      <ReviewModeProvider review>
        <Section />
      </ReviewModeProvider>,
      { initialValues: record() }
    );
  const capillary = (position, concentration) => ({
    position,
    concentration,
    points: [
      [-1, 1],
      [1, 0.9],
    ],
  });
  afterEach(() => httpApplicationJson.get.mockReset());

  it("shows the charts read only, in place of the import", async () => {
    httpApplicationJson.get.mockResolvedValue({
      data: {
        files: ["RNAP.ntp"],
        settings: { excitation_led_power: 60 },
        concentration_unit: "nM",
        measurements: [{}, {}],
        analyses: [],
        traces: {
          series: "GDP",
          capillaries: [capillary("1", 100), capillary("2", 50)],
        },
      },
    });
    container = inReview();
    expect(container.textContent).not.toContain("Fill from instrument files");
    expect(container.querySelector("figure")).toBeNull();
    await clickOn(buttons("Show instrument data")[0]);
    expect(httpApplicationJson.get).toHaveBeenCalledWith(
      "/api/mst-raw-data/draft-1"
    );
    expect(container.textContent).toContain(
      "Read 1 files: 2 measurements in 0 data analyses."
    );
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
    // nothing to fill in: no import choices, no add button
    expect(container.querySelector("#raw-target")).toBeNull();
  });

  it("says plainly when the draft has no instrument data", async () => {
    httpApplicationJson.get.mockRejectedValue({
      response: { status: 400, data: { message: "Upload … in Files first." } },
    });
    container = inReview();
    await clickOn(buttons("Show instrument data")[0]);
    expect(container.textContent).toContain(
      "No instrument data could be read from this draft's files."
    );
  });
});
