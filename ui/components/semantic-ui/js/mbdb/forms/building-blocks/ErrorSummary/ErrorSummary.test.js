import { describeErrorPath } from "./ErrorSummary";

// eslint-disable-next-line no-restricted-syntax -- canonical shared fake (§8)
jest.mock(
  "@js/oarepo_ui/forms",
  () =>
    jest.requireActual("@js/mbdb/forms/building-blocks/testUtils").oarepoFake
);

const labels = {
  "m.entities": "Entities of interest",
  "m.entities.0.components": "Components",
  "m.entities.0.components.0.name": "Name",
  "m.entities.1.name": "Name",
  "m.title": "Title",
};
const labelOf = (path) => labels[path] ?? path;
const values = {
  m: {
    entities: [
      { type: "Molecular assembly", name: "Hb", components: [{ name: "α" }] },
      { type: "Polymer" },
    ],
  },
};

describe("describeErrorPath", () => {
  it("names each list and item on the way, then the field", () => {
    expect(
      describeErrorPath("m.entities.0.components.0.name", values, labelOf)
    ).toBe("Entities of interest › Hb › Components › α › Name");
  });
  it("an unnamed item by its type and position", () => {
    expect(describeErrorPath("m.entities.1.name", values, labelOf)).toBe(
      "Entities of interest › Polymer #2 › Name"
    );
  });
  it("an error on an item itself ends at the item", () => {
    expect(describeErrorPath("m.entities.1", values, labelOf)).toBe(
      "Entities of interest › Polymer #2"
    );
  });
  it("a field outside lists is its label", () => {
    expect(describeErrorPath("m.title", values, labelOf)).toBe("Title");
  });
});
