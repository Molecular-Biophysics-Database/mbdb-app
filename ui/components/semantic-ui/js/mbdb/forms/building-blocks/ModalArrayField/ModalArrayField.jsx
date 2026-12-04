import React, { useContext, useEffect, useState } from "react";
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

// The side list as a tree across two modal levels: a ModalArrayField with
// `navChildren` gives the nested list of the edited item's children the whole
// tree and a way to jump to another item's child. Another parent level (the
// files' modal) provides the same value: { childOffsets: { <list path>: <its
// first child's index> }, nav: { title, items, children, active },
// select(index, childIndex), pendingChild, clearPending, setChildOpen }.
export const NavTree = React.createContext(null);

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
  copyOptions = [],
  duplicate,
  initialValue = {},
  withIds = false,
  renderForm,
  detailGroups,
  detailProps,
  navTitle,
  navType = true,
  navChildren,
  navNumbered = false,
  navDescription,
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

  // this list is (one of) the children of the item a parent level is
  // editing: its side list is the parent's tree, where its own items start at
  // `offset` (a parent may have several child lists), and a child picked
  // there opens here
  const tree = useContext(NavTree);
  const offset = tree?.childOffsets[fieldPath];
  const isChildList = offset !== undefined;
  const ownChild = (c) =>
    isChildList && c !== null && c >= offset && c < offset + items.length;
  const pendingChild = tree?.pendingChild ?? null;
  // a child list's open modal replaces the parent's on screen: the parent
  // hides while it is open (one modal whose body changes)
  const childOpen = isChildList && session !== null;
  useEffect(() => {
    if (isChildList) tree.setChildOpen(childOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childOpen]);
  useEffect(() => {
    if (!ownChild(pendingChild)) return;
    openEdit(pendingChild - offset);
    tree.clearPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingChild]);

  // a parent level: each item's children, in the order of `navChildren`'s
  // keys, as one flat list under it
  const childKeys =
    typeof navChildren === "string"
      ? [[navChildren, undefined]]
      : Object.entries(navChildren ?? {});
  const childrenOf = (item) =>
    childKeys.flatMap(([key, kind]) =>
      (Array.isArray(item?.[key]) ? item[key] : []).map((child) => ({
        key,
        kind,
        child,
      }))
    );
  // the flat child index to open once its child list is mounted
  const [pending, setPending] = useState(null);
  // a parent level: whether a child's modal is open in place of this one
  const [covered, setCovered] = useState(false);
  const childNodes = navChildren
    ? items.map((item) =>
        childrenOf(item).map(({ kind, child }, i) => (
          <NavItem
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            item={child}
            label={child?.type ?? ""}
            kind={kind}
            withType={false}
          />
        ))
      )
    : undefined;
  const hasChildren = childNodes?.some((c) => c.length > 0);
  const navItems = items.map((item, index) => (
    <NavItem
      key={keyFor(item, index)}
      item={item}
      label={itemLabel(item)}
      withType={navType}
      number={navNumbered ? index + 1 : undefined}
      description={navDescription?.(item)}
    />
  ));
  // switching keeps the edits, like Done; a picked child opens in the nested
  // list once it is mounted (or at once, when it already is)
  const selectInTree = (index, childIndex) => {
    if (index !== session.key) openEdit(index);
    setPending(childIndex ?? null);
  };

  // the Add button (one option) or menu (several, and copies): under the
  // table and at the foot of the modal's side list
  const addControl = reviewMode ? null : options.length === 1 &&
    copyOptions.length === 0 ? (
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
      <Dropdown.Menu className="mbdb-add-menu">
        {options.map((option, i) => (
          <Dropdown.Item
            key={option.label ?? i}
            text={option.label}
            onClick={() => openNew(option.value)}
          />
        ))}
        {copyOptions.length > 0 && (
          <>
            <Dropdown.Divider />
            <Dropdown.Header content="Copy of" />
            {copyOptions.map((option, i) => (
              <Dropdown.Item
                // eslint-disable-next-line react/no-array-index-key
                key={i}
                className="mbdb-copy-option"
                onClick={() => openNew(option.value)}
              >
                {/* the source on its own line: Semantic's floated
                        description overlaps a long name */}
                <span>{option.label}</span>
                {option.description && (
                  <span className="mbdb-copy-from">{option.description}</span>
                )}
              </Dropdown.Item>
            ))}
          </>
        )}
      </Dropdown.Menu>
    </Dropdown>
  );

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
                    // every item is removable, also the last one: a list
                    // under minItems is the required-field error, not a
                    // hidden button (to replace the only item, remove it
                    // and add a new one)
                    onRemove={() => remove(index)}
                    onDuplicate={
                      duplicate ? () => openNew(duplicate(value)) : undefined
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
        {addControl}
      </Form.Field>
      {/* the modal is a SIBLING of Form.Field, not nested inside it
          (guide §8), so depth-2 modals stack correctly */}
      {session !== null && (
        <EditModal
          open
          onCancel={cancel}
          onDone={done}
          scrollToError={session.scrollToError}
          covered={navChildren ? covered : false}
          crumb={{
            label: (crumbLabel ?? itemLabel)(edited),
            noun:
              typeof crumbNoun === "function" ? crumbNoun(edited) : crumbNoun,
          }}
          header={`Edit ${itemLabel(edited)}`}
          // switching keeps the edits, like Done; Cancel then reverts only
          // the item it is pressed on
          nav={
            isChildList
              ? {
                  ...tree.nav,
                  activeChild: offset + session.key,
                  // adding from here adds to this list (a component), not the
                  // parent's
                  add: addControl,
                  onSelect: (index, childIndex) => {
                    if (index === tree.nav.active && ownChild(childIndex))
                      openEdit(childIndex - offset);
                    else {
                      // the parent itself or another list's child: keep the
                      // edits, like Done
                      done();
                      if (index !== tree.nav.active || childIndex !== undefined)
                        tree.select(index, childIndex);
                    }
                  },
                }
              : navTitle
              ? {
                  title: navTitle,
                  items: navItems,
                  children: childNodes,
                  active: session.key,
                  onSelect: selectInTree,
                  // always there, so another item can be added without
                  // closing the modal (the edits are kept, like switching)
                  add: addControl,
                }
              : undefined
          }
        >
          {navChildren ? (
            <NavTree.Provider
              value={{
                // where each child list of the edited item starts in its
                // flat list of children
                childOffsets: Object.fromEntries(
                  childKeys.map(([key], k) => [
                    `${fieldPath}.${session.key}.${key}`,
                    childKeys
                      .slice(0, k)
                      .reduce(
                        (n, [prev]) => n + (edited?.[prev]?.length ?? 0),
                        0
                      ),
                  ])
                ),
                nav: {
                  title: navTitle,
                  items: navItems,
                  children: childNodes,
                  active: session.key,
                },
                select: selectInTree,
                pendingChild: pending,
                setChildOpen: setCovered,
                clearPending: () => setPending(null),
              }}
            >
              {renderForm(`${fieldPath}.${session.key}`)}
            </NavTree.Provider>
          ) : (
            renderForm(`${fieldPath}.${session.key}`)
          )}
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
  // existing items to add a copy of, under "Copy of" in the Add menu:
  // `description` says where each is from
  copyOptions: PropTypes.arrayOf(
    PropTypes.shape({
      label: PropTypes.string,
      description: PropTypes.string,
      value: PropTypes.object,
    })
  ),
  // `(item) => copy`: a "Duplicate" button on each row adds and opens it
  duplicate: PropTypes.func,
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
  // the key of each item's child array (e.g. "components"): the side list
  // becomes a tree, here and in the children's nested modal, to jump between
  // an item and any item's children
  // several keys as `{ key: label }`, the label shown small above each child
  // (e.g. { constituents: "Constituent", solvent: "Solvent" })
  // number the side list's items (1., 2., ...), where names repeat or are long
  // (measurements)
  navNumbered: PropTypes.bool,
  // item -> a small line under its name in the side list (e.g. SPR's flow cell)
  navDescription: PropTypes.func,
  navChildren: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.objectOf(PropTypes.string),
  ]),
};

// one item of the modal's left list: type (small), name (bold), molecular
// weight as value + unit (small); empty lines are left out
const NavItem = ({ item, label, withType, kind, number, description }) => {
  const weight = valueUnitText(item?.molecular_weight);
  return (
    <>
      {kind && <span className="mbdb-modal-nav-small">{kind}</span>}
      {withType && item?.type && (
        <span className="mbdb-modal-nav-small">{item.type}</span>
      )}
      <span className="mbdb-modal-nav-name">
        {number && `${number}. `}
        {item?.name || label}
      </span>
      {description && (
        <span className="mbdb-modal-nav-small">{description}</span>
      )}
      {weight && <span className="mbdb-modal-nav-small">{weight}</span>}
    </>
  );
};

NavItem.propTypes = {
  item: PropTypes.object,
  // the name line when the item has no `name` (its itemLabel)
  label: PropTypes.node,
  withType: PropTypes.bool,
  // what list a tree child is from, shown small above its name
  kind: PropTypes.string,
  // the item's position, shown before its name
  number: PropTypes.number,
  // a small line under its name
  description: PropTypes.node,
};
