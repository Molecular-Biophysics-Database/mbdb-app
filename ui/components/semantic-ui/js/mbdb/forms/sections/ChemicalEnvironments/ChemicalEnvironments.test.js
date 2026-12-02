import React from "react";
import {
  renderInForm,
  unmountForm,
  setFakeUiModel,
  setFakeVocabulary,
  clickOn,
  setStructuredUiModel,
  realUiModel,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { ChemicalEnvironmentsSectionComponent } from "./ChemicalEnvironments";
import { CHEMICAL_ENVIRONMENTS_PATH } from "./path";

// the same one-fake-per-layer setup as the entities section test
jest.mock("react-searchkit", () => ({
  buildUID: (prefix, id) => `${prefix}.${id}`,
}));
// eslint-disable-next-line no-restricted-syntax -- the shared mockOarepoForms() factory
jest.mock("@js/oarepo_ui/forms", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms()
);
jest.mock("@js/mbdb/forms/shared/VocabularyFields/MbdbVocabularyField", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockVocabularyField()
);
jest.mock("@js/mbdb/forms/shared/VocabularyFields/vocabularyTitles", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockVocabularyTitles()
);
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

let container;

beforeEach(() => {
  setFakeVocabulary();
  setStructuredUiModel(realUiModel());
  setFakeUiModel({});
});

afterEach(() => {
  setStructuredUiModel();
  unmountForm(container);
  container = null;
});

const chemical = (name) => ({ type: "Chemical", name });

const render = (list) => {
  const values = {};
  const keys = CHEMICAL_ENVIRONMENTS_PATH.split(".");
  keys.reduce((obj, key, i) => {
    obj[key] = i === keys.length - 1 ? list : {};
    return obj[key];
  }, values);
  return renderInForm(
    <ChemicalEnvironmentsSectionComponent
      formConfig={{ overridableIdPrefix: "mbdb" }}
    />,
    { initialValues: values }
  );
};

const modals = () => [...document.body.querySelectorAll(".ui.modal")];
const navButton = (modal, text) =>
  [...modal.querySelectorAll(".mbdb-modal-nav button")].find((b) =>
    b.textContent.includes(text)
  );
const header = (modal) => modal.querySelector(".header").textContent;

describe("the side list as a tree of environments, constituents and solvent", () => {
  beforeEach(async () => {
    container = render([
      {
        id: "c-1",
        name: "Buffer A",
        constituents: [chemical("NaCl"), chemical("Tris")],
        solvent: [chemical("Water")],
      },
      {
        id: "c-2",
        name: "Buffer B",
        constituents: [],
        solvent: [chemical("Ethanol")],
      },
    ]);
    await clickOn(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
  });

  it("lists each environment's constituents, then its solvent, labelled", () => {
    const children = [
      ...modals()[0].querySelectorAll(".mbdb-modal-nav-child"),
    ].map((b) => b.textContent);
    expect(children).toEqual([
      "ConstituentNaCl",
      "ConstituentTris",
      "SolventWater",
      "SolventEthanol",
    ]);
  });

  it("jumps between the constituent and solvent lists and across environments", async () => {
    await clickOn(navButton(modals()[0], "Tris"));
    expect(header(modals()[1])).toContain("Edit Tris");
    // as large as the environment modal behind it
    expect(modals()[1].classList.contains("large")).toBe(true);
    expect(modals()[1].style.getPropertyValue("--mbdb-modal-depth")).toBe("0");
    // the solvent of the same environment: the other nested list opens
    await clickOn(navButton(modals()[1], "Water"));
    expect(modals()).toHaveLength(2);
    expect(header(modals()[1])).toContain("Edit Water");
    expect(
      modals()[1].querySelector(".mbdb-modal-nav [aria-current]").textContent
    ).toBe("SolventWater");
    // another environment's solvent (it has no constituents: offset 0)
    await clickOn(navButton(modals()[1], "Ethanol"));
    expect(header(modals()[0])).toContain("Buffer B");
    expect(header(modals()[1])).toContain("Edit Ethanol");
    // the environment's modal stays hidden across the switches
    expect(modals()[0].classList.contains("covered")).toBe(true);
    // from a solvent back to a constituent: the solvent list closing must not
    // uncover the environment the constituent list just covered
    await clickOn(navButton(modals()[1], "Buffer A"));
    await clickOn(navButton(modals()[0], "Water"));
    await clickOn(navButton(modals()[1], "Tris"));
    expect(header(modals()[1])).toContain("Edit Tris");
    expect(modals()[0].classList.contains("covered")).toBe(true);
    // back to the environment
    await clickOn(navButton(modals()[1], "Buffer A"));
    expect(modals()).toHaveLength(1);
    expect(modals()[0].classList.contains("covered")).toBe(false);
  });
});

describe("copying", () => {
  beforeEach(() => {
    container = render([
      {
        id: "c-1",
        name: "Buffer A",
        constituents: [chemical("NaCl")],
        solvent: [chemical("Water")],
      },
    ]);
  });

  it("Duplicate adds a full copy of an environment and opens it", async () => {
    await clickOn(container.querySelector('[aria-label="Duplicate Buffer A"]'));
    expect(modals()).toHaveLength(1);
    expect(modals()[0].querySelector("input").value).toBe("Buffer A (copy)");
    const children = [
      ...modals()[0].querySelectorAll(".mbdb-modal-nav-child"),
    ].map((b) => b.textContent);
    expect(children).toEqual([
      "ConstituentNaCl",
      "SolventWater",
      "ConstituentNaCl",
      "SolventWater",
    ]);
  });

  it("the solvent's Add menu offers copies of the other chemicals", async () => {
    await clickOn(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const menus = [...modals()[0].querySelectorAll(".ui.dropdown")].filter(
      (d) => d.textContent.includes("Copy of")
    );
    // only the solvent's: constituents copy only other environments'
    // constituents, and there is no other environment
    expect(menus).toHaveLength(1);
    const solventMenu = menus[0];
    const copy = [...solventMenu.querySelectorAll(".item")].find((i) =>
      i.textContent.includes("NaCl")
    );
    expect(copy.textContent).toContain("Constituent of Buffer A");
    await clickOn(copy);
    expect(modals()).toHaveLength(2);
    expect(header(modals()[1])).toContain("Edit NaCl");
  });
});
