import { useRef } from "react";
import { getIn, setIn, useFormikContext } from "formik";
import { randomUUID } from "./randomUUID";

// Shared bookkeeping for the two array blocks (TableArrayField and
// ModalArrayField): reads the item list from Formik, keeps client-only keys
// in a ref parallel to the rows, and removes/pushes/replaces items with
// setFieldValue (never arrayHelpers) so all three live in one place.
// Entities keep their own `id` as the key; items without one (components,
// steps) get a minted key. Using setFieldValue means an empty list becomes
// `undefined` — guide §7 forbids writing `[]`.
//
// CEILING (PoC only): the ref grows during render, which breaks StrictMode
// assumptions (a double render mints unused keys) and a value replaced
// outside the block's own handlers (form reinit) mints fresh keys without
// remounting rows. Contained today because keys only matter within one
// mount. Do not copy into production code blindly.
// A reference (a model internal-relation) is stored as { id, name }.
const isReferenceTo = (value, id) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  value.id === id &&
  Object.keys(value).every((key) => key === "id" || key === "name");

// `value` without the references to the item `id`: a single reference is
// unset, a list of references loses it, and a list (or a list in a list, as
// SPR's flow path) emptied by that is unset too, never left as [] (guide §7).
// Otherwise the server refuses the save ("Invalid value <id>").
export const dropReferences = (value, id) => {
  if (Array.isArray(value)) {
    return value
      .filter((item) => !isReferenceTo(item, id))
      .map((item) => dropReferences(item, id))
      .filter((item) => !(Array.isArray(item) && item.length === 0));
  }
  if (value === null || typeof value !== "object") return value;
  const next = {};
  Object.entries(value).forEach(([key, item]) => {
    if (isReferenceTo(item, id)) return;
    const cleaned = dropReferences(item, id);
    // a list emptied here by the removal goes; one already empty stays as it was
    if (Array.isArray(cleaned) && cleaned.length === 0 && item.length > 0)
      return;
    next[key] = cleaned;
  });
  return next;
};

// record sections that only group and say nothing to the user
const SILENT_KEYS = [
  "metadata",
  "general_parameters",
  "method_specific_parameters",
];
const keyLabel = (key) => {
  const words = key.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Where `value` refers to the item `id`, as readable paths ("Measurements ›
// Activation › Samples › 1 › Chemical environment"): the fields
// dropReferences clears, for the warning before a removal.
export const findReferences = (value, id, path = []) => {
  if (isReferenceTo(value, id)) return [path.join(" › ")];
  if (value === null || typeof value !== "object") return [];
  const entries = Array.isArray(value)
    ? value.map((item, i) => [item?.name || String(i + 1), item])
    : Object.entries(value).map(([key, item]) => [
        SILENT_KEYS.includes(key) ? null : keyLabel(key),
        item,
      ]);
  return entries.flatMap(([label, item]) =>
    findReferences(item, id, label === null ? path : [...path, label])
  );
};

export const useArrayRows = (fieldPath) => {
  const { values, setFieldValue, setValues } = useFormikContext();
  const items = getIn(values, fieldPath) ?? [];
  const keysRef = useRef(null);
  if (keysRef.current === null) keysRef.current = items.map(() => randomUUID());
  while (keysRef.current.length < items.length)
    keysRef.current.push(randomUUID());
  // external replacement (serializer round trip, reinit) can shrink the list;
  // truncate so a replaced item keeps its slot's key instead of minting anew
  if (keysRef.current.length > items.length)
    keysRef.current.length = items.length;

  const keyFor = (item, index) => item?.id ?? keysRef.current[index];

  const remove = (index) => {
    const next = items.filter((_, i) => i !== index);
    keysRef.current.splice(index, 1);
    const removedId = items[index]?.id;
    const withoutItem = setIn(
      values,
      fieldPath,
      next.length === 0 ? undefined : next
    );
    // a removed link target (environment, entity, position, step, …) takes
    // the fields that point to it with it
    if (removedId) setValues(dropReferences(withoutItem, removedId));
    else setFieldValue(fieldPath, next.length === 0 ? undefined : next);
  };

  const push = (value) => {
    keysRef.current.push(randomUUID());
    setFieldValue(fieldPath, [...items, value]);
  };

  const replace = (index, value) =>
    setFieldValue(`${fieldPath}.${index}`, value);

  return { items, keyFor, remove, push, replace };
};
