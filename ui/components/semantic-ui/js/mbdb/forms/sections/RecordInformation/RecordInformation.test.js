import React from "react";
import { act, Simulate } from "react-dom/test-utils";
import { ReviewModeProvider } from "mbdb-semantic-ui-react";
import {
  renderInForm,
  unmountForm,
  clickOn,
  typeInto,
  ValueProbe,
  readProbe,
  setFakeUiModel,
  setFormConfigExtras,
  setFakeVocabulary,
  setFakeVocabularyPicks,
  yamlEnum,
  yamlProperties,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { RecordInformationSectionComponent } from "./RecordInformation";
import { PUBLICATION_TYPES, DEGREE_TYPES } from "./AssociatedPublicationForm";
import { PERSON_GROUPS } from "./PersonForm";

// buildUID lives in react-searchkit, whose d3 dependency (ESM) Jest cannot
// load. The section is the one module that imports it, so it is mocked here.
jest.mock("react-searchkit", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockReactSearchkit()
);

// The section composes vocabulary pickers (affiliations, funders, awards), so
// the same one-fake-per-layer setup as the entity tests is needed.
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

// Client-only row keys (jsdom has no WebCrypto).
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

const GP = "metadata.general_parameters";
const TITLE_PATH = `${GP}.record_information.title`;
const PUBLICATION_PATH = `${GP}.associated_publication`;
const DEPOSITORS_PATH = `${GP}.depositors`;
const FUNDING_REFERENCES_PATH = `${GP}.funding_references`;

let container;

beforeEach(() => {
  setFakeUiModel({});
  setFakeVocabulary({});
  setFakeVocabularyPicks();
});

afterEach(() => {
  unmountForm(container);
  container = null;
});

const section = () => (
  <RecordInformationSectionComponent
    formConfig={{ overridableIdPrefix: "mbdb" }}
  />
);

const record = (recordInformation, publication) => ({
  metadata: {
    general_parameters: {
      ...(recordInformation !== undefined
        ? { record_information: recordInformation }
        : {}),
      ...(publication !== undefined
        ? { associated_publication: publication }
        : {}),
    },
  },
});

const render = (initialValues, opts = {}, probePath = PUBLICATION_PATH) =>
  renderInForm(
    <>
      {section()}
      <ValueProbe path={probePath} />
    </>,
    { initialValues, ...opts }
  );

const addBtn = () =>
  [...container.querySelectorAll("button")].find((b) =>
    b.textContent.includes("Add Associated publication")
  );

// A button by its exact text (e.g. "Add contributor", "Add funding reference").
const addTextBtn = (label) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent === label
  );

const editBtn = () =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent === "Edit"
  );

const modal = () => document.body.querySelector(".ui.modal");

// An input by its fieldPath (the blocks render id={fieldPath}; dots are not
// selector-safe, so getElementById).
const field = (name) => document.getElementById(`${PUBLICATION_PATH}.${name}`);

const modalButton = (label) =>
  [...modal().querySelectorAll("button")].find((b) => b.textContent === label);

// Pick a type from the modal's Type dropdown (the first .ui.dropdown).
const pickType = async (type) => {
  const typeDropdown = modal().querySelector(".ui.dropdown");
  await clickOn(typeDropdown);
  const item = [...typeDropdown.querySelectorAll(".menu .item")].find(
    (el) => el.textContent.trim() === type
  );
  await clickOn(item);
};

