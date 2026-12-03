import React, { useContext, useEffect, useReducer } from "react";
import PropTypes from "prop-types";
import { Label, Table } from "mbdb-semantic-ui-react";

// The findings of the reviewer's "Run checks" (shared/ReviewChecks.jsx,
// common/review_checks.py), shown where they are: under the field, in an
// item's detail rows, as a count on the item's list row and on the tab.
//
// One run per page, kept outside React: the form may remount parts of
// itself (a tab change) and a check that answers later must still land.
// A page reload loses it (and the requests still running).
// issues: null before the first run; running: the groups still running;
// done: the finished groups with how many issues each found.
let run = { issues: null, running: [], done: [] };
const listeners = new Set();

export const updateFindings = (change) => {
  run = change(run);
  listeners.forEach((listener) => listener());
};

export const useFindingsRun = () => {
  const [, rerender] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    return () => listeners.delete(rerender);
  }, []);
  return run;
};

// The findings are the record's: a form of its own inside the page (a file's
// metadata, paths "metadata.…" relative to the file) must not match them.
const FindingsScope = React.createContext(true);
export const NoFindings = ({ children }) => (
  <FindingsScope.Provider value={false}>{children}</FindingsScope.Provider>
);
NoFindings.propTypes = { children: PropTypes.node };

// a check's path ("…entities_of_interest[1].sequence") as the form's
// field path ("…entities_of_interest.1.sequence")
export const formPath = (path) => (path ?? "").replace(/\[(\d+)\]/g, ".$1");

export const isUnder = (path, prefix) =>
  path === prefix || path.startsWith(`${prefix}.`);

// the findings exactly at this path, or (under) also inside its value: a leaf
// field holds what a check points into (the instrument vocabulary item's
// "…instrument.title.en"), a block holding other fields only its own
export const useFindingsAt = (path, under = false) => {
  const { issues } = useFindingsRun();
  const inScope = useContext(FindingsScope);
  if (!path || !issues || !inScope) return [];
  return issues.filter((issue) => {
    const issuePath = formPath(issue.path);
    return under ? isUnder(issuePath, path) : issuePath === path;
  });
};

// a finding the form has no place for: about the whole record, a check that
// could not run, or a "path" that is not one ("protocol_texts vs temperature")
export const isUnplaced = (issue) =>
  !formPath(issue.path).startsWith("metadata.");

// how many findings are at or under any of these paths
export const useFindingCount = (paths) => {
  const { issues } = useFindingsRun();
  const inScope = useContext(FindingsScope);
  if (!issues || !paths?.length || !inScope) return 0;
  return issues.filter((issue) => {
    const path = formPath(issue.path);
    return path !== "" && paths.some((prefix) => isUnder(path, prefix));
  }).length;
};

// A finding's link in the checks' list: switch to the tab holding the path and
// scroll to its field, or the nearest enclosing element that is marked
// (data-finding-path: FieldShell, the list rows; a list's own label), and
// flash it. TabForm follows ?tab= on popstate, so no reload loses the findings.
export const goToFinding = (sections, path) => {
  const target = formPath(path);
  const section = sections.find((s) =>
    (s.includesPaths ?? []).some((prefix) => isUnder(target, prefix))
  );
  if (section) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", section.key);
    window.history.replaceState({}, "", url);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }
  // shortcut: waits a fixed 300 ms for the tab to render; poll for the element if a tab renders slower
  window.setTimeout(() => {
    const parts = target.split(".");
    while (parts.length > 1) {
      const at = CSS.escape(parts.join("."));
      const element = document.querySelector(
        `[data-finding-path="${at}"], label[for="${at}"]`
      );
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
        element.classList.add("mbdb-finding-flash");
        window.setTimeout(
          () => element.classList.remove("mbdb-finding-flash"),
          2000
        );
        return;
      }
      parts.pop();
    }
  }, 300);
};

const plural = (count) => `${count} finding${count === 1 ? "" : "s"}`;

// Under a field (FieldShell): one line per finding, a check's advice, not an
// error, so yellow and apart from the red error label.
export const FindingMessages = ({ path, under = false }) => {
  const findings = useFindingsAt(path, under);
  if (findings.length === 0) return null;
  return (
    <Label pointing color="yellow" className="mbdb-finding-label">
      {findings.map((finding, index) => (
        // eslint-disable-next-line react/no-array-index-key -- positional
        <div key={index}>{finding.message}</div>
      ))}
    </Label>
  );
};
FindingMessages.propTypes = { path: PropTypes.string, under: PropTypes.bool };

// In a detail row (DetailView), next to its error note
export const FindingNote = ({ path, under = false }) => {
  const findings = useFindingsAt(path, under);
  if (findings.length === 0) return null;
  return (
    <div className="mbdb-finding-text">
      {findings.map((finding) => finding.message).join(" ")}
    </div>
  );
};
FindingNote.propTypes = {
  path: PropTypes.string.isRequired,
  under: PropTypes.bool,
};

// On an item's list row (SummaryItem) or a tab: how many findings are inside
export const FindingCount = ({ paths }) => {
  const count = useFindingCount(paths);
  if (count === 0) return null;
  return (
    <Label color="yellow" size="mini" className="mbdb-finding-count">
      {plural(count)}
    </Label>
  );
};
FindingCount.propTypes = { paths: PropTypes.arrayOf(PropTypes.string) };

// A table row under a list row (SummaryItem) naming every finding inside its
// item, with where it is: the item's details mark only the findings that land
// exactly on one of their rows, so without this some would be just a count.
export const FindingListRow = ({ path, colSpan }) => {
  const findings = useFindingsAt(path, true);
  if (findings.length === 0) return null;
  return (
    <Table.Row className="mbdb-finding-row">
      <Table.Cell colSpan={colSpan}>
        {findings.map((finding, index) => (
          // eslint-disable-next-line react/no-array-index-key -- positional
          <div key={index} className="mbdb-finding-text">
            {finding.location && <strong>{finding.location}: </strong>}
            {finding.message}
          </div>
        ))}
      </Table.Cell>
    </Table.Row>
  );
};
FindingListRow.propTypes = {
  path: PropTypes.string.isRequired,
  colSpan: PropTypes.number.isRequired,
};

// A tab's label with its findings count (the form's sections list):
// TabForm only renders section.label, so it can be a node.
export const withFindingCount = (section) => ({
  ...section,
  label: (
    <>
      {section.label} <FindingCount paths={section.includesPaths ?? []} />
    </>
  ),
});
