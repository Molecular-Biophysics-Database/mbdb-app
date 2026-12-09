import { useEffect, useRef } from "react";

// A request to show one field that sits inside modals (an error clicked in
// the form's error summary): every list/object with a modal on the way opens
// its item, outermost first, as each one mounts. Module state, not context:
// the summary is rendered by oarepo outside our section trees.
// shortcut: a request is honoured for 3 s after it is made (the tab switch and
// the nested modals mount well within it); upgrade to an explicit "done"
// signal if a level ever mounts slower.
const FRESH_MS = 3000;
let request = null;
const listeners = new Set();

export const requestOpenField = (fieldPath) => {
  request = { fieldPath, at: Date.now() };
  listeners.forEach((listener) => listener(fieldPath));
};

// `onRequest(fieldPath)` runs for each request and, on mount, for a fresh one
export const useOpenFieldRequest = (onRequest) => {
  const latest = useRef(onRequest);
  latest.current = onRequest;
  useEffect(() => {
    const listener = (fieldPath) => latest.current(fieldPath);
    if (request && Date.now() - request.at < FRESH_MS)
      listener(request.fieldPath);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, []);
};

// the item index of `fieldPath` in the list at `listPath`, or null
export const itemIndexIn = (listPath, fieldPath) => {
  if (!fieldPath.startsWith(`${listPath}.`)) return null;
  const next = fieldPath.slice(listPath.length + 1).split(".")[0];
  return /^\d+$/.test(next) ? Number(next) : null;
};
