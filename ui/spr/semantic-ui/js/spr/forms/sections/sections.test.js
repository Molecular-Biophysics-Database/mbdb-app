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
import { InstrumentSection, isSprInstrument } from "./Instrument";
import { MeasurementProtocolSection } from "./MeasurementProtocol";
import { MeasurementPositionsSection } from "./MeasurementPositions";
import { MeasurementsSection } from "./Measurements";
import { SensorSection } from "./Sensor";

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

// the rdm-12 SPR sample
const record = () => {
  const sample = path.join(
    path.dirname(modelYamlPath()),
    "../common/samples/spr/rdm12-SPR-converted.json"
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
  [MeasurementPositionsSection, "Flow cell 2", "Flow cell"],
  [
    MeasurementProtocolSection,
    "Binding the ligand to the sensor",
    "Measurement positions (serially connected)",
  ],
  [MeasurementsSection, "Activation", "Reference measurement position"],
  [
    dataAnalysisSection({ withTimeWindow: false }),
    "KD of hemoglobin to unknown component in serum",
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

it("the side list of measurement positions shows each one's flow cell", async () => {
  const Section = MeasurementPositionsSection.component;
  container = renderInForm(<Section formConfig={{}} />, {
    initialValues: record(),
  });
  await clickOn(buttons("Edit")[0]);
  const nav = [...document.querySelectorAll(".mbdb-modal-nav button")].map(
    (b) => b.textContent
  );
  expect(nav).toEqual(["MeasurementFlow cell 1", "ReferenceFlow cell 2"]);
});

it("SPR data analysis has no F cold and hot time window", async () => {
  const Section = dataAnalysisSection({ withTimeWindow: false }).component;
  container = renderInForm(<Section formConfig={{}} />, {
    initialValues: record(),
  });
  await clickOn(buttons("Edit")[0]);
  expect(document.querySelector(".ui.modal").textContent).not.toContain(
    "F cold"
  );
});

it("Sensor shows the record's sensor and its required supplier", () => {
  const Section = SensorSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Supplier");
  expect(container.querySelector("input[value='protein G']")).not.toBeNull();
});

it("Instrument renders the experiment type", () => {
  const Section = InstrumentSection.component;
  container = renderInForm(<Section />, { initialValues: record() });
  expect(container.textContent).toContain("Experiment type");
});

it("offers SPR instruments and those without a technique", () => {
  expect(isSprInstrument({ props: { technique: "SPR" } })).toBe(true);
  expect(isSprInstrument({})).toBe(true);
  expect(isSprInstrument({ props: { technique: "MST" } })).toBe(false);
});
