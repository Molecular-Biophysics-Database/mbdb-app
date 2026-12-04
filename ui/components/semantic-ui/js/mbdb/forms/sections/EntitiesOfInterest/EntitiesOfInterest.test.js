import React from "react";
import {
  renderInForm,
  unmountForm,
  setFakeUiModel,
  setFakeVocabulary,
  clickOn,
  editUnrelatedField,
  ValueProbe,
  readProbe,
  setStructuredUiModel,
  realUiModel,
  yamlEnum,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { ENTITY_SEEDS } from "@js/mbdb/forms/entities/seeds";
import { EntitiesOfInterestSectionComponent } from "./EntitiesOfInterest";
import { ENTITY_TYPES, ENTITY_TYPE_ORDER } from "./entityTypes";
import { duplicateNames } from "./duplicateNames";

// buildUID lives in react-searchkit, whose d3 dependency (ESM) Jest cannot
// load. The section is the one module that imports it, so it is mocked here.
jest.mock("react-searchkit", () => ({
  buildUID: (prefix, id) => `${prefix}.${id}`,
}));

// The section composes every entity form, so the same one-fake-per-layer setup
// as the entity tests is needed; the shared factory feeds the structured
// `ui_model`.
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

// Client-only row keys and entity ids (jsdom has no WebCrypto).
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

const PATH = "metadata.general_parameters.entities_of_interest";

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

const section = () => (
  <EntitiesOfInterestSectionComponent
    formConfig={{ overridableIdPrefix: "mbdb" }}
  />
);

const entities = (list) => ({
  metadata: { general_parameters: { entities_of_interest: list } },
});

const render = (list, opts = {}) =>
  renderInForm(
    <>
      {section()}
      <ValueProbe path={PATH} />
    </>,
    { initialValues: entities(list), ...opts }
  );

const addType = async (type) => {
  await clickOn(container.querySelector(".ui.dropdown"));
  const item = [...container.querySelectorAll(".menu .item")].find(
    (el) => el.textContent.trim() === type
  );
  await clickOn(item);
};

const rowCells = () => {
  const row = container.querySelector("tbody tr");
  return [...row.querySelectorAll("td")].map((td) => td.textContent.trim());
};

describe("EntitiesOfInterestSection", () => {
  it.each(ENTITY_TYPE_ORDER)(
    "Add %s writes the seed and an id",
    async (type) => {
      container = render(undefined);
      await addType(type);
      expect(readProbe(container)).toEqual([
        { type, ...(ENTITY_SEEDS[type] ?? {}), id: expect.any(String) },
      ]);
    }
  );

  it("a type change asks for confirmation and writes keep + new type + seed", async () => {
    container = render([
      {
        id: "e-1",
        type: "Polymer",
        name: "SigA",
        polymer_type: "polypeptide(L)",
      },
    ]);
    // Edit opens the entity modal; the type discriminator is the first
    // dropdown of its form (the side list has the Add menu)
    await clickOn(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const modal = document.body.querySelector(".ui.modal");
    const typeDropdown = modal.querySelector(".ui.form .ui.dropdown");
    await clickOn(typeDropdown);
    const option = [...typeDropdown.querySelectorAll(".menu .item")].find(
      (el) => el.textContent.trim() === "Complex substance of chemical origin"
    );
    await clickOn(option);
    const confirm = [...document.body.querySelectorAll(".ui.modal")].find((m) =>
      m.textContent.includes("will be removed")
    );
    expect(confirm).toBeDefined();
    // not applied until confirmed
    expect(readProbe(container)[0].type).toBe("Polymer");
    await clickOn(
      [...confirm.querySelectorAll("button")].find(
        (b) => b.textContent === "Change"
      )
    );
    expect(readProbe(container)).toEqual([
      {
        id: "e-1",
        type: "Complex substance of chemical origin",
        class: "Lipid assembly",
      },
    ]);
  });

  it("offers to remove also the only entity (minItems 1 is the required error)", () => {
    container = render([{ id: "e-1", type: "Polymer", name: "SigA" }]);
    expect(
      container.querySelector('button[aria-label^="Remove "]')
    ).not.toBeNull();
  });

  it("marks a duplicated name with a hint label on each row", () => {
    const serum = (id) => ({
      id,
      type: "Complex substance of biological origin",
      name: "Serum",
      derived_from: "Body fluid",
    });
    container = render([serum("e-1"), serum("e-2")]);
    const hints = [...container.querySelectorAll(".ui.label")].filter(
      (l) => l.textContent === "Duplicate name"
    );
    expect(hints).toHaveLength(2);
  });

  it("shows a row error count that survives an unrelated edit", async () => {
    container = render([{ id: "e-1", type: "Polymer", name: "SigA" }], {
      initialErrors: {
        metadata: {
          general_parameters: {
            entities_of_interest: [
              { name: "Missing data for required field." },
            ],
          },
        },
      },
      withUnrelatedField: true,
    });
    expect(container.textContent).toContain("1 error");
    await editUnrelatedField(container);
    expect(container.textContent).toContain("1 error");
  });
});

describe("Details column", () => {
  // one entity per type; the Details cell is the 4th cell (# / Name / Type /
  // Details). Vocabulary titles come from the mocked cache.
  const CASES = [
    [
      "Polymer",
      {
        type: "Polymer",
        name: "SigA",
        polymer_type: "polypeptide(L)",
        molecular_weight: { value: 43, unit: "kDa" },
      },
      "polypeptide(L), 43 kDa",
    ],
    [
      "Chemical",
      { type: "Chemical", name: "Water", basic_information: { id: "chem:1" } },
      "Water, H2O",
    ],
    [
      "Molecular assembly",
      {
        type: "Molecular assembly",
        name: "RNA polymerase",
        components: [{}, {}],
      },
      "2 components",
    ],
    [
      "Complex substance of biological origin",
      {
        type: "Complex substance of biological origin",
        name: "Human serum",
        derived_from: "Body fluid",
        source_organism: { id: "taxid:1" },
        fluid: { id: "bf:2" },
      },
      "Body fluid, Homo sapiens, Serum",
    ],
    [
      "Complex substance of environmental origin",
      {
        type: "Complex substance of environmental origin",
        name: "Brno pond water",
        environment_type: { id: "env:1" },
        location: { latitude: 49.2, longitude: 16.6 },
      },
      "Fresh water, 49.2, 16.6",
    ],
    [
      "Complex substance of chemical origin",
      {
        type: "Complex substance of chemical origin",
        name: "POPC liposomes",
        class: "Lipid assembly",
        assembly_type: "Liposome",
        components: [{}],
      },
      "Lipid assembly, Liposome, 1 component",
    ],
    [
      "Complex substance of industrial origin",
      {
        type: "Complex substance of industrial origin",
        name: "Whey sample",
        product: { id: "prod:1" },
      },
      "Whey",
    ],
  ];

  it.each(CASES)("shows the %s summary in Details", (_, entity, expected) => {
    setFakeVocabulary({
      "chemicals/chem:1": {
        title: "Water",
        customFields: { chemical_formula: "H2O" },
      },
      "organisms/taxid:1": { title: "Homo sapiens" },
      "body_fluids/bf:2": { title: "Serum" },
      "environment_types/env:1": { title: "Fresh water" },
      "products/prod:1": { title: "Whey" },
    });
    container = render([entity]);
    expect(rowCells()[3]).toBe(expected);
  });

  it("the expanded details do not repeat the row's Type and Name (P2-F1)", async () => {
    container = render([
      {
        id: "e-1",
        type: "Molecular assembly",
        name: "human Hemoglobin",
        molecular_weight: { value: 64.5, unit: "kDa" },
      },
    ]);
    await clickOn(
      container.querySelector('button[aria-label^="Show details of"]')
    );
    const details = container.querySelector(".mbdb-details");
    expect(details).not.toBeNull();
    // Type and Name are columns of the row above, so they are excluded
    expect(details.textContent).not.toContain("human Hemoglobin");
    expect(details.textContent).not.toContain("Molecular assembly");
    // ...but the entity's own fields are there
    expect(details.textContent).toContain("Molecular weight");
    expect(details.textContent).toContain("64.5 kDa");
  });

  it("a component's modal shows the entity crumb and 'Done, back to assembly' (Y14)", async () => {
    container = render([
      {
        id: "e-1",
        type: "Molecular assembly",
        name: "RNA polymerase",
        components: [
          {
            type: "Polymer",
            name: "alpha",
            copy_number: 2,
            polymer_type: "polypeptide(L)",
            expression_source_type: "Natively",
            molecular_weight: { value: 36, unit: "kDa" },
          },
        ],
      },
    ]);
    // open the entity modal, then the component modal inside it
    await clickOn(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const entityModal = document.body.querySelector(".ui.modal");
    await clickOn(
      [...entityModal.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const openModals = [...document.body.querySelectorAll(".ui.modal")];
    expect(openModals).toHaveLength(2);
    const inner = openModals[1];
    expect(inner.querySelector(".mbdb-modal-trail").textContent).toBe(
      "RNA polymerase (Molecular assembly) ›"
    );
    expect(
      [...inner.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Done")
      ).textContent
    ).toBe("Done, back to assembly");
  });
});

describe("the side list as a tree of entities and their components", () => {
  const component = (name) => ({
    type: "Polymer",
    name,
    copy_number: 1,
    polymer_type: "polypeptide(L)",
    expression_source_type: "Natively",
  });
  const twoAssemblies = () =>
    render([
      {
        id: "e-1",
        type: "Molecular assembly",
        name: "RNA polymerase",
        components: [component("alpha"), component("beta")],
      },
      {
        id: "e-2",
        type: "Molecular assembly",
        name: "Ribosome",
        components: [component("gamma")],
      },
    ]);
  const modals = () => [...document.body.querySelectorAll(".ui.modal")];
  const navButton = (modal, text) =>
    [...modal.querySelectorAll(".mbdb-modal-nav button")].find((b) =>
      b.textContent.includes(text)
    );
  const header = (modal) => modal.querySelector(".header").textContent;
  const openFirstEntity = async () =>
    clickOn(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );

  it("lists each entity's components under it in the entity modal", async () => {
    container = twoAssemblies();
    await openFirstEntity();
    const children = [
      ...modals()[0].querySelectorAll(".mbdb-modal-nav-child"),
    ].map((b) => b.textContent);
    expect(children).toEqual([
      "Componentalpha",
      "Componentbeta",
      "Componentgamma",
    ]);
  });

  it("the component modal takes the entity modal's place, as large as it", async () => {
    container = twoAssemblies();
    await openFirstEntity();
    await clickOn(navButton(modals()[0], "alpha"));
    const [entity, comp] = modals();
    expect(comp.classList.contains("large")).toBe(true);
    // one modal: the entity's hides behind the component's, until Done
    expect(entity.classList.contains("covered")).toBe(true);
    expect(comp.classList.contains("replaces-parent")).toBe(true);
    await clickOn(
      [...comp.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Done")
      )
    );
    expect(modals()).toHaveLength(1);
    expect(modals()[0].classList.contains("covered")).toBe(false);
    expect(comp.style.getPropertyValue("--mbdb-modal-depth")).toBe(
      entity.style.getPropertyValue("--mbdb-modal-depth")
    );
  });

  it("opens a component from the entity modal's tree, of another entity too", async () => {
    container = twoAssemblies();
    await openFirstEntity();
    await clickOn(navButton(modals()[0], "gamma"));
    const [entity, comp] = modals();
    expect(modals()).toHaveLength(2);
    expect(header(entity)).toContain("Ribosome");
    expect(header(comp)).toContain("Edit gamma");
  });

  it("the component modal shows the whole tree and jumps across entities", async () => {
    container = twoAssemblies();
    await openFirstEntity();
    await clickOn(navButton(modals()[0], "beta"));
    let inner = modals()[1];
    expect(
      inner.querySelector(".mbdb-modal-nav [aria-current]").textContent
    ).toBe("Componentbeta");
    expect(navButton(inner, "Ribosome")).toBeTruthy();
    // a sibling component: same nested modal
    await clickOn(navButton(inner, "alpha"));
    expect(header(modals()[1])).toContain("Edit alpha");
    // another entity's component: the entity switches beneath it
    await clickOn(navButton(modals()[1], "gamma"));
    expect(header(modals()[0])).toContain("Ribosome");
    expect(header(modals()[1])).toContain("Edit gamma");
    // an entity: back to the entity modal alone
    inner = modals()[1];
    await clickOn(navButton(inner, "RNA polymerase"));
    expect(modals()).toHaveLength(1);
    expect(header(modals()[0])).toContain("RNA polymerase");
  });
});

describe("ENTITY_TYPE_ORDER", () => {
  it("equals the model's Entity_base.type enum", () => {
    expect(ENTITY_TYPE_ORDER).toEqual(yamlEnum("Entity_base", "type"));
  });
});

describe("ENTITY_TYPES nouns (Y14)", () => {
  it("gives every type a short noun for the nested Done button", () => {
    const nouns = ENTITY_TYPE_ORDER.map((type) => ENTITY_TYPES[type]?.noun);
    expect(nouns).toEqual([
      "polymer",
      "chemical",
      "assembly",
      "substance",
      "substance",
      "substance",
      "substance",
    ]);
  });
});

describe("duplicateNames", () => {
  it.each([
    [[], []],
    [[{ name: "a" }, { name: "b" }], []],
    [[{ name: "a" }, { name: "a" }], ["a"]],
    [[{ name: "a" }, { name: "a" }, { name: "b" }], ["a"]],
    [[{ name: "a" }, { name: " a " }], ["a"]],
    [[{ name: "A" }, { name: "a" }], []],
    [[{}, { name: "  " }], []],
  ])("duplicateNames(%#)", (list, expected) => {
    expect([...duplicateNames(list)]).toEqual(expected);
  });
});
