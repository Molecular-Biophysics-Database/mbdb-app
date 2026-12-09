// The control to type in for `fieldPath` under `root`, scrolled into view and
// focused (an error clicked in the summary puts the cursor in its field). Fields
// render their input with id = fieldPath and a label with htmlFor = fieldPath;
// a path without its own element (an object's sub-key, a list's item) falls
// back to the nearest enclosing path that has one. Returns whether one was
// found.
const CONTROL =
  'input:not([type="hidden"]), textarea, select, [tabindex]:not([tabindex="-1"])';

export const focusField = (fieldPath, root = document) => {
  const parts = fieldPath.split(".");
  let el = null;
  for (let n = parts.length; n > 0 && !el; n -= 1) {
    const path = parts.slice(0, n).join(".");
    el =
      root?.querySelector(`[id="${path}"]`) ??
      root?.querySelector(`label[for="${path}"]`);
  }
  if (!el) return false;
  el.scrollIntoView?.({ block: "center" });
  const control = el.matches(CONTROL)
    ? el
    : (el.closest(".field") ?? el).querySelector(
        // not the label's "?" help button
        CONTROL.split(", ")
          .map((s) => `${s}:not(.mbdb-help-icon)`)
          .join(", ")
      );
  control?.focus?.({ preventScroll: true });
  return true;
};
