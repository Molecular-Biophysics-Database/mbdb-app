import React from "react";
import fs from "fs";
import path from "path";
import {
  clickOn,
  modelYamlPath,
  renderInForm,
  unmountForm,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { dataAnalysisSection } from "@js/mbdb/forms/sections/DataAnalysis";
import { CalibrantsSection } from "./Calibrants";
import { InstrumentSection, isMpInstrument } from "./Instrument";
import { MeasurementsSection } from "./Measurements";
import { ModeSection } from "./Mode";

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

// the MP example of mbdb-model (metadata_examples/MP.json)
const record = () => {
  const sample = path.join(
    path.dirname(modelYamlPath()),
    "../common/samples/mp/example-converted.json"
  );
  return { metadata: JSON.parse(fs.readFileSync(sample, "utf8")).metadata };
};

let container;
afterEach(() => unmountForm(container));

const buttons = (label) =>
  [...document.querySelectorAll("button")].filter(
    (b) => b.textContent === label
  );

describe.each([
  [CalibrantsSection, "gold nanoparticle 1", "Add specification"],
  [
    MeasurementsSection,
    "1 nM hemoglobin + 10 mg/ml Human serum",
    "Dilution buffer",
  ],
  [dataAnalysisSection({ withTimeWindow: false }), "1:1", "Software name"],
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

const input = (name) =>
  container.querySelector(
    `input[name="metadata.method_specific_parameters.mode.${name}"]`
  );

it("Mode shows the static sample carrier, not the flow fields", () => {
  const Section = ModeSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(input("sample_carrier.surface_modification").value).toBe(
    "Polylysine coating"
  );
  expect(input("flow_cell")).toBeNull();
});

it("Mode shows the flow fields of a flow measurement", () => {
  const Section = ModeSection.component;
  const values = record();
  values.metadata.method_specific_parameters.mode = {
    type: "Flow",
    flow_cell: "Cell 1",
  };
  container = renderInForm(<Section />, { initialValues: values });
  expect(input("flow_cell").value).toBe("Cell 1");
  expect(input("sample_carrier.surface_modification")).toBeNull();
});

it("Instrument renders the laser wavelength", () => {
  const Section = InstrumentSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Primary laser wavelength");
});

it("offers MP instruments and those without a technique", () => {
  expect(isMpInstrument({ props: { technique: "MP" } })).toBe(true);
  expect(isMpInstrument({})).toBe(true);
  expect(isMpInstrument({ props: { technique: "BLI" } })).toBe(false);
});
