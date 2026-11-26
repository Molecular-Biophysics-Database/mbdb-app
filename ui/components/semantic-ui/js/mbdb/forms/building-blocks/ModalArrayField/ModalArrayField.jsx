import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import cloneDeep from "lodash/cloneDeep";
import { applyEntityId } from "@js/mbdb/forms/building-blocks/DefaultsAndIds";
import {
  Button,
  Dropdown,
  FieldHelp,
  Form,
  HelpLabel,
  Icon,
  Table,
  useReviewMode,
} from "mbdb-semantic-ui-react";
import {
  useFieldErrors,
  useOwnErrorMessages,
} from "@js/mbdb/forms/building-blocks/errors";
import { ErrorMessages } from "@js/mbdb/forms/building-blocks/ErrorMessages";
import { valueUnitText } from "@js/mbdb/forms/building-blocks/DetailView/values";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";
import { useArrayRows } from "@js/mbdb/forms/building-blocks/useArrayRows";
import { SummaryItem } from "@js/mbdb/forms/building-blocks/SummaryItem";
import { DetailView } from "@js/mbdb/forms/building-blocks/DetailView";
import {
  EditModal,
  useEditSession,
} from "@js/mbdb/forms/building-blocks/EditModal";

// Summary table of complex objects; editing happens in a modal bound directly
// to the real Formik path (design/building-blocks/ModalArrayField.md).
export const ModalArrayField = ({
  fieldPath,
  label,
  help,
  required,
  minItems = 0,
  itemLabel,
  crumbLabel,
  crumbNoun,
  columns,
  newItemOptions,
  initialValue = {},
  withIds = false,
  renderForm,
  detailGroups,
  detailProps,
  navTitle,
  navType = true,
}) => {
  const { values } = useFormikContext();
  // review mode: no Add button or menu (and so the modal is never opened)
  const reviewMode = useReviewMode();
  const data = useModelFieldData(fieldPath, {
    label,
    helpText: help,
    required,
  });
  // error flag and list-level message read errors ∪ initialErrors
  const { hasError } = useFieldErrors(fieldPath);
  const listMessages = useOwnErrorMessages(fieldPath);
  // items/keys/remove/push/replace live in the shared array-rows hook
  const { items, keyFor, remove, push, replace } = useArrayRows(fieldPath);
  // the modal edit session is shared with ModalObjectField (open/snapshot/
  // cancel/done); this block keys it by item index and carries its
  // scrollToError flag through the open
  const {
    session,
    openNew: openNewSession,
    openExisting,
    cancel,
    done,
  } = useEditSession({
    read: (index) => getIn(values, `${fieldPath}.${index}`),
    restore: replace,
    remove,
  });

  const options = newItemOptions ?? [{ label: null, value: initialValue }];

  const openNew = (seed) => {
    // applyEntityId is the one place that decides how an entity gets its id
    const item = withIds ? applyEntityId(cloneDeep(seed)) : cloneDeep(seed);
    push(item);
    openNewSession(items.length);
  };
  const openEdit = (index, scrollToError = false) =>
    openExisting(index, { scrollToError });

  // the item currently being edited: its crumb goes to a nested modal's
  // breadcrumb (`crumbLabel`, default `itemLabel`) and its noun to the nested
  // Done button (specific to the level the caller nests fields into)
  const edited =
    session !== null ? getIn(values, `${fieldPath}.${session.key}`) : undefined;

  return (
    <>
      <Form.Field required={data.required} error={hasError}>
        {data.label && (
          // htmlFor points at the field path for OARepo error
          // scrolling; the list rows carry their own labels.
          <label htmlFor={fieldPath}>
            <HelpLabel label={data.label} help={data.helpText} />
          </label>
        )}
        {data.helpText && <FieldHelp help={data.helpText} />}
        {items.length === 0 ? (
          <p className="mbdb-muted-text">No items yet</p>
        ) : (
          <Table compact>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell />
                {columns.map((column) => (
                  <Table.HeaderCell key={column.label}>
                    {column.label}
                  </Table.HeaderCell>
                ))}
                <Table.HeaderCell />
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {items.map((value, index) => {
                const itemPath = `${fieldPath}.${index}`;
                return (
                  <SummaryItem
                    key={keyFor(value, index)}
                    fieldPath={itemPath}
                    cells={columns.map((c) => c.value)}
                    itemName={itemLabel(value)}
                    onEdit={(scrollToError) => openEdit(index, scrollToError)}
                    // count-based removal: every row is removable
                    // while more than `minItems` remain, so the first of
                    // several rows can be dropped. When exactly `minItems`
                    // rows are left, none is removable.
                    onRemove={
                      items.length > minItems ? () => remove(index) : undefined
                    }
                    detail={
                      detailGroups ? (
                        <DetailView
                          fieldPath={itemPath}
                          // a function picks the groups per item (each entity
                          // type has its own details)
                          groups={
                            typeof detailGroups === "function"
                              ? detailGroups(value)
                              : detailGroups
                          }
                          // id is an internal client uuid — never show it;
                          // detailProps (e.g. exclude) can override
                          exclude={["id"]}
                          {...detailProps}
                        />
                      ) : null
                    }
                  />
                );
              })}
            </Table.Body>
          </Table>
        )}
        <ErrorMessages messages={listMessages} />
        {!reviewMode &&
          (options.length === 1 ? (
            <Button
              type="button"
              icon
              labelPosition="left"
              size="small"
              onClick={() => openNew(options[0].value)}
            >
              <Icon name="add" />
              {`Add${options[0].label ? ` ${options[0].label}` : ""}`}
            </Button>
          ) : (
            // menu items only fire onClick — Semantic's default
            // selectOnBlur/selectOnNavigation would ADD an item on blur
            // or arrow keys. "icon" + "small" match the one-option button.
            <Dropdown
              text="Add"
              button
              labeled
              floating
              icon="add"
              className="icon small"
            >
              <Dropdown.Menu>
                {options.map((option, i) => (
                  <Dropdown.Item
                    key={option.label ?? i}
                    text={option.label}
                    onClick={() => openNew(option.value)}
                  />
                ))}
              </Dropdown.Menu>
            </Dropdown>
          ))}
      </Form.Field>
      {/* the modal is a SIBLING of Form.Field, not nested inside it
          (guide §8), so depth-2 modals stack correctly */}
      {session !== null && (
        <EditModal
          open
          onCancel={cancel}
          onDone={done}
          scrollToError={session.scrollToError}
          crumb={{
            label: (crumbLabel ?? itemLabel)(edited),
            noun:
              typeof crumbNoun === "function" ? crumbNoun(edited) : crumbNoun,
          }}
          header={`Edit ${itemLabel(edited)}`}
          // switching keeps the edits, like Done; Cancel then reverts only
          // the item it is pressed on
          nav={
            navTitle && items.length > 1
              ? {
                  title: navTitle,
                  items: items.map((item) => (
                    <NavItem
                      item={item}
                      label={itemLabel(item)}
                      withType={navType}
                    />
                  )),
                  active: session.key,
                  onSelect: (index) => openEdit(index),
                }
              : undefined
          }
        >
          {renderForm(`${fieldPath}.${session.key}`)}
        </EditModal>
      )}
    </>
  );
};

