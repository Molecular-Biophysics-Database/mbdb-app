import { copyOf, copySources } from "./index";

const values = {
  metadata: {
    general_parameters: {
      entities_of_interest: [
        { id: "e-1", type: "Polymer", name: "Lysozyme", sequence: "KVF" },
        {
          id: "e-2",
          type: "Molecular assembly",
          name: "RNA polymerase",
          components: [{ type: "Chemical", name: "Zn", copy_number: 2 }],
        },
      ],
      chemical_environments: [
        {
          id: "c-1",
          name: "Buffer A",
          constituents: [
            { type: "Chemical", name: "NaCl", concentration: { value: 1 } },
          ],
          solvent: [{ type: "Chemical", name: "Water" }],
        },
      ],
    },
  },
};

describe("copyOf", () => {
  it("drops what only an entity, a component or a constituent has", () => {
    const item = { id: "x", type: "Chemical", name: "A", copy_number: 1 };
    expect(copyOf(item)).toEqual({ type: "Chemical", name: "A" });
    expect(item.id).toBe("x");
  });
});

describe("copySources", () => {
  it("lists entities, components, constituents and solvents of the types, with where they are from", () => {
    expect(
      copySources(values, { types: ["Polymer", "Chemical"] }).map(
        (s) => `${s.label} | ${s.description}`
      )
    ).toEqual([
      "Lysozyme | Entity of interest",
      "Zn | Component of RNA polymerase",
      "NaCl | Constituent of Buffer A",
      "Water | Solvent of Buffer A",
    ]);
    expect(copySources(values, { types: ["Polymer"] })[0].value).toEqual({
      type: "Polymer",
      name: "Lysozyme",
      sequence: "KVF",
    });
  });

  it("leaves out the list being added to", () => {
    const labels = copySources(values, {
      types: ["Chemical"],
      exceptPath: "metadata.general_parameters.chemical_environments.0.solvent",
    }).map((s) => s.label);
    expect(labels).toEqual(["Zn", "NaCl"]);
  });

  it("offers only the environments' constituents, or only the entities and their components", () => {
    const labels = (only) =>
      copySources(values, { types: ["Polymer", "Chemical"], only }).map(
        (s) => s.label
      );
    expect(labels("constituents")).toEqual(["NaCl"]);
    expect(labels("entities")).toEqual(["Lysozyme", "Zn"]);
  });
});