describe("RecordInformationSection", () => {
  it("renders the record Title field, required, with its help", () => {
    container = render(record({ title: "MST of hemoglobin" }));
    const input = document.getElementById(TITLE_PATH);
    expect(input).not.toBeNull();
    expect(input.value).toBe("MST of hemoglobin");
    expect(container.textContent).toContain("Title");
    expect(container.textContent).toContain(
      "Short descriptive title of the record"
    );
  });

  it("shows the Add button when the publication is absent", () => {
    container = render(undefined);
    expect(addBtn()).toBeDefined();
    expect(editBtn()).toBeUndefined();
  });

  it("Add seeds Article, opens the modal with Pid, Title and Journal", async () => {
    container = render(undefined);
    await clickOn(addBtn());
    expect(readProbe(container)).toEqual({ type: "Article" });
    expect(modal()).not.toBeNull();
    // the base fields and the Article-specific Journal are in the modal
    expect(field("pid")).not.toBeNull();
    expect(field("title")).not.toBeNull();
    expect(field("journal")).not.toBeNull();
    expect(modal().textContent).toContain("Pid");
    expect(modal().textContent).toContain("Journal");
  });

  it("writes the typed Pid and Journal through Done", async () => {
    container = render(undefined);
    await clickOn(addBtn());
    await typeInto(field("pid"), "doi:10.1038/s41592");
    await typeInto(field("journal"), "Nature Methods");
    await clickOn(modalButton("Done"));
    expect(modal()).toBeNull();
    expect(readProbe(container)).toEqual({
      type: "Article",
      pid: "doi:10.1038/s41592",
      journal: "Nature Methods",
    });
  });

  it("Cancel restores the snapshot taken on Edit", async () => {
    container = render(
      record(undefined, {
        type: "Article",
        pid: "doi:10.1038/s41592",
        journal: "Nature Methods",
      })
    );
    await clickOn(editBtn());
    await typeInto(field("pid"), "x");
    await clickOn(modalButton("Cancel"));
    expect(readProbe(container)).toEqual({
      type: "Article",
      pid: "doi:10.1038/s41592",
      journal: "Nature Methods",
    });
  });

  it("shows the summary row (pid, title, type) when present", () => {
    container = render(
      record(undefined, {
        type: "Article",
        pid: "doi:10.1038/s41592",
        title: "Hemoglobin by MST",
      })
    );
    const row = container.querySelector("tbody tr");
    const cells = [...row.querySelectorAll("td")].map((td) =>
      td.textContent.trim()
    );
    expect(cells).toContain("doi:10.1038/s41592");
    expect(cells).toContain("Hemoglobin by MST");
    expect(cells).toContain("Article");
  });
});

describe("AssociatedPublication type-specific fields", () => {
  it.each([
    ["Article", { type: "Article" }, "journal", "publisher"],
    ["Book", { type: "Book" }, "publisher", "journal"],
  ])(
    "%s shows its own field and not the other's",
    async (_, pub, own, other) => {
      container = render(record(undefined, pub));
      await clickOn(editBtn());
      expect(field(own)).not.toBeNull();
      expect(field(other)).toBeNull();
    }
  );

  it("Thesis shows the degree type dropdown", async () => {
    container = render(record(undefined, { type: "Thesis" }));
    await clickOn(editBtn());
    expect(field("degree_type")).not.toBeNull();
    expect(modal().textContent).toContain("Degree type");
  });

  it("a type change asks for confirmation, keeps pid and title, drops the rest", async () => {
    container = render(
      record(undefined, {
        type: "Article",
        pid: "doi:10.1038/s41592",
        title: "Hemoglobin by MST",
        journal: "Nature Methods",
      })
    );
    await clickOn(editBtn());
    await pickType("Book");
    const confirm = [...document.body.querySelectorAll(".ui.modal")].find((m) =>
      m.textContent.includes("will be removed")
    );
    expect(confirm).toBeDefined();
    // not applied until confirmed
    expect(readProbe(container).type).toBe("Article");
    await clickOn(
      [...confirm.querySelectorAll("button")].find(
        (b) => b.textContent === "Change"
      )
    );
    expect(readProbe(container)).toEqual({
      type: "Book",
      pid: "doi:10.1038/s41592",
      title: "Hemoglobin by MST",
    });
  });
});

describe("model agreement", () => {
  it("PUBLICATION_TYPES equals the model's Publication_base.type enum", () => {
    expect(PUBLICATION_TYPES).toEqual(yamlEnum("Publication_base", "type"));
  });

  it("DEGREE_TYPES equals the model's Thesis.degree_type enum", () => {
    expect(DEGREE_TYPES).toEqual(yamlEnum("Thesis", "degree_type"));
  });

  it("PERSON_GROUPS covers every property of the model's Person", () => {
    const covered = PERSON_GROUPS.flatMap((g) => g.fields).map((entry) =>
      typeof entry === "string" ? entry : entry.field
    );
    expect(covered).toEqual(yamlProperties("Person"));
  });
});