ModalArrayField.propTypes = {
  fieldPath: PropTypes.string.isRequired,
  label: PropTypes.string,
  help: PropTypes.string,
  required: PropTypes.bool,
  minItems: PropTypes.number,
  itemLabel: PropTypes.func.isRequired,
  // the breadcrumb a nested modal shows for this level (design ModalArrayField.md,
  // "where am I in stacked modals"): `crumbLabel(item)` defaults to `itemLabel`,
  // `crumbNoun` (a string, or `(item) => string`) is the nested Done button's noun.
  crumbLabel: PropTypes.func,
  crumbNoun: PropTypes.oneOfType([PropTypes.string, PropTypes.func]),
  columns: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string.isRequired,
      value: PropTypes.func.isRequired,
    })
  ).isRequired,
  newItemOptions: PropTypes.arrayOf(
    PropTypes.shape({ label: PropTypes.string, value: PropTypes.object })
  ),
  initialValue: PropTypes.object,
  withIds: PropTypes.bool,
  renderForm: PropTypes.func.isRequired,
  detailGroups: PropTypes.oneOfType([
    PropTypes.arrayOf(
      PropTypes.shape({
        title: PropTypes.string.isRequired,
        fields: PropTypes.arrayOf(
          PropTypes.oneOfType([
            PropTypes.string,
            PropTypes.shape({
              field: PropTypes.string.isRequired,
              vocabulary: PropTypes.string,
            }),
          ])
        ).isRequired,
      })
    ),
    // (itemValue) => groups, for per-type details (the entities table)
    PropTypes.func,
  ]),
  // extra DetailView props (exclude, requiredPaths).
  // `exclude` defaults to ["id"], the internal client uuid.
  detailProps: PropTypes.object,
  // lists all items on the left of the modal, under this title, to switch
  // between them
  navTitle: PropTypes.string,
  // whether a nav item shows the item's `type` above its name
  navType: PropTypes.bool,
};

// one item of the modal's left list: type (small), name (bold), molecular
// weight as value + unit (small); empty lines are left out
const NavItem = ({ item, label, withType }) => {
  const weight = valueUnitText(item?.molecular_weight);
  return (
    <>
      {withType && item?.type && (
        <span className="mbdb-modal-nav-small">{item.type}</span>
      )}
      <span className="mbdb-modal-nav-name">{item?.name || label}</span>
      {weight && <span className="mbdb-modal-nav-small">{weight}</span>}
    </>
  );
};

NavItem.propTypes = {
  item: PropTypes.object,
  // the name line when the item has no `name` (its itemLabel)
  label: PropTypes.node,
  withType: PropTypes.bool,
};
