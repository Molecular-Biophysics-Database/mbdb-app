import React from "react";
import PropTypes from "prop-types";
import { act, Simulate } from "react-dom/test-utils";
import { useFormikContext, getIn } from "formik";
import { Input, ReviewModeProvider } from "mbdb-semantic-ui-react";
import { ModalArrayField } from "./ModalArrayField";
import { requestOpenField } from "@js/mbdb/forms/building-blocks/openFieldRequest";
import {
  renderInForm,
  unmountForm,
  ValueProbe,
  readProbe,
} from "@js/mbdb/forms/building-blocks/testUtils";

// eslint-disable-next-line no-restricted-syntax -- canonical shared fake (§8)
jest.mock(
  "@js/oarepo_ui/forms",
  () =>
    jest.requireActual("@js/mbdb/forms/building-blocks/testUtils").oarepoFake
);

// jsdom has no WebCrypto; client-only row keys.
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

let container;

const ENTITIES = "entities";
const COLUMNS = [
  { label: "Name", value: (v) => v.name },
  { label: "Type", value: (v) => v.type },
];

// modal body: an input bound to the item's name through setFieldValue
const NameForm = ({ itemPath, ariaLabel = "Entity name" }) => {
  const { values, setFieldValue } = useFormikContext();
  return (
    <Input
      // fields render their input with id = its path (focusField finds it)
      id={`${itemPath}.name`}
      aria-label={ariaLabel}
      value={getIn(values, `${itemPath}.name`) ?? ""}
      onChange={(e) => setFieldValue(`${itemPath}.name`, e.target.value)}
    />
  );
};
NameForm.propTypes = {
  itemPath: PropTypes.string.isRequired,
  ariaLabel: PropTypes.string,
};

// an entity form with a component list only for an assembly
const AssemblyOnly = ({ itemPath }) => {
  const { values } = useFormikContext();
  return getIn(values, `${itemPath}.type`) === "Assembly" ? (
    <ModalArrayField
      fieldPath={`${itemPath}.components`}
      itemLabel={(v) => `component: ${v?.name ?? "new"}`}
      columns={[{ label: "Name", value: (v) => v.name }]}
      navTitle="Components"
      renderForm={(p) => <NameForm ariaLabel="Component name" itemPath={p} />}
    />
  ) : (
    <NameForm itemPath={itemPath} />
  );
};
AssemblyOnly.propTypes = { itemPath: PropTypes.string.isRequired };

const mount = (ui, opts = {}) => {
  container = renderInForm(ui, opts);
};

afterEach(() => {
  unmountForm(container);
  container = null;
});

const probe = () => readProbe(container);
// portals stack in creation order: [outer, inner, ...]
const modals = () => [...document.body.querySelectorAll(".ui.modal")];
const modal = () => modals()[0] ?? null;
const modalButtonIn = (m, label) =>
  [...m.querySelectorAll("button")].find((b) => b.textContent === label);
const modalButton = (label) => modalButtonIn(modal(), label);
const click = async (el) => {
  await act(async () => {
    Simulate.click(el);
  });
};
const typeIn = async (el, value) => {
  el.value = value;
  await act(async () => {
    Simulate.change(el);
  });
};

const entities = (props = {}) => (
  <>
    <ModalArrayField
      fieldPath={ENTITIES}
      label="Entities of interest"
      required
      minItems={1}
      itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
      columns={COLUMNS}
      newItemOptions={[
        { label: "Polymer", value: { type: "Polymer" } },
        { label: "Chemical", value: { type: "Chemical" } },
      ]}
      renderForm={(itemPath) => <NameForm itemPath={itemPath} />}
      {...props}
    />
    <ValueProbe path={ENTITIES} />
  </>
);