describe("Depositors", () => {
  const depositorInput = (person, name) =>
    document.getElementById(`${DEPOSITORS_PATH}.${person}.${name}`);

  it("shows Add buttons and opens the person form in a modal", async () => {
    container = render(undefined);
    expect(depositorInput("depositor", "given_name")).toBeNull();
    expect(addTextBtn("Add Principal contact")).toBeDefined();
    await clickOn(addTextBtn("Add Depositor"));
    expect(depositorInput("depositor", "given_name")).not.toBeNull();
    expect(depositorInput("depositor", "family_name")).not.toBeNull();
    // the ORCID boxes and the affiliations plus button
    expect(modal().querySelectorAll(".mbdb-orcid-box")).toHaveLength(16);
    expect(modal().textContent).toContain("Identifiers");
    expect(modal().textContent).toContain("Add affiliation");
  });

  it("Add Depositor starts from the signed-in user, Add Principal contact empty", async () => {
    setFormConfigExtras({
      current_user_person: {
        given_name: "Jan",
        family_name: "Novák",
        identifiers: ["orcid:0000-0002-1825-0097"],
      },
    });
    try {
      container = render(undefined, {}, DEPOSITORS_PATH);
      await clickOn(addTextBtn("Add Depositor"));
      expect(depositorInput("depositor", "given_name").value).toBe("Jan");
      await clickOn(modalButton("Done"));
      await clickOn(addTextBtn("Add Principal contact"));
      expect(depositorInput("principal_contact", "given_name").value).toBe("");
      await clickOn(modalButton("Done"));
      expect(readProbe(container).depositor).toEqual({
        given_name: "Jan",
        family_name: "Novák",
        identifiers: ["orcid:0000-0002-1825-0097"],
      });
    } finally {
      setFormConfigExtras();
    }
  });

  it("Same as depositor copies the depositor into the principal contact", async () => {
    container = render(undefined, {}, DEPOSITORS_PATH);
    // no depositor yet: nothing to copy
    expect(addTextBtn("Same as depositor")).toBeUndefined();
    await clickOn(addTextBtn("Add Depositor"));
    await typeInto(depositorInput("depositor", "given_name"), "Max");
    await typeInto(depositorInput("depositor", "family_name"), "Mustermann");
    await clickOn(modalButton("Done"));
    await clickOn(addTextBtn("Same as depositor"));
    expect(readProbe(container).principal_contact).toEqual({
      given_name: "Max",
      family_name: "Mustermann",
    });
    // filled in: the button is gone, the copy is edited as any person
    expect(addTextBtn("Same as depositor")).toBeUndefined();
  });

  it("a stored depositor shows its names and edits through the modal", async () => {
    container = render(
      {
        metadata: {
          general_parameters: {
            depositors: {
              depositor: { given_name: "Max", family_name: "Mustermann" },
            },
          },
        },
      },
      {},
      `${DEPOSITORS_PATH}.depositor`
    );
    expect(container.querySelector("tbody tr").textContent).toContain(
      "Mustermann"
    );
    await clickOn(editBtn());
    await typeInto(depositorInput("depositor", "given_name"), "Moritz");
    await clickOn(modalButton("Cancel"));
    expect(readProbe(container)).toEqual({
      given_name: "Max",
      family_name: "Mustermann",
    });
  });

  it("writes the typed depositor and principal contact names", async () => {
    container = render(undefined, {}, DEPOSITORS_PATH);
    await clickOn(addTextBtn("Add Depositor"));
    await typeInto(depositorInput("depositor", "given_name"), "Max");
    await typeInto(depositorInput("depositor", "family_name"), "Mustermann");
    await clickOn(modalButton("Done"));
    await clickOn(addTextBtn("Add Principal contact"));
    await typeInto(depositorInput("principal_contact", "given_name"), "Josiah");
    await clickOn(modalButton("Done"));
    expect(readProbe(container)).toEqual({
      depositor: { given_name: "Max", family_name: "Mustermann" },
      principal_contact: { given_name: "Josiah" },
    });
  });

  describe("ORCID prefill", () => {
    const DEPOSITOR_ORCID = "0000-0002-1825-0097";

    const orcidBoxes = () => [
      ...modal().querySelectorAll(".mbdb-orcid-box input"),
    ];
    const prefillBtn = () =>
      [...modal().querySelectorAll("button")].find((b) =>
        b.textContent.includes("Prefill from ORCID")
      );
    const removeBtn = () =>
      [...modal().querySelectorAll("button")].find(
        (b) => b.textContent === "Remove"
      );

    const typeOrcid = async (digits) => {
      const boxes = orcidBoxes();
      for (let i = 0; i < digits.length; i += 1) {
        // eslint-disable-next-line no-await-in-loop -- one box per tick
        await typeInto(boxes[i], digits[i]);
      }
    };

    const orcidResponse = (body, ok = true, status = 200) => ({
      ok,
      status,
      json: () => Promise.resolve(body),
    });

    const carberry = {
      person: {
        name: {
          "given-names": { value: "Josiah" },
          "family-name": { value: "Carberry" },
        },
      },
    };

    afterEach(() => {
      delete global.fetch;
    });

    it("shows no Prefill button until all 16 digits are typed", async () => {
      container = render(undefined, {}, `${DEPOSITORS_PATH}.depositor`);
      await clickOn(addTextBtn("Add Depositor"));
      await typeOrcid("000000021825009");
      expect(prefillBtn()).toBeUndefined();
      await typeInto(orcidBoxes()[15], "7");
      expect(prefillBtn()).toBeDefined();
    });

    it("Prefill fetches the ORCID API and fills the names and identifier", async () => {
      global.fetch = jest.fn().mockResolvedValue(orcidResponse(carberry));
      container = render(undefined, {}, `${DEPOSITORS_PATH}.depositor`);
      await clickOn(addTextBtn("Add Depositor"));
      await typeOrcid(DEPOSITOR_ORCID.replace(/-/g, ""));
      await clickOn(prefillBtn());
      expect(global.fetch).toHaveBeenCalledWith(
        `https://pub.orcid.org/v3.0/${DEPOSITOR_ORCID}`,
        { headers: { Accept: "application/json" } }
      );
      expect(readProbe(container)).toEqual({
        given_name: "Josiah",
        family_name: "Carberry",
        identifiers: [`orcid:${DEPOSITOR_ORCID}`],
      });
    });

    it("Prefill adds the current employments matched to ROR as affiliations", async () => {
      const employment = (name, org, endDate = null) => ({
        "employment-summary": {
          "end-date": endDate,
          organization: { name, "disambiguated-organization": org },
        },
      });
      const ror = (id) => ({
        "disambiguated-organization-identifier": `https://ror.org/${id}`,
        "disambiguation-source": "ROR",
      });
      const record = {
        ...carberry,
        "activities-summary": {
          employments: {
            "affiliation-group": [
              { summaries: [employment("Brown", ror("05dxps055"))] },
              // a duplicate and a past job are skipped
              { summaries: [employment("Brown", ror("05dxps055"))] },
              { summaries: [employment("Old", ror("0old0"), { year: {} })] },
              // unlinked: asked of ROR matching; only a sure match is added
              { summaries: [employment("Typed In Institute")] },
              { summaries: [employment("Department of Chemistry")] },
            ],
          },
        },
      };
      global.fetch = jest.fn((url) => {
        if (url.startsWith("https://pub.orcid.org"))
          return Promise.resolve(orcidResponse(record));
        return Promise.resolve(
          url.includes("Typed%20In")
            ? orcidResponse({ id: "0typed", title_l10n: "Typed In (ROR)" })
            : orcidResponse({}, false, 404)
        );
      });
      container = render(undefined, {}, `${DEPOSITORS_PATH}.depositor`);
      await clickOn(addTextBtn("Add Depositor"));
      await typeOrcid(DEPOSITOR_ORCID.replace(/-/g, ""));
      await clickOn(prefillBtn());
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/ror/match?affiliation=Typed%20In%20Institute",
        { headers: { Accept: "application/json" } }
      );
      expect(readProbe(container).affiliations).toEqual([
        { id: "05dxps055" },
        { id: "0typed" },
      ]);
      expect(modal().textContent).toContain("Typed In (ROR)");
    });

    it("a failed lookup shows the error and writes nothing", async () => {
      global.fetch = jest.fn().mockResolvedValue(orcidResponse({}, false, 404));
      container = render(undefined, {}, `${DEPOSITORS_PATH}.depositor`);
      await clickOn(addTextBtn("Add Depositor"));
      await typeOrcid(DEPOSITOR_ORCID.replace(/-/g, ""));
      await clickOn(prefillBtn());
      expect(modal().textContent).toContain(
        `No ORCID record for ${DEPOSITOR_ORCID}`
      );
      expect(readProbe(container)).toEqual({});
    });

    it("a stored ORCID fills the boxes and Remove clears the prefill", async () => {
      container = render(
        {
          metadata: {
            general_parameters: {
              depositors: {
                depositor: {
                  given_name: "Josiah",
                  family_name: "Carberry",
                  identifiers: [`orcid:${DEPOSITOR_ORCID}`],
                },
              },
            },
          },
        },
        {},
        `${DEPOSITORS_PATH}.depositor`
      );
      await clickOn(editBtn());
      expect(
        orcidBoxes()
          .map((b) => b.value)
          .join("")
      ).toBe(DEPOSITOR_ORCID.replace(/-/g, ""));
      await clickOn(removeBtn());
      expect(readProbe(container)).toBeNull();
      expect(orcidBoxes().every((b) => b.value === "")).toBe(true);
    });
  });

  it("Add contributor opens the person modal and Done writes the row", async () => {
    container = render(
      {
        metadata: {
          general_parameters: {
            depositors: { depositor: { given_name: "Max" } },
          },
        },
      },
      {},
      `${DEPOSITORS_PATH}.contributors`
    );
    await clickOn(addTextBtn("Add contributor"));
    await typeInto(
      document.getElementById(`${DEPOSITORS_PATH}.contributors.0.given_name`),
      "Jane"
    );
    await typeInto(
      document.getElementById(`${DEPOSITORS_PATH}.contributors.0.family_name`),
      "Doe"
    );
    await clickOn(modalButton("Done"));
    expect(modal()).toBeNull();
    expect(readProbe(container)).toEqual([
      { given_name: "Jane", family_name: "Doe" },
    ]);
    // the summary row shows both name columns
    const cells = [
      // the first row is the depositor's
      ...container.querySelectorAll("tbody tr")[1].querySelectorAll("td"),
    ].map((td) => td.textContent.trim());
    expect(cells).toContain("Jane");
    expect(cells).toContain("Doe");
  });

  it("a stored contributor shows its names and edits through the modal", async () => {
    container = render(
      {
        metadata: {
          general_parameters: {
            depositors: {
              contributors: [{ given_name: "Jane", family_name: "Doe" }],
            },
          },
        },
      },
      {},
      `${DEPOSITORS_PATH}.contributors`
    );
    const cells = [
      ...container.querySelector("tbody tr").querySelectorAll("td"),
    ].map((td) => td.textContent.trim());
    expect(cells).toContain("Jane");
    expect(cells).toContain("Doe");
    await clickOn(editBtn());
    await typeInto(
      document.getElementById(`${DEPOSITORS_PATH}.contributors.0.given_name`),
      "Janet"
    );
    await clickOn(modalButton("Done"));
    expect(readProbe(container)).toEqual([
      { given_name: "Janet", family_name: "Doe" },
    ]);
  });

  it("an affiliation pick inside the person modal writes { id }", async () => {
    setFakeVocabularyPicks({
      affiliations: { id: "02hpadn98", title_l10n: "Masaryk University" },
    });
    container = render(
      undefined,
      {},
      `${DEPOSITORS_PATH}.depositor.affiliations`
    );
    await clickOn(addTextBtn("Add Depositor"));
    await clickOn(
      [...modal().querySelectorAll("button")].find(
        (b) => b.textContent === "Add affiliation"
      )
    );
    const pick = document.querySelector('[data-testid="pick"]');
    const affiliationModal = pick.closest(".ui.modal");
    await clickOn(pick);
    await clickOn(
      [...affiliationModal.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Done")
      )
    );
    expect(readProbe(container)).toEqual([{ id: "02hpadn98" }]);
  });

  it("a stored affiliation shows its title in the person modal", async () => {
    setFakeVocabulary({
      "affiliations/02hpadn98": { title: "Masaryk University" },
    });
    container = render({
      metadata: {
        general_parameters: {
          depositors: {
            depositor: { affiliations: [{ id: "02hpadn98" }] },
          },
        },
      },
    });
    await clickOn(editBtn());
    expect(modal().textContent).toContain("Masaryk University");
  });
});

