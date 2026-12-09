import React, { useState } from "react";
import PropTypes from "prop-types";
import { Button, Popup } from "semantic-ui-react";

// Global switch between Invenio-style help under the field ("invenio") and
// a "?" popup next to the label ("popup"). A React context — not a module
// constant or a per-field prop — so one switch changes every field at run
// time (and reaches into Semantic Modals/Popups, which are portals).
export const HELP_MODES = ["invenio", "popup"];
export const DEFAULT_HELP_MODE = "invenio";

const HelpModeContext = React.createContext({
  mode: DEFAULT_HELP_MODE,
  toggle: () => {},
});

// onToggle (optional) is what the HelpModeToggle button calls; the state
// itself lives in the caller, as with ReviewModeProvider.
export const HelpModeProvider = ({ mode, onToggle, children }) => (
  // An unknown mode (e.g. a bad config value) falls back to the default
  // instead of throwing — a misconfiguration must not blank the page.
  <HelpModeContext.Provider
    value={{
      mode: HELP_MODES.includes(mode) ? mode : DEFAULT_HELP_MODE,
      toggle: onToggle ?? (() => {}),
    }}
  >
    {children}
  </HelpModeContext.Provider>
);

HelpModeProvider.propTypes = {
  mode: PropTypes.oneOf(HELP_MODES),
  onToggle: PropTypes.func,
  children: PropTypes.node,
};

// DEFAULT_HELP_MODE when there is no provider (tests, stories that forget
// it): React.useContext returns the value the context was created with.
export const useHelpMode = () => React.useContext(HelpModeContext).mode;

// The provider's onToggle; a no-op outside a provider.
export const useHelpModeToggle = () => React.useContext(HelpModeContext).toggle;

// The form-wide switch between help text under the fields and "?" icons: a
// small icon button, its action in the tooltip and accessible name.
export const HelpModeToggle = () => {
  const mode = useHelpMode();
  const toggle = useHelpModeToggle();
  const text = mode === "invenio" ? "Hide help text" : "Show help text";
  return (
    <Button
      type="button"
      basic
      circular
      size="small"
      icon="question"
      className="mbdb-help-toggle"
      active={mode === "invenio"}
      aria-pressed={mode === "invenio"}
      aria-label={text}
      title={text}
      onClick={toggle}
    />
  );
};

// whether the last input was a key (Tab), not the mouse: a focus then is the
// user's, while the form's own focus of a tab's first element (often a "?")
// on open is not and must not show the help unasked
let keyboardInput = false;
if (typeof document !== "undefined") {
  document.addEventListener("keydown", () => (keyboardInput = true), true);
  document.addEventListener("mousedown", () => (keyboardInput = false), true);
}

export const HelpIcon = ({ help, label }) => {
  const [open, setOpen] = useState(false);
  if (!help) return null;
  return (
    <Popup
      content={help}
      // focus opens it only from the keyboard (handlers on the button)
      on={["hover", "click"]}
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      position="top center"
      size="small"
      wide
      trigger={
        <button
          type="button"
          className="mbdb-help-icon"
          aria-label={typeof label === "string" ? `Help: ${label}` : "Help"}
          // the icon usually sits inside <label htmlFor=…>, and a click on
          // a label moves focus to the input, closing the popup at once
          onClick={(e) => e.preventDefault()}
          onFocus={() => keyboardInput && setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          ?
        </button>
      }
    />
  );
};

HelpIcon.propTypes = {
  help: PropTypes.node,
  label: PropTypes.node,
};

// The label slot: renders the label; in popup mode (and only then, and only
// when there is help) appends the "?" icon. Never render a HelpIcon inside
// a <button> — labels only.
export const HelpLabel = ({ label, help }) => {
  const mode = useHelpMode();
  if (mode === "popup" && help) {
    return (
      <span>
        {label} <HelpIcon help={help} label={label} />
      </span>
    );
  }
  // A bare node (not a one-child fragment — react/jsx-no-useless-fragment),
  // but a component may not return undefined, so map it to null.
  return label === undefined ? null : label;
};

HelpLabel.propTypes = {
  label: PropTypes.node,
  help: PropTypes.node,
};
