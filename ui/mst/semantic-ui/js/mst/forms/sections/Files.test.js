import React from "react";
import PropTypes from "prop-types";
import {
  renderInForm,
  unmountForm,
  setFakeUiModel,
  setFakeVocabulary,
  clickOn,
  typeInto,
  setStructuredUiModel,
  realUiModel,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { act, Simulate } from "react-dom/test-utils";
import { httpApplicationJson } from "@js/oarepo_ui/util";
import { EditFileModal } from "./Files";

// eslint-disable-next-line no-restricted-syntax -- the shared mockOarepoForms() factory
jest.mock("@js/oarepo_ui/forms", () => ({
  ...jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms(),
  FormConfigProvider: ({ children }) => children,
  computeFilesSectionCompletion: () => ({}),
}));
jest.mock("@js/oarepo_ui/util", () => ({
  httpApplicationJson: { put: jest.fn(), get: jest.fn() },
}));
jest.mock("@js/invenio_rdm_records/src/deposit/state/actions", () => ({}));
// row keys (jsdom has no WebCrypto)
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);
// Uppy is ESM, which Jest cannot load; the modal does not upload
jest.mock("./uploader", () => ({ startUpload: jest.fn() }));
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

let container;
beforeEach(() => {
  setFakeVocabulary();
  setStructuredUiModel(realUiModel());
  setFakeUiModel({});
  httpApplicationJson.put.mockResolvedValue({});
});
afterEach(() => {
  setStructuredUiModel();
  unmountForm(container);
  container = null;
});

const file = (key, steps = []) => ({
  key,
  links: { self: `/files/${key}` },
  metadata: { processing_steps: steps },
});
const FILES = [
  file("a.csv", [{ name: "Fit", description: "Kd fit" }]),
  file("b.csv", [{ name: "Smooth" }, { name: "Crop" }]),
];

const modals = () => [...document.body.querySelectorAll(".ui.modal")];
const navButton = (modal, text) =>
  [...modal.querySelectorAll(".mbdb-modal-nav button")].find((b) =>
    b.textContent.includes(text)
  );
const header = (modal) => modal.querySelector(".header").textContent;

// FilesTable's state, as a tiny host
const onReplace = jest.fn(() => null);
const Host = ({ start = 0 }) => {
  const [editing, setEditing] = React.useState(FILES[start]);
  const [pendingStep, setPendingStep] = React.useState(null);
  return editing ? (
    <EditFileModal
      key={editing.key}
      file={editing}
      files={FILES}
      onClose={() => setEditing(null)}
      onSaved={() => {}}
      onReplace={onReplace}
      onSwitch={(f, step) => {
        setEditing(f);
        setPendingStep(step);
      }}
      pendingStep={pendingStep}
      setPendingStep={setPendingStep}
    />
  ) : null;
};

Host.propTypes = { start: PropTypes.number };

describe("the files side list", () => {
  it("lists the files with their processing steps", async () => {
    container = renderInForm(<Host />);
    const nav = modals()[0].querySelector(".mbdb-modal-nav");
    expect(nav.querySelector(".mbdb-modal-nav-title").textContent).toBe(
      "Files"
    );
    expect(
      [...nav.querySelectorAll(".mbdb-modal-nav-child")].map(
        (b) => b.textContent
      )
    ).toEqual([
      "Processing stepFit",
      "Processing stepSmooth",
      "Processing stepCrop",
    ]);
  });

  it("switches files without saving an unchanged one, and opens another file's step", async () => {
    container = renderInForm(<Host />);
    await clickOn(navButton(modals()[0], "Crop"));
    expect(httpApplicationJson.put).not.toHaveBeenCalled();
    expect(header(modals()[0])).toContain("Edit b.csv");
    expect(modals()).toHaveLength(2);
    expect(header(modals()[1])).toContain("Crop");
    expect(modals()[0].classList.contains("covered")).toBe(true);
    // from the step, back to the other file
    await clickOn(navButton(modals()[1], "a.csv"));
    expect(modals()).toHaveLength(1);
    expect(header(modals()[0])).toContain("Edit a.csv");
  });

  it("saves a changed file before switching", async () => {
    container = renderInForm(<Host />);
    await typeInto(
      modals()[0].querySelector('[name="metadata.description"]'),
      "raw data"
    );
    await clickOn(navButton(modals()[0], "b.csv"));
    expect(httpApplicationJson.put).toHaveBeenCalledWith(
      "/files/a.csv",
      expect.objectContaining({
        metadata: expect.objectContaining({ description: "raw data" }),
      })
    );
    expect(header(modals()[0])).toContain("Edit b.csv");
  });

  it("stays on a changed file that cannot be saved, and says why", async () => {
    // b.csv's steps have no description: required
    container = renderInForm(<Host start={1} />);
    await typeInto(
      modals()[0].querySelector('[name="metadata.description"]'),
      "raw data"
    );
    await clickOn(navButton(modals()[0], "a.csv"));
    expect(httpApplicationJson.put).not.toHaveBeenCalled();
    expect(header(modals()[0])).toContain("Edit b.csv");
    expect(modals()[0].querySelector(".message").textContent).toContain(
      "required details"
    );
  });
});

describe("replacing a file", () => {
  const choose = async (input, f) => {
    await act(async () => {
      Simulate.change(input, { target: { files: [f] } });
    });
  };

  it("hands the new file and the details over, and closes", async () => {
    container = renderInForm(<Host />);
    const f = new File(["x"], "a2.csv");
    await choose(modals()[0].querySelector("#mbdb-replace-file"), f);
    expect(onReplace).toHaveBeenCalledWith(
      FILES[0],
      f,
      expect.objectContaining({ processing_steps: expect.any(Array) })
    );
    expect(modals()).toHaveLength(0);
  });

  it("stays open and says why when refused", async () => {
    onReplace.mockReturnValueOnce("There already is a file named b.csv.");
    container = renderInForm(<Host />);
    await choose(
      modals()[0].querySelector("#mbdb-replace-file"),
      new File(["x"], "b.csv")
    );
    expect(modals()[0].querySelector(".message").textContent).toContain(
      "already is a file"
    );
  });
});
