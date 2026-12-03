/* Summary cells are positional by design (index is their identity). */
/* eslint-disable react/no-array-index-key */
import React, { useState } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import {
  Button,
  Confirm,
  Icon,
  Label,
  Table,
  useDisclosureDefault,
  useReviewMode,
} from "mbdb-semantic-ui-react";
import { hasData, useFieldErrors } from "@js/mbdb/forms/building-blocks/errors";
import {
  FindingCount,
  FindingListRow,
} from "@js/mbdb/forms/building-blocks/ReviewFindings";

// A one-line summary row of a complex object plus, when `detail` is given, a
// second row with the read-only details (design/building-blocks/SummaryItem.md).
// Must be rendered inside a Semantic Table inside Formik.
export const SummaryItem = ({
  fieldPath,
  cells,
  onEdit,
  onRemove,
  onDuplicate,
  detail = null,
  itemName,
}) => {
  const { values } = useFormikContext();
  // Initial only: the playground's one-shot "Expand/Collapse all" default
  // (undefined in the deposit form, so closed as before); a user toggle wins.
  const disclosure = useDisclosureDefault();
  const [open, setOpen] = useState(() => disclosure === "open");
  const [confirming, setConfirming] = useState(false);
  // review mode: no Edit, no Remove; the error badge is a static label
  const reviewMode = useReviewMode();
  const value = getIn(values, fieldPath);
  // badge reads errors ∪ initialErrors so it survives the first edit
  const { count: errorCount } = useFieldErrors(fieldPath);

  const colSpan = cells.length + 2; // toggle cell + data cells + actions cell

  const requestRemove = () =>
    hasData(value) ? setConfirming(true) : onRemove();

  // Row clicks and Enter toggle the details, except clicks on buttons, and
  // except clicks inside the Confirm portal: React bubbles synthetic events
  // through portals, so a dimmer/text click would otherwise reach the row.
  const onRowClick = (e) => {
    if (!detail || e.target.closest("button")) return;
    if (!e.currentTarget.contains(e.target)) return;
    setOpen((prev) => !prev);
  };
  const onRowKeyDown = (e) => {
    if (!detail || e.key !== "Enter" || e.target.closest("button")) return;
    setOpen((prev) => !prev);
  };

  return (
    <>
      <Table.Row
        // where a finding's link in the checks' list scrolls to (goToFinding)
        data-finding-path={fieldPath}
        className={open ? "mbdb-row-open" : undefined}
        onClick={onRowClick}
        onKeyDown={onRowKeyDown}
        tabIndex={detail ? 0 : undefined}
      >
        <Table.Cell collapsing>
          {detail && (
            <Button
              basic
              icon
              size="mini"
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Hide" : "Show"} details of ${itemName}`}
              onClick={() => setOpen((prev) => !prev)}
            >
              {open ? "▾" : "▸"}
            </Button>
          )}
        </Table.Cell>
        {cells.map((cell, i) => {
          const text = cell(value) ?? "";
          return (
            <Table.Cell key={i}>
              {text === "" ? <span className="mbdb-muted-text">—</span> : text}
            </Table.Cell>
          );
        })}
        <Table.Cell collapsing textAlign="right">
          {/* the reviewer's check findings inside this item (ReviewFindings) */}
          <FindingCount paths={[fieldPath]} />
          {errorCount > 0 &&
            (reviewMode ? (
              <Label color="red" size="mini">
                {`${errorCount} ${errorCount === 1 ? "error" : "errors"}`}
              </Label>
            ) : (
              <Label
                color="red"
                as="button"
                type="button"
                size="mini"
                onClick={(e) => {
                  e.stopPropagation();
                  // the badge opens the editor at the first error (true);
                  // the plain Edit button does not scroll (false)
                  onEdit(true);
                }}
              >
                {`${errorCount} ${errorCount === 1 ? "error" : "errors"}`}
              </Label>
            ))}{" "}
          {!reviewMode && (
            <>
              <Button
                basic
                size="mini"
                type="button"
                onClick={() => onEdit(false)}
              >
                Edit
              </Button>{" "}
              {onDuplicate && (
                <>
                  <Button
                    basic
                    icon
                    size="mini"
                    type="button"
                    aria-label={`Duplicate ${itemName}`}
                    title="Duplicate"
                    onClick={onDuplicate}
                  >
                    <Icon name="copy outline" />
                  </Button>{" "}
                </>
              )}
            </>
          )}
          {!reviewMode && onRemove !== undefined && (
            <>
              <Button
                basic
                icon
                size="mini"
                type="button"
                aria-label={`Remove ${itemName}`}
                onClick={requestRemove}
              >
                <Icon name="close" />
              </Button>
              <Confirm
                open={confirming}
                header={`Remove ${itemName}?`}
                content="This cannot be undone."
                confirmButton="Remove"
                onCancel={() => setConfirming(false)}
                onConfirm={() => {
                  setConfirming(false);
                  onRemove();
                }}
              />
            </>
          )}
        </Table.Cell>
      </Table.Row>
      <FindingListRow path={fieldPath} colSpan={colSpan} />
      {detail && open && (
        <Table.Row className="mbdb-details mbdb-row-open">
          <Table.Cell colSpan={colSpan}>{detail}</Table.Cell>
        </Table.Row>
      )}
    </>
  );
};

SummaryItem.propTypes = {
  fieldPath: PropTypes.string.isRequired,
  cells: PropTypes.arrayOf(PropTypes.func).isRequired,
  onEdit: PropTypes.func.isRequired,
  onRemove: PropTypes.func,
  // adds a copy of the row (a "Duplicate" button), when given
  onDuplicate: PropTypes.func,
  detail: PropTypes.node,
  itemName: PropTypes.string.isRequired,
};