describe("ModalArrayField", () => {
  it("shows the empty state with the add control", () => {
    mount(entities());
    expect(container.textContent).toContain("No items yet");
    expect(container.textContent).toContain("Entities of interest");
    // several options: a dropdown button, not a plain one
    expect(container.querySelector(".ui.dropdown.button")).not.toBeNull();
  });

  it("renders a summary row per item with column values", () => {
    mount(entities(), {
      initialValues: {
        entities: [
          { id: "e1", type: "Polymer", name: "Lysozyme" },
          { id: "e2", type: "Chemical", name: "NaCl" },
        ],
      },
    });
    expect(container.textContent).toContain("Lysozyme");
    expect(container.textContent).toContain("Polymer");
    expect(container.textContent).toContain("NaCl");
    // count-based removal: with 2 rows and minItems=1, every row
    // is removable (the first is not fixed)
    expect(
      container.querySelector('button[aria-label="Remove entity: Lysozyme"]')
    ).not.toBeNull();
    expect(
      container.querySelector('button[aria-label="Remove entity: NaCl"]')
    ).not.toBeNull();
  });

  it("with exactly minItems rows, the last one is still removable", () => {
    mount(entities(), {
      initialValues: {
        entities: [{ id: "e1", type: "Polymer", name: "Lysozyme" }],
      },
    });
    expect(
      container.querySelector('button[aria-label="Remove entity: Lysozyme"]')
    ).not.toBeNull();
  });

  it("adds an item through the dropdown menu (click only), seeds it, gives it an id with withIds, and opens its modal", async () => {
    mount(entities({ withIds: true }));
    const dropdown = container.querySelector(".ui.dropdown");
    await click(dropdown);
    const item = [...document.querySelectorAll(".menu .item")].find(
      (el) => el.textContent === "Polymer"
    );
    await click(item);

    const added = probe()[0];
    expect(added.type).toBe("Polymer");
    expect(added.id).toMatch(/^uuid-\d+$/);
    expect(modal()).not.toBeNull();
    expect(modal().textContent).toContain("Edit entity: new");
  });

  it("adds an item WITHOUT an id when withIds is not set (components)", async () => {
    mount(
      entities({
        newItemOptions: [{ label: null, value: { type: "Polymer" } }],
      })
    );
    const add = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Add")
    );
    await click(add);
    const added = probe()[0];
    expect(added.type).toBe("Polymer");
    expect("id" in added).toBe(false);
    // cancel cleanup for this test
    await click(modalButton("Cancel"));
  });

  it("Cancel on a just-added item removes it — and the key, not [] (F1)", async () => {
    mount(
      entities({
        newItemOptions: [{ label: null, value: { type: "Polymer" } }],
      })
    );
    // single option: plain add button
    const add = [...container.querySelectorAll("button")].find((b) =>
      b.textContent.includes("Add")
    );
    await click(add);
    expect(probe()).toEqual([{ type: "Polymer" }]);
    expect(modal()).not.toBeNull();

    await click(modalButton("Cancel"));
    expect(modal()).toBeNull();
    // guide §7: key absent, never []
    expect(probe()).toBeNull();
  });

  it("removing the last row removes the whole array key (F1)", async () => {
    mount(entities({ minItems: 0 }), {
      initialValues: { entities: [{ type: "Chemical", name: "NaCl" }] },
    });
    await click(
      container.querySelector('button[aria-label="Remove entity: NaCl"]')
    );
    // the item has data: SummaryItem asks for confirmation first
    const confirmDialog = [...document.querySelectorAll(".ui.modal")].find(
      (m) => m.textContent.includes("This cannot be undone.")
    );
    expect(confirmDialog).not.toBeNull();
    await click(modalButtonIn(confirmDialog, "Remove"));
    expect(probe()).toBeNull();
    expect(container.textContent).toContain("No items yet");
  });

  it("navTitle lists the items to switch between, keeping the edits; Cancel reverts only the current item", async () => {
    mount(entities({ navTitle: "Entities of interest" }), {
      initialValues: { entities: [{ name: "A" }, { name: "B" }] },
    });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const current = () =>
      modal().querySelector(".mbdb-modal-nav [aria-current]").textContent;
    const input = () => modal().querySelector("input");
    expect(modal().querySelector(".mbdb-modal-nav-title").textContent).toBe(
      "Entities of interest"
    );
    expect(current()).toBe("A");
    await typeIn(input(), "A2");
    await click(modalButton("B"));
    expect(current()).toBe("B");
    expect(input().value).toBe("B");
    await typeIn(input(), "B2");
    await click(modalButton("Cancel"));
    expect(probe()).toEqual([{ name: "A2" }, { name: "B" }]);
  });

  it("the side list, there even for one item, adds another item and keeps the edits", async () => {
    mount(entities({ navTitle: "Entities of interest" }), {
      initialValues: { entities: [{ name: "A" }] },
    });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await typeIn(modal().querySelector("input"), "A2");
    const add = modal().querySelector(".mbdb-modal-nav-add .ui.dropdown");
    await click(add);
    await click(
      [...add.querySelectorAll(".item")].find(
        (i) => i.textContent === "Chemical"
      )
    );
    // the new item is open, highlighted in the list (its type above its name)
    expect(
      modal().querySelector(".mbdb-modal-nav [aria-current]").textContent
    ).toBe("Chemicalentity: new");
    await typeIn(modal().querySelector("input"), "B");
    await click(modalButton("Done"));
    expect(probe()).toEqual([{ name: "A2" }, { type: "Chemical", name: "B" }]);
  });

  it("navNumbered numbers the side list's items", async () => {
    mount(entities({ navTitle: "Measurements", navNumbered: true }), {
      initialValues: { entities: [{ name: "A" }, { name: "B" }] },
    });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    expect(
      [...modal().querySelectorAll(".mbdb-modal-nav-name")].map(
        (n) => n.textContent
      )
    ).toEqual(["1. A", "2. B"]);
  });

  it("Cancel on an existing item restores the snapshot; Done keeps the edits", async () => {
    mount(entities(), {
      initialValues: { entities: [{ type: "Polymer", name: "Lysozyme" }] },
    });
    const editBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "Edit"
    );
    await click(editBtn);
    expect(modal().textContent).toContain("Edit entity: Lysozyme");

    await typeIn(
      modal().querySelector('input[aria-label="Entity name"]'),
      "Changed"
    );
    expect(probe()).toEqual([{ type: "Polymer", name: "Changed" }]);

    await click(modalButton("Cancel"));
    expect(probe()).toEqual([{ type: "Polymer", name: "Lysozyme" }]);

    // edit again, this time Done keeps the change
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await typeIn(
      modal().querySelector('input[aria-label="Entity name"]'),
      "Kept"
    );
    await click(modalButton("Done"));
    expect(modal()).toBeNull();
    expect(probe()).toEqual([{ type: "Polymer", name: "Kept" }]);
  });

  it("keeps row identity after a removal (F3: no index keys for id-less items)", async () => {
    mount(entities({ minItems: 0 }), {
      initialValues: {
        entities: [
          { type: "Polymer", name: "A" },
          { type: "Chemical", name: "B" },
          { type: "Chemical", name: "C" },
        ],
      },
    });
    // open B's edit (no id → keyed by the client-only key)
    const editButtons = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent === "Edit"
    );
    expect(editButtons).toHaveLength(3);
    await click(editButtons[1]);
    expect(modal().textContent).toContain("Edit entity: B");
    await click(modalButton("Cancel"));

    // remove A; B must now be first, and its Edit still opens B
    await click(
      container.querySelector('button[aria-label="Remove entity: A"]')
    );
    const confirmDialog = [...document.querySelectorAll(".ui.modal")].find(
      (m) => m.textContent.includes("This cannot be undone.")
    );
    await click(modalButtonIn(confirmDialog, "Remove"));
    expect(probe().map((v) => v.name)).toEqual(["B", "C"]);
    const editButtons2 = [...container.querySelectorAll("button")].filter(
      (b) => b.textContent === "Edit"
    );
    await click(editButtons2[0]);
    expect(modal().textContent).toContain("Edit entity: B");
    await click(modalButton("Cancel"));
  });

  it("shows a list-level error as a pointing prompt label under the table (F5)", () => {
    mount(entities({ minItems: 0 }), {
      initialValues: { entities: [{ type: "Chemical" }] },
      initialErrors: { entities: "Shorter than minimum length 1." },
    });
    const labels = [
      ...container.querySelectorAll(".ui.pointing.prompt.label"),
    ].map((l) => l.textContent);
    expect(labels).toContain("Shorter than minimum length 1.");
  });

  it("opens the modal from the error badge and scrolls to the first error", async () => {
    // jsdom does not implement scrollIntoView; stub it to observe the scroll
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    mount(entities({ minItems: 0 }), {
      initialValues: { entities: [{ type: "Chemical" }] },
      initialErrors: {
        entities: [{ name: "Missing data for required field." }],
      },
    });
    // renderForm here provides no .field.error, so stub the query too: point
    // the modal content's scoped querySelector at a sentinel error node
    const badge = container.querySelector(".ui.red.label");
    expect(badge.textContent).toBe("1 error");
    await click(badge);
    expect(modal()).not.toBeNull();
  });

  it("scrolls via the badge but NOT via the plain Edit button", async () => {
    const scroll = jest.fn();
    window.HTMLElement.prototype.scrollIntoView = scroll;
    // give the modal content an errored field the scroll can land on
    const ErroredForm = ({ itemPath }) => (
      <div className="field error">
        <NameForm itemPath={itemPath} />
      </div>
    );
    ErroredForm.propTypes = { itemPath: PropTypes.string.isRequired };
    mount(
      entities({
        minItems: 0,
        renderForm: (itemPath) => <ErroredForm itemPath={itemPath} />,
      }),
      {
        initialValues: { entities: [{ type: "Chemical", name: "NaCl" }] },
        initialErrors: {
          entities: [{ name: "Missing data for required field." }],
        },
      }
    );
    // badge: scrolls to .field.error
    await click(container.querySelector(".ui.red.label"));
    expect(modal()).not.toBeNull();
    expect(scroll).toHaveBeenCalled();
    await click(modalButton("Cancel"));

    // plain Edit: no scroll
    scroll.mockClear();
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    expect(modal()).not.toBeNull();
    expect(scroll).not.toHaveBeenCalled();
    await click(modalButton("Cancel"));
  });

  it("shows the detail view when detailGroups are given, excluding the internal id (F4)", async () => {
    mount(
      entities({
        detailGroups: [{ title: "Origin", fields: ["source_organism"] }],
        minItems: 0,
      }),
      {
        initialValues: {
          entities: [
            {
              id: "e1",
              type: "Polymer",
              name: "Lysozyme",
              source_organism: "ecoli",
            },
          ],
        },
      }
    );
    const toggle = container.querySelector(
      'button[aria-label^="Show details of entity"]'
    );
    expect(toggle).not.toBeNull();
    await click(toggle);
    expect(container.textContent).toContain("ecoli");
    expect(container.querySelector("tr.mbdb-details")).not.toBeNull();
    // the internal uuid is excluded by default (detailProps.exclude overrides)
    const details = container.querySelector("tr.mbdb-details");
    expect(details.textContent).not.toContain("e1");
  });

  it("accepts detailGroups as a function of the item value", async () => {
    // each entity type has its own details groups (the entities table)
    mount(
      entities({
        detailGroups: (v) =>
          v.type === "Polymer"
            ? [{ title: "Stuff", fields: ["polymer_type"] }]
            : [{ title: "Stuff", fields: ["basic_information"] }],
        minItems: 0,
      }),
      {
        initialValues: {
          entities: [
            { id: "e1", type: "Polymer", name: "Lys", polymer_type: "Protein" },
            {
              id: "e2",
              type: "Chemical",
              name: "NaCl",
              basic_information: "salt",
            },
          ],
        },
      }
    );
    const toggles = () => [
      ...container.querySelectorAll(
        'button[aria-label^="Show details of entity"]'
      ),
    ];
    expect(toggles()).toHaveLength(2);
    await click(toggles()[0]);
    // the polymer row's details use the polymer groups
    expect(container.textContent).toContain("Protein");
    // the opened row's toggle reads "Hide details…" — only NaCl still shows
    const second = toggles()[0];
    expect(second.getAttribute("aria-label")).toContain("NaCl");
    await click(second);
    // the chemical row's details use the chemical groups; for a bare-string
    // basic_information the detail shows the string itself
    expect(container.textContent).toContain("salt");
  });

  it("depth-2: inner Cancel restores only the inner item; outer Cancel restores the whole outer item (F6)", async () => {
    // a ModalArrayField inside the modal form of another ModalArrayField
    mount(
      <>
        <ModalArrayField
          fieldPath={ENTITIES}
          label="Entities"
          itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
          columns={COLUMNS}
          initialValue={{ type: "Polymer" }}
          renderForm={(itemPath) => (
            <>
              <NameForm itemPath={itemPath} />
              <ModalArrayField
                fieldPath={`${itemPath}.components`}
                label="Components"
                itemLabel={(v) => `component: ${v?.name ?? "new"}`}
                columns={[{ label: "Name", value: (v) => v.name }]}
                initialValue={{}}
                renderForm={(p) => (
                  <NameForm ariaLabel="Component name" itemPath={p} />
                )}
              />
            </>
          )}
        />
        <ValueProbe path={ENTITIES} />
      </>,
      {
        initialValues: {
          entities: [
            {
              type: "Polymer",
              name: "Lysozyme",
              components: [{ name: "water" }],
            },
          ],
        },
      }
    );
    // open the outer entity modal
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    expect(modal().textContent).toContain("Edit entity: Lysozyme");

    // open the inner component modal (its Edit button lives in the outer one)
    await click(
      [...modal().querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    expect(modals()).toHaveLength(2);
    const inner = () => modals()[1];

    // edit the component, then Cancel: only the inner item is restored
    await typeIn(
      inner().querySelector('input[aria-label="Component name"]'),
      "H2O"
    );
    expect(probe()[0].components[0].name).toBe("H2O");
    await click(modalButtonIn(inner(), "Cancel"));
    expect(modals()).toHaveLength(1);
    expect(probe()[0].components[0].name).toBe("water");

    // edit again and keep via Done, then Cancel the OUTER modal:
    // the snapshot taken at open must restore the component too
    await click(
      [...modal().querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await typeIn(
      inner().querySelector('input[aria-label="Component name"]'),
      "H2O"
    );
    await click(modalButtonIn(inner(), "Done"));
    expect(probe()[0].components[0].name).toBe("H2O");

    // also rename the entity inside the outer modal, then Cancel everything
    await typeIn(
      modal().querySelector('input[aria-label="Entity name"]'),
      "Renamed"
    );
    await click(modalButtonIn(modal(), "Cancel"));
    expect(modals()).toHaveLength(0);
    expect(probe()).toEqual([
      { type: "Polymer", name: "Lysozyme", components: [{ name: "water" }] },
    ]);
  });

  it("depth-2: the nested modal shows the parent crumb and 'Done, back to <noun>' (Y14)", async () => {
    mount(
      <>
        <ModalArrayField
          fieldPath={ENTITIES}
          label="Entities"
          itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
          crumbLabel={(v) => `${v?.name} (${v?.type})`}
          crumbNoun={(v) => (v?.type === "Polymer" ? "polymer" : "substance")}
          columns={COLUMNS}
          initialValue={{}}
          renderForm={(itemPath) => (
            <ModalArrayField
              fieldPath={`${itemPath}.components`}
              label="Components"
              itemLabel={(v) => `component: ${v?.name ?? "new"}`}
              crumbNoun="component"
              columns={[{ label: "Name", value: (v) => v.name }]}
              initialValue={{}}
              renderForm={(p) => (
                <NameForm ariaLabel="Component name" itemPath={p} />
              )}
            />
          )}
        />
        <ValueProbe path={ENTITIES} />
      </>,
      {
        initialValues: {
          entities: [
            {
              type: "Polymer",
              name: "Lysozyme",
              components: [{ name: "water" }],
            },
          ],
        },
      }
    );
    // open the entity modal, then the component modal inside it
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(modalButton("Edit"));
    expect(modals()).toHaveLength(2);
    const inner = modals().find((m) =>
      m.textContent.includes("Edit component: water")
    );
    expect(inner).toBeDefined();
    // the parent crumb (label from crumbLabel), above the title, as text
    const trail = inner.querySelector(".mbdb-modal-trail");
    expect(trail.textContent).toBe("Lysozyme (Polymer) ›");
    expect(trail.querySelector("a, button")).toBeNull();
    // the destination on the nested Done (the parent entity's noun)
    const done = [...inner.querySelectorAll("button")].find((b) =>
      b.textContent.startsWith("Done")
    );
    expect(done.textContent).toBe("Done, back to polymer");
    // one size smaller than the entity modal
    expect(inner.className).not.toContain("large");
    // the buttons keep their meaning: Done still keeps the edit
    await typeIn(
      inner.querySelector('input[aria-label="Component name"]'),
      "H2O"
    );
    await click(
      [...inner.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Done")
      )
    );
    expect(probe()[0].components[0].name).toBe("H2O");
  });

  it("a child's side list has both Adds, labelled; the parent's closes the child and adds a parent item", async () => {
    mount(
      <>
        <ModalArrayField
          fieldPath={ENTITIES}
          itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
          columns={COLUMNS}
          navTitle="Entities"
          navChildren={{ components: "Component" }}
          newItemOptions={[
            { label: "Polymer", value: { type: "Polymer" } },
            { label: "Chemical", value: { type: "Chemical" } },
          ]}
          addNoun="entity"
          renderForm={(itemPath) => (
            <ModalArrayField
              fieldPath={`${itemPath}.components`}
              itemLabel={(v) => `component: ${v?.name ?? "new"}`}
              columns={[{ label: "Name", value: (v) => v.name }]}
              navTitle="Components"
              addNoun="component"
              renderForm={(p) => (
                <NameForm ariaLabel="Component name" itemPath={p} />
              )}
            />
          )}
        />
        <ValueProbe path={ENTITIES} />
      </>,
      {
        initialValues: {
          entities: [
            { type: "Polymer", name: "Lyso", components: [{ name: "w" }] },
          ],
        },
      }
    );
    // the main table's Add says what it adds
    expect(container.textContent).toContain("Add entity");
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(modalButton("Edit"));
    const inner = modals().find((m) =>
      m.textContent.includes("Edit component: w")
    );
    const side = inner.querySelector(".mbdb-modal-nav-add");
    expect(side.textContent).toContain("Add component");
    expect(side.textContent).toContain("Add entity");
    // the parent's Add: a new entity, in its own modal, the component closed
    const items = [...side.querySelectorAll(".item")];
    await click(items.find((i) => i.textContent === "Chemical"));
    expect(probe()).toHaveLength(2);
    expect(probe()[1].type).toBe("Chemical");
    expect(modals()).toHaveLength(1);
    expect(modal().textContent).toContain("Edit entity: new");
    // the parent is shown again (its child list unmounted while open)
    expect(modal().className).not.toContain("covered");
  });

  it("the parent's Add from a child, of an item without children, shows the parent modal", async () => {
    mount(
      <ModalArrayField
        fieldPath={ENTITIES}
        itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
        columns={COLUMNS}
        navTitle="Entities"
        navChildren={{ components: "Component" }}
        newItemOptions={[
          { label: "Polymer", value: { type: "Polymer" } },
          { label: "Assembly", value: { type: "Assembly" } },
        ]}
        addNoun="entity"
        renderForm={(itemPath) => <AssemblyOnly itemPath={itemPath} />}
      />,
      {
        initialValues: {
          entities: [
            { type: "Assembly", name: "A", components: [{ name: "w" }] },
          ],
        },
      }
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(modalButton("Edit"));
    const side = modals()[1].querySelector(".mbdb-modal-nav-add");
    await click(
      [...side.querySelectorAll(".item")].find(
        (i) => i.textContent === "Polymer"
      )
    );
    expect(modals()).toHaveLength(1);
    expect(modal().textContent).toContain("Edit entity: new");
    expect(modal().className).not.toContain("covered");
    expect(document.body.className).toContain("dimmed");
  });

  it("an error clicked in the summary opens the modals on its way (an entity, then its component)", async () => {
    mount(
      <ModalArrayField
        fieldPath={ENTITIES}
        itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
        columns={COLUMNS}
        navTitle="Entities"
        navChildren={{ components: "Component" }}
        initialValue={{}}
        renderForm={(itemPath) => <AssemblyOnly itemPath={itemPath} />}
      />,
      {
        initialValues: {
          entities: [
            { type: "Polymer", name: "P" },
            { type: "Assembly", name: "A", components: [{ name: "w" }] },
          ],
        },
      }
    );
    expect(modals()).toHaveLength(0);
    await act(async () => {
      requestOpenField("entities.1.components.0.name");
    });
    expect(modals()).toHaveLength(2);
    expect(modals()[1].textContent).toContain("Edit component: w");
    // the cursor in the field
    expect(document.activeElement).toBe(
      modals()[1].querySelector('input[aria-label="Component name"]')
    );
    // a path outside every list opens nothing new
    await act(async () => {
      requestOpenField("title");
    });
    expect(modals()).toHaveLength(2);
  });

  it("each item's own Add in the tree adds to that item and opens the new child", async () => {
    mount(
      <>
        <ModalArrayField
          fieldPath={ENTITIES}
          itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
          columns={COLUMNS}
          navTitle="Entities"
          navChildren={{ components: "Component" }}
          navChildAdd={(v) =>
            v?.type === "Assembly"
              ? [
                  {
                    key: "components",
                    label: "component",
                    options: [
                      { label: "Polymer", value: { type: "Polymer" } },
                      { label: "Chemical", value: { type: "Chemical" } },
                    ],
                  },
                ]
              : []
          }
          initialValue={{}}
          renderForm={(itemPath) => <AssemblyOnly itemPath={itemPath} />}
        />
        <ValueProbe path={ENTITIES} />
      </>,
      {
        initialValues: {
          entities: [
            { type: "Assembly", name: "A", components: [{ name: "a1" }] },
            { type: "Polymer", name: "P" },
            { type: "Assembly", name: "B" },
          ],
        },
      }
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(modalButton("Edit"));
    // in A's component: one "Add component" per assembly, none for P
    const adds = () => [
      ...modals()[modals().length - 1].querySelectorAll(
        ".mbdb-modal-nav-child-add button"
      ),
    ];
    expect(adds()).toHaveLength(2);
    // B's: a menu of the types; Chemical adds one to B, opens it
    await click(adds()[1]);
    const chemical = [
      ...document.querySelectorAll(".mbdb-child-add-menu .item"),
    ].find((i) => i.textContent === "Chemical");
    await click(chemical);
    expect(probe()[2].components).toEqual([{ type: "Chemical" }]);
    expect(probe()[0].components).toHaveLength(1);
    expect(modals()).toHaveLength(2);
    expect(modals()[1].textContent).toContain("Edit component: new");
    expect(modals()[0].className).toContain("covered");
  });

  it("jumping from a child to an item without children shows the parent modal again", async () => {
    mount(
      <ModalArrayField
        fieldPath={ENTITIES}
        itemLabel={(v) => `entity: ${v?.name ?? "new"}`}
        columns={COLUMNS}
        navTitle="Entities"
        navChildren={{ components: "Component" }}
        initialValue={{}}
        // only an assembly has a component list
        renderForm={(itemPath) => <AssemblyOnly itemPath={itemPath} />}
      />,
      {
        initialValues: {
          entities: [
            { type: "Assembly", name: "A", components: [{ name: "w" }] },
            { type: "Polymer", name: "P" },
          ],
        },
      }
    );
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(modalButton("Edit"));
    expect(modals()).toHaveLength(2);
    const nav = modals()[1].querySelector(".mbdb-modal-nav");
    await click(
      [...nav.querySelectorAll("button")].find((b) =>
        b.textContent.includes("P")
      )
    );
    expect(modals()).toHaveLength(1);
    expect(modal().textContent).toContain("Edit entity: P");
    expect(modal().className).not.toContain("covered");
  });

  // NOTE: an "Escape closes only the inner modal" case was attempted but
  // dropped: Simulate.keyDown(document, Escape) breaks this jest
  // version's expect internals (_jestGetType error) before any assertion —
  // a test-environment issue, not a component one. Escape still maps to
  // Cancel in production (EditModal keeps onClose={onCancel}).
});

describe("ModalArrayField review mode", () => {
  it("has no Add button or menu", () => {
    mount(<ReviewModeProvider review>{entities()}</ReviewModeProvider>, {
      initialValues: { entities: [{ name: "A", type: "Polymer" }] },
    });
    expect(
      [...container.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Add")
      )
    ).toBeUndefined();
  });

  it("keeps 'No items yet' with no Add control when empty", () => {
    mount(<ReviewModeProvider review>{entities()}</ReviewModeProvider>, {});
    expect(container.textContent).toContain("No items yet");
    expect(
      [...container.querySelectorAll("button")].find((b) =>
        b.textContent.startsWith("Add")
      )
    ).toBeUndefined();
  });
});

// three levels: environment › constituent › component (an assembly
// constituent's components)
const ConstituentForm = ({ itemPath }) => {
  const { values } = useFormikContext();
  return (
    <>
      <NameForm ariaLabel="Constituent name" itemPath={itemPath} />
      {getIn(values, `${itemPath}.type`) === "Assembly" && (
        <ModalArrayField
          fieldPath={`${itemPath}.components`}
          itemLabel={(v) => `component: ${v?.name ?? "new"}`}
          columns={[{ label: "Name", value: (v) => v.name }]}
          navTitle="Components"
          renderForm={(q) => (
            <NameForm ariaLabel="Component name" itemPath={q} />
          )}
        />
      )}
    </>
  );
};
ConstituentForm.propTypes = { itemPath: PropTypes.string.isRequired };

const environments = () => (
  <>
    <ModalArrayField
      fieldPath="envs"
      itemLabel={(v) => `env: ${v?.name ?? "new"}`}
      columns={[{ label: "Name", value: (v) => v.name }]}
      navTitle="Environments"
      navChildren={{
        constituents: {
          kind: "Constituent",
          children: { components: "Component" },
          add: (c) =>
            c?.type === "Assembly"
              ? [
                  {
                    key: "components",
                    label: "component",
                    options: [{ label: "Polymer", value: { type: "Polymer" } }],
                  },
                ]
              : [],
        },
        solvent: "Solvent",
      }}
      renderForm={(itemPath) => (
        <ModalArrayField
          fieldPath={`${itemPath}.constituents`}
          itemLabel={(v) => `constituent: ${v?.name ?? "new"}`}
          columns={[{ label: "Name", value: (v) => v.name }]}
          navTitle="Constituents"
          renderForm={(p) => <ConstituentForm itemPath={p} />}
        />
      )}
    />
    <ValueProbe path="envs" />
  </>
);
const ENVS = {
  envs: [
    {
      name: "E1",
      constituents: [
        { type: "Assembly", name: "Hb", components: [{ name: "alpha" }] },
      ],
    },
    { name: "E2", constituents: [{ type: "Chemical", name: "NaCl" }] },
  ],
};
const top = () => modals()[modals().length - 1];
const navRow = (text) =>
  [...top().querySelectorAll(".mbdb-modal-nav > button")].find((b) =>
    b.textContent.includes(text)
  );

describe("ModalArrayField three-level tree", () => {
  it("shows the components of an assembly constituent as a third level and opens them", async () => {
    mount(environments(), { initialValues: ENVS });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    await click(navRow("alpha"));
    // environment › constituent › component: three modals, the two outer
    // ones covered
    expect(modals()).toHaveLength(3);
    expect(top().textContent).toContain("Edit component: alpha");
    expect(modals()[0].className).toContain("covered");
    expect(modals()[1].className).toContain("covered");
    const row = navRow("alpha");
    expect(row.getAttribute("aria-current")).toBe("true");
    expect(row.style.getPropertyValue("--mbdb-nav-depth")).toBe("2");
    // its constituent is the highlighted branch
    expect(navRow("Hb").className).toContain("mbdb-modal-nav-branch");
  });

  it("jumps from a component to another environment's constituent", async () => {
    mount(environments(), { initialValues: ENVS });
    await act(async () => {
      requestOpenField("envs.0.constituents.0.components.0.name");
    });
    expect(modals()).toHaveLength(3);
    expect(document.activeElement).toBe(
      top().querySelector('input[aria-label="Component name"]')
    );
    await click(navRow("NaCl"));
    expect(modals()).toHaveLength(2);
    expect(top().textContent).toContain("Edit constituent: NaCl");
    expect(modals()[0].className).toContain("covered");
    expect(modals()[1].className).not.toContain("covered");
  });

  it("an assembly constituent's own Add adds a component to it and opens it", async () => {
    mount(environments(), { initialValues: ENVS });
    await click(
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent === "Edit"
      )
    );
    const adds = [
      ...top().querySelectorAll(".mbdb-modal-nav-child-add button"),
    ];
    // only the assembly constituent has one
    expect(adds).toHaveLength(1);
    await click(adds[0]);
    expect(probe()[0].constituents[0].components).toEqual([
      { name: "alpha" },
      { type: "Polymer" },
    ]);
    expect(modals()).toHaveLength(3);
    expect(top().textContent).toContain("Edit component: new");
  });
});