describe("FundingReferences", () => {
  const funding = (...references) => ({
    metadata: { general_parameters: { funding_references: references } },
  });
  const buttons = (text) =>
    [...container.querySelectorAll("button")].filter(
      (b) => b.textContent === text
    );

  it("a grant shows its title and number, its funder below", () => {
    container = render(
      funding({
        funder: { id: "05k73zm37", name: "Academy of Finland" },
        award: { id: "05k73zm37::213912", number: "213912", title: "PLTP" },
      })
    );
    const item = container.querySelector(".deposit-drag-listitem");
    expect(item.querySelector(".header").textContent).toContain("PLTP");
    expect(item.querySelector(".header .label").textContent).toBe("213912");
    expect(item.querySelector(".description").textContent).toBe(
      "Academy of Finland"
    );
    expect(buttons("Edit")).toHaveLength(1);
    expect(buttons("Remove")).toHaveLength(1);
  });

  it("an award with a number only (rdm12) keeps the number under its funder", () => {
    container = render(
      funding({
        funder: { id: "01pv73b02", name: "Czech Science Foundation" },
        award: { number: "GA20-12345S" },
      })
    );
    const header = container.querySelector(".deposit-drag-listitem .header");
    expect(header.textContent).toContain("Czech Science Foundation");
    expect(header.querySelector(".label").textContent).toBe("GA20-12345S");
  });

  it("a funder stored by its id shows its name", () => {
    setFakeVocabulary({
      "funders/01pv73b02": { title: "Czech Science Foundation" },
    });
    container = render(
      funding({ funder: { id: "01pv73b02" }, award: { number: "GA20-12345S" } })
    );
    expect(container.textContent).toContain("Czech Science Foundation");
  });

  it("Remove removes the grant", async () => {
    container = render(
      funding({
        funder: { id: "05k73zm37", name: "Academy of Finland" },
        award: { number: "1" },
      }),
      {},
      FUNDING_REFERENCES_PATH
    );
    await clickOn(buttons("Remove")[0]);
    expect(readProbe(container)).toEqual([]);
  });

  it("Add custom adds a grant with a funder from ROR and its number", async () => {
    setFakeVocabularyPicks({
      funders: { id: "01pv73b02", title_l10n: "Czech Science Foundation" },
    });
    container = render(undefined, {}, FUNDING_REFERENCES_PATH);
    await clickOn(buttons("Add custom")[0]);
    // the funder picker is MBDB's (ROR and its own funders), not invenio's
    const picker = modal().querySelector('[data-testid="picker"]');
    expect(picker.dataset.path).toBe("selectedFunding.funder");
    await clickOn(picker.querySelector('[data-testid="pick"]'));
    // invenio's TextField: formik reads the input's name from the event target itself
    const number = document.getElementById("selectedFunding.award.number");
    number.value = "GA20-12345S";
    await act(async () => Simulate.change(number));
    await clickOn(modalButton("Add"));
    expect(readProbe(container)).toEqual([
      { funder: { id: "01pv73b02" }, award: { number: "GA20-12345S" } },
    ]);
  });

  it("review mode shows the grants without the buttons", () => {
    container = renderInForm(
      <ReviewModeProvider review>{section()}</ReviewModeProvider>,
      {
        initialValues: funding({
          funder: { id: "05k73zm37", name: "Academy of Finland" },
          award: { id: "05k73zm37::213912", number: "213912", title: "PLTP" },
        }),
      }
    );
    expect(
      container.querySelector(".mbdb-funding-cards").textContent
    ).toContain("PLTP");
    expect(container.textContent).toContain("Academy of Finland");
    expect(buttons("Add")).toHaveLength(0);
    expect(buttons("Remove")).toHaveLength(0);
  });
});
