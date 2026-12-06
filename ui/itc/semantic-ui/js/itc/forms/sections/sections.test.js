import React from "react";
import fs from "fs";
import path from "path";
import {
  clickOn,
  modelYamlPath,
  renderInForm,
  unmountForm,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { dataAnalysisSection } from "@js/mst/forms/sections/DataAnalysis";
import { ANALYSIS_TYPES } from "./constants";
import { InjectionModeSection } from "./InjectionMode";
import { InstrumentSection, isItcInstrument } from "./Instrument";
import { MeasurementsSection } from "./Measurements";

jest.mock("@js/oarepo_ui/forms", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms()
);
jest.mock("@js/oarepo_ui/api", () => ({
  EmptyDepositRecordSerializer: class {},
  OARepoDepositSerializer: class {},
}));
jest.mock("react-searchkit", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockReactSearchkit(() => "uid")
);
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

// the ITC sample of mbdb-app-rdm-12, ported (common/samples/NOTES.md)
const record = () => {
  const sample = path.join(
    path.dirname(modelYamlPath()),
    "../common/samples/itc/rdm12-ITC-converted.json"
  );
  return { metadata: JSON.parse(fs.readFileSync(sample, "utf8")).metadata };
};

let container;
afterEach(() => unmountForm(container));

const buttons = (label) =>
  [...document.querySelectorAll("button")].filter(
    (b) => b.textContent === label
  );

const ITC_ANALYSIS = dataAnalysisSection({
  withTimeWindow: false,
  analysisTypes: ANALYSIS_TYPES,
});

describe.each([
  [
    MeasurementsSection,
    "1 nM hemoglobin + 10 mg/ml Human serum",
    "Sample in syringe",
  ],
  [ITC_ANALYSIS, "1:1", "Software name"],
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

it("Data analysis of ITC asks for the model type", async () => {
  const Section = ITC_ANALYSIS.component;
  container = renderInForm(<Section formConfig={{}} />, {
    initialValues: record(),
  });
  await clickOn(buttons("Edit")[0]);
  expect(document.querySelector(".ui.modal").textContent).toContain(
    "Simple model"
  );
});

const input = (name) =>
  container.querySelector(
    `input[name="metadata.method_specific_parameters.injection_mode.${name}"]`
  );
// the table and value/unit inputs have no name: compared by their values
const values = () =>
  [...container.querySelectorAll("input")].map((e) => e.value);

it("Injection mode shows the titration, not the single injection volume", () => {
  const Section = InjectionModeSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(input("number_injections").value).toBe("25");
  // 1 x 0.4 ml, then 24 x 0.5 ml
  expect(values()).toEqual(["25", "1", "0.4", "24", "0.5"]);
});

it("Injection mode shows the volume of a single injection", () => {
  const Section = InjectionModeSection.component;
  const single = record();
  single.metadata.method_specific_parameters.injection_mode = {
    type: "Single injection",
    volume: { value: 2, unit: "µl" },
  };
  container = renderInForm(<Section />, { initialValues: single });
  expect(input("number_injections")).toBeNull();
  expect(values()).toEqual(["2"]);
});

it("Instrument renders the cell settings", () => {
  const Section = InstrumentSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Reference power");
  expect(container.textContent).toContain("Feedback mode");
});

it("offers ITC instruments and those without a technique", () => {
  expect(isItcInstrument({ props: { technique: "ITC" } })).toBe(true);
  expect(isItcInstrument({})).toBe(true);
  expect(isItcInstrument({ props: { technique: "SPR" } })).toBe(false);
});
