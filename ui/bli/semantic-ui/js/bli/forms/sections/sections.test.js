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
import { InstrumentSection, isBliInstrument } from "./Instrument";
import { MeasurementProtocolSection } from "./MeasurementProtocol";
import { MeasurementsSection } from "./Measurements";
import { PlatesSection } from "./Plates";
import { SensorsSection } from "./Sensors";

jest.mock("@js/oarepo_ui/forms", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms()
);
jest.mock("@js/oarepo_ui/api", () => ({
  EmptyDepositRecordSerializer: class {},
  OARepoDepositSerializer: class {},
}));
jest.mock("react-searchkit", () => ({ buildUID: () => "uid" }));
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

// the production record xffwr-bf334
const record = () => {
  const sample = path.join(
    path.dirname(modelYamlPath()),
    "../common/samples/bli/xffwr-bf334-converted.json"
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
  [PlatesSection, "96-well sample plate 1 (p1)", "Wells"],
  [SensorsSection, "Streptavidin (SA)", "Surface properties"],
  [MeasurementProtocolSection, "880 seconds", "Shaking speed"],
  [
    MeasurementsSection,
    "Third baseline (immediately after illumination)",
    "Well position",
  ],
  [
    dataAnalysisSection({ withTimeWindow: false }),
    "Two-state binding model",
    "Software name",
  ],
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

it("BLI data analysis has no F cold and hot time window", async () => {
  const Section = dataAnalysisSection({ withTimeWindow: false }).component;
  container = renderInForm(<Section formConfig={{}} />, {
    initialValues: record(),
  });
  await clickOn(buttons("Edit")[0]);
  expect(document.querySelector(".ui.modal").textContent).not.toContain(
    "F cold"
  );
});

it("Instrument renders the experiment type", () => {
  const Section = InstrumentSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Experiment type");
});

it("offers BLI instruments and those without a technique", () => {
  expect(isBliInstrument({ props: { technique: "BLI" } })).toBe(true);
  expect(isBliInstrument({})).toBe(true);
  expect(isBliInstrument({ props: { technique: "MST" } })).toBe(false);
});
