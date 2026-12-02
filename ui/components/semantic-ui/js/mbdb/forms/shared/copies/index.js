import { getIn } from "formik";
import cloneDeep from "lodash/cloneDeep";
import { ENTITIES_OF_INTEREST_PATH } from "@js/mbdb/forms/sections/EntitiesOfInterest/path";
import { CHEMICAL_ENVIRONMENTS_PATH } from "@js/mbdb/forms/sections/ChemicalEnvironments/path";

// An entity, an assembly component and a constituent have the same fields per
// type except these, each its own (the model): a copy drops them.
const OWN_FIELDS = ["id", "copy_number", "concentration"];

export const copyOf = (item) => {
  const copy = cloneDeep(item);
  OWN_FIELDS.forEach((field) => delete copy[field]);
  return copy;
};

// The record's entities of interest, their components, and the environments'
// constituents and solvents that are of `types`, as "Copy of" options of an
// Add menu (ModalArrayField `copyOptions`). The list at `exceptPath` (the one
// being added to) is left out. `only: "entities"` offers just the entities
// and their components (adding a component of an entity of interest),
// `only: "constituents"` just the environments' constituents.
export const copySources = (values, { types, exceptPath, only }) => {
  const sources = [];
  const add = (list, path, where) => {
    if (path === exceptPath || !Array.isArray(list)) return;
    list.forEach((item) => {
      if (!types.includes(item?.type)) return;
      sources.push({
        label: item.name || `Unnamed ${item.type}`,
        description: where,
        value: copyOf(item),
      });
    });
  };
  const entities =
    only === "constituents" ? [] : getIn(values, ENTITIES_OF_INTEREST_PATH) ?? [];
  add(entities, ENTITIES_OF_INTEREST_PATH, "Entity of interest");
  entities.forEach((entity, i) =>
    add(
      entity?.components,
      `${ENTITIES_OF_INTEREST_PATH}.${i}.components`,
      `Component of ${entity?.name || "an assembly"}`
    )
  );
  if (only === "entities") return sources;
  (getIn(values, CHEMICAL_ENVIRONMENTS_PATH) ?? []).forEach((env, i) => {
    const path = `${CHEMICAL_ENVIRONMENTS_PATH}.${i}`;
    const name = env?.name || "an environment";
    add(env?.constituents, `${path}.constituents`, `Constituent of ${name}`);
    if (only !== "constituents")
      add(env?.solvent, `${path}.solvent`, `Solvent of ${name}`);
  });
  return sources;
};
