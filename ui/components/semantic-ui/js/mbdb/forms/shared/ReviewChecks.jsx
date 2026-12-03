import React, { useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { Button, Icon, Label, List, Message } from "mbdb-semantic-ui-react";
import {
  goToFinding,
  isUnplaced,
  updateFindings,
  useFindingsRun,
} from "@js/mbdb/forms/building-blocks/ReviewFindings";

// The reviewer's "Run checks" (common/review_checks.py): rule-based (and, if the
// server enables them, LLM) checks of the draft. Every check group is its own
// request, all at once, and its findings show as soon as it answers: the rules
// take a moment, an LLM check minutes. The findings show where they are (at the
// field, in the item's details, counted on its list row and tab: ReviewFindings);
// here only the progress, the totals, the findings that point at no field, and
// on request the whole list.
// Run on request only: the LLM checks are slow and send the draft to Chat AI.
const SEVERITY_ORDER = ["error", "warning", "info"];
const SEVERITY_COLOR = { error: "red", warning: "orange", info: "blue" };

const rank = (issue) => {
  const index = SEVERITY_ORDER.indexOf(issue.severity);
  return index === -1 ? SEVERITY_ORDER.length : index;
};

// a finding's location: a link to its field, unless the form has no place for it
const Location = ({ issue, sections }) => {
  if (!issue.location) return null;
  if (isUnplaced(issue)) return <strong>{issue.location}: </strong>;
  return (
    <>
      <button
        type="button"
        className="mbdb-link mbdb-finding-link"
        onClick={() => goToFinding(sections, issue.path)}
      >
        {issue.location}
      </button>
      {": "}
    </>
  );
};
Location.propTypes = {
  issue: PropTypes.object.isRequired,
  sections: PropTypes.array.isRequired,
};

const FindingList = ({ issues, sections }) => (
  <List>
    {issues.map((issue, index) => (
      // eslint-disable-next-line react/no-array-index-key -- issues have no id
      <List.Item key={index}>
        <Label
          size="tiny"
          color={SEVERITY_COLOR[issue.severity] ?? "grey"}
          content={issue.severity}
        />{" "}
        <Location issue={issue} sections={sections} />
        {issue.message}
      </List.Item>
    ))}
  </List>
);
FindingList.propTypes = {
  issues: PropTypes.array.isRequired,
  sections: PropTypes.array.isRequired,
};

export const ReviewChecks = ({ url, checks, sections }) => {
  const { issues, running, done } = useFindingsRun();
  const [showAll, setShowAll] = useState(false);

  const run = () => {
    updateFindings(() => ({ issues: [], running: checks, done: [] }));
    checks.forEach((check) => {
      axios
        .get(url, { params: { check: check.id } })
        .then(({ data }) => data.issues)
        .catch((error) => [
          {
            severity: "warning",
            location: check.label,
            message: `The check could not run: ${
              error.response?.data?.message ?? error.message
            }`,
          },
        ])
        .then((found) =>
          updateFindings((state) => ({
            issues: [...state.issues, ...found].sort(
              (a, b) => rank(a) - rank(b)
            ),
            running: state.running.filter((c) => c.id !== check.id),
            done: [...state.done, { ...check, count: found.length }],
          }))
        );
    });
  };

  const busy = running.length > 0;
  // the findings the form has no place for (ReviewFindings' isUnplaced)
  const unplaced = (issues ?? []).filter(isUnplaced);
  return (
    <div className="mbdb-review-checks">
      <Button
        type="button"
        primary
        loading={busy}
        disabled={busy}
        content={issues ? "Run checks again" : "Run checks"}
        onClick={run}
      />
      {busy && (
        <Message info icon>
          <Icon name="circle notched" loading />
          <Message.Content>
            Still running: {running.map((c) => c.label).join(", ")}. Findings
            appear as each check finishes.
            {done.length > 0 && (
              <>
                <br />
                Finished:{" "}
                {done.map((c) => `${c.label} (${c.count})`).join(", ")}
              </>
            )}
          </Message.Content>
        </Message>
      )}
      {issues && !busy && issues.length === 0 && (
        <Message positive content="The checks found no issues." />
      )}
      {issues?.length > 0 && (
        // a color, not the warning state: inside .ui.form Semantic UI hides
        // .warning/.error/.success messages unless the form itself has that state
        <Message color="yellow">
          <Message.Header>
            {busy ? "So far, the" : "The"} checks found {issues.length} possible
            issue{issues.length === 1 ? "" : "s"}
          </Message.Header>
          <p>
            They are shown in yellow at the fields, and counted on the tabs and
            on the list rows that hold them.
          </p>
          {unplaced.length > 0 && (
            <FindingList issues={unplaced} sections={sections} />
          )}
          <Button
            type="button"
            basic
            size="small"
            content={showAll ? "Hide the list" : "Show all as a list"}
            onClick={() => setShowAll((shown) => !shown)}
          />
          {showAll && <FindingList issues={issues} sections={sections} />}
        </Message>
      )}
    </div>
  );
};

ReviewChecks.propTypes = {
  url: PropTypes.string.isRequired,
  checks: PropTypes.arrayOf(
    PropTypes.shape({ id: PropTypes.string, label: PropTypes.string })
  ).isRequired,
  // the form's tabs (key, includesPaths): which one a finding's link opens
  sections: PropTypes.array.isRequired,
};
