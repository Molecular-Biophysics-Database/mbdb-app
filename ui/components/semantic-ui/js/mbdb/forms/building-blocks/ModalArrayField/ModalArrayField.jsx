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
  Menu,
  Popup,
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
import {
  itemIndexIn,
  useOpenFieldRequest,
} from "@js/mbdb/forms/building-blocks/openFieldRequest";

// The side list as a tree across the modal levels (entity › component,
// environment › constituent › component): the outermost list with
// `navChildren` builds the whole tree from the values and gives each nested
// list, through this context, the tree and a way to go anywhere in it. A node
// is addressed by its indexes from the top ([item, child, grandchild]; a
// child's index is flat across its item's child lists). Each level that edits
// an item with children provides, for its child lists: { childOffsets:
// { <child list path>: <its first child's flat index> }, specs: { <child key>:
// spec }, addr (the edited item's address), tree, title, select(addr),
// pending (the address below this item to open), clearPending, setChildOpen,
// renderRootAdd(before), closeChain (closes the levels up to the top, keeping
// the edits), hasNodeAdds }. The files' modal provides the same value.
export const NavTree = React.createContext(null);

// a navChildren spec: "Kind" (a child list's label), or { kind, children
// (its items' own child lists, the same shape), add: (child) => Add specs }
const childEntries = (spec) =>
  typeof spec === "string" ? [[spec, undefined]] : Object.entries(spec ?? {});
const kindOf = (spec) => (typeof spec === "string" ? spec : spec?.kind);
const subSpec = (spec) =>
  typeof spec === "object" ? spec?.children : undefined;
// where each child list of `item` starts in its flat list of children
const childOffsetsOf = (entries, item, itemPath) => {
  let n = 0;
  return Object.fromEntries(
    entries.map(([key]) => {
      const start = n;
      n += Array.isArray(item?.[key]) ? item[key].length : 0;
      return [`${itemPath}.${key}`, start];
    })
  );
};
const startsWith = (addr, prefix) =>
  prefix.length <= addr.length && prefix.every((v, i) => addr[i] === v);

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
  showHeader = true,
  renderForm,
  detailGroups,
  detailProps,
  navTitle,
  navType = true,
  navChildren,
  navNumbered = false,
  navDescription,
  addNoun,
  navChildAdd,
}) => {
  const { values, setFieldValue } = useFormikContext();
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
  // an error clicked in the summary, inside one of the items: open it there
  // (a child list then opens its own item as it mounts)
  useOpenFieldRequest((path) => {
    const index = itemIndexIn(fieldPath, path);
    if (index !== null && index < items.length && session?.key !== index)
      openEdit(index, path);
  });

  // this list is (one of) the children of the item a parent level is
  // editing: its side list is the top level's tree, where its own items start
  // at `offset` among the item's children (an item may have several child
  // lists), and a node picked there opens here
  const tree = useContext(NavTree);
  const offset = tree?.childOffsets[fieldPath];
  const isChildList = offset !== undefined;
  const isRoot = !isChildList;
  const ownChild = (c) =>
    isChildList && c >= offset && c < offset + items.length;
  // the address below the edited item to open, once its child list mounts
  const [pending, setPending] = useState(null);
  // whether a child's modal is open in place of this one
  const [covered, setCovered] = useState(false);
  // a child list's open modal replaces the parent's on screen: the parent
  // hides while it is open (one modal whose body changes)
  const childOpen = isChildList && session !== null;
  // un-cover in the cleanup: it also runs when this list unmounts while open
  // (a jump to an item without children, e.g. a component -> a polymer)
  useEffect(() => {
    if (!childOpen) return undefined;
    tree.setChildOpen(true);
    return () => tree.setChildOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childOpen]);
  const pendingHere = tree?.pending ?? null;
  useEffect(() => {
    if (!pendingHere || !ownChild(pendingHere[0])) return;
    openEdit(pendingHere[0] - offset);
    setPending(pendingHere.length > 1 ? pendingHere.slice(1) : null);
    tree.clearPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingHere]);

  // the edited item's address, and its child lists (from the top's spec)
  const myAddr =
    session === null
      ? null
      : isRoot
      ? [session.key]
      : [...tree.addr, offset + session.key];
  const myEntries = isRoot
    ? childEntries(navChildren)
    : childEntries(subSpec(tree.specs?.[fieldPath.split(".").pop()]));
  // go to `addr`: below the edited item it opens there (the child lists do,
  // once mounted); anywhere else this level closes, keeping the edits, like
  // Done, and the level above goes there
  const select = (addr) => {
    if (isRoot && addr[0] !== session.key) openEdit(addr[0]);
    else if (!isRoot && !startsWith(addr, myAddr)) {
      done();
      tree.select(addr);
      return;
    }
    setPending(addr.length > myAddr.length ? addr.slice(myAddr.length) : null);
  };
  const closeChain = () => {
    if (isRoot) return;
    done();
    tree.closeChain();
  };

  // the top level: the whole tree, from the values. Under each item's
  // children, its own Add per child list (`navChildAdd(item)`, deeper the
  // spec's `add(child)`), adding to THAT item's list and going to the new
  // child (from whichever modal it is pressed in)
  const nodeAdd = (specs, item, itemPath, addr, entries) =>
    reviewMode || !specs?.length
      ? undefined
      : (onSelect) =>
          specs.map((spec) => (
            <ChildAddButton
              key={spec.key}
              label={spec.label}
              options={spec.options}
              onAdd={(value) => {
                const listPath = `${itemPath}.${spec.key}`;
                const list = getIn(values, listPath) ?? [];
                setFieldValue(listPath, [...list, cloneDeep(value)]);
                onSelect([
                  ...addr,
                  childOffsetsOf(entries, item, itemPath)[listPath] +
                    list.length,
                ]);
              }}
            />
          ));
  const childNodes = (item, itemPath, addr, entries) => {
    let flat = 0;
    return entries.flatMap(([key, spec]) =>
      (Array.isArray(item?.[key]) ? item[key] : []).map((child, j) => {
        const childAddr = [...addr, flat];
        flat += 1;
        const childPath = `${itemPath}.${key}.${j}`;
        const sub = childEntries(subSpec(spec));
        return {
          content: (
            <NavItem
              item={child}
              label={child?.type ?? ""}
              // the kind ("Constituent", "Solvent") only tells several child
              // lists apart; one ("Component") would repeat on every row
              kind={entries.length > 1 ? kindOf(spec) : undefined}
              withType={false}
            />
          ),
          children: childNodes(child, childPath, childAddr, sub),
          add: nodeAdd(
            typeof spec === "object" ? spec.add?.(child) : undefined,
            child,
            childPath,
            childAddr,
            sub
          ),
        };
      })
    );
  };
  const rootEntries = childEntries(navChildren);
  const treeNodes =
    isRoot && navTitle
      ? items.map((item, index) => ({
          content: (
            <NavItem
              item={item}
              label={itemLabel(item)}
              withType={navType}
              number={navNumbered ? index + 1 : undefined}
              description={navDescription?.(item)}
            />
          ),
          children: childNodes(
            item,
            `${fieldPath}.${index}`,
            [index],
            rootEntries
          ),
          add: nodeAdd(
            navChildAdd?.(item),
            item,
            `${fieldPath}.${index}`,
            [index],
            rootEntries
          ),
        }))
      : undefined;
  // whether the tree has per-item Adds (then a child list's own Add is not
  // repeated at the foot)
  const specHasAdds = (spec) =>
    childEntries(spec).some(
      ([, s]) => typeof s === "object" && (s.add || specHasAdds(s.children))
    );
  const hasNodeAdds = isRoot
    ? Boolean(navChildAdd) || specHasAdds(navChildren)
    : tree.hasNodeAdds;

  // the Add button (one option) or menu (several, and copies): under the
  // table and at the foot of the modal's side list. It says what it adds, as
  // a child's side list also holds its parent's Add. `before` runs first (a
  // child closes its modal before the parent's Add opens a new item).
  const noun = addNoun ?? (options.length === 1 ? options[0].label : null);
  const addText = `Add${noun ? ` ${noun}` : ""}`;
  const renderAdd = (before) => {
    const add = (value) => {
      before?.();
      openNew(value);
    };
    return options.length === 1 && copyOptions.length === 0 ? (
      <Button
        type="button"
        icon
        labelPosition="left"
        size="small"
        onClick={() => add(options[0].value)}
      >
        <Icon name="add" />
        {addText}
      </Button>
    ) : (
      // menu items only fire onClick — Semantic's default
      // selectOnBlur/selectOnNavigation would ADD an item on blur
      // or arrow keys. "icon" + "small" match the one-option button.
      <Dropdown
        text={addText}
        button
        labeled
        floating
        // not on focus: a closing modal returns focus here, which opened
        // the menu by itself
        openOnFocus={false}
        icon="add"
        className="icon small"
      >
        <Dropdown.Menu className="mbdb-add-menu">
          {options.map((option, i) => (
            <Dropdown.Item
              key={option.label ?? i}
              text={option.label}
              onClick={() => add(option.value)}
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
                  onClick={() => add(option.value)}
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
  };
  const addControl = reviewMode ? null : renderAdd();
  // an empty required list says what to add, not only that data is missing
  const shownMessages =
    items.length === 0 && noun
      ? listMessages.map((m) =>
          m === "Missing data for required field."
            ? `Add at least one ${noun}.`
            : m
        )
      : listMessages;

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
            {showHeader && (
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
            )}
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
        {/* on its own line, pointing at the list, not beside the Add */}
        {shownMessages.length > 0 && (
          <div className="mbdb-list-error">
            <ErrorMessages messages={shownMessages} />
          </div>
        )}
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
          covered={covered}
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
                  title: tree.title,
                  tree: tree.tree,
                  current: myAddr,
                  onSelect: select,
                  // the top level's Add (an entity), which first closes the
                  // levels up to it keeping their edits, like Done; this
                  // list's own Add only when the tree has no per-item Adds
                  add: addControl && (
                    <>
                      {!hasNodeAdds && addControl}
                      {tree.renderRootAdd?.(closeChain)}
                    </>
                  ),
                }
              : navTitle
              ? {
                  title: navTitle,
                  tree: treeNodes,
                  current: myAddr,
                  onSelect: select,
                  // always there, so another item can be added without
                  // closing the modal (the edits are kept, like switching)
                  add: addControl,
                }
              : undefined
          }
        >
          {myEntries.length > 0 ? (
            <NavTree.Provider
              value={{
                childOffsets: childOffsetsOf(
                  myEntries,
                  edited,
                  `${fieldPath}.${session.key}`
                ),
                specs: Object.fromEntries(myEntries),
                addr: myAddr,
                tree: isRoot ? treeNodes : tree.tree,
                title: isRoot ? navTitle : tree.title,
                select,
                pending,
                clearPending: () => setPending(null),
                setChildOpen: setCovered,
                renderRootAdd: isRoot
                  ? reviewMode
                    ? undefined
                    : renderAdd
                  : tree.renderRootAdd,
                closeChain: isRoot ? () => {} : closeChain,
                hasNodeAdds,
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
  // false drops the column headers (rows that read by themselves, e.g. names)
  showHeader: PropTypes.bool,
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
  // a parent level: (item) => [{ key, label, options }], one Add per child
  // list under the item in the tree (key: the child array, label: "Add
  // <label>", options: [{ label, value }], the new child's types)
  navChildAdd: PropTypes.func,
  // what the Add button/menu adds ("Add <addNoun>"); defaults to the only
  // option's label
  addNoun: PropTypes.string,
  // a spec value is the child list's label ("Component"), or { kind, children:
  // { <grandchild key>: spec }, add: (child) => [{ key, label, options }] }
  navChildren: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.objectOf(
      PropTypes.oneOfType([PropTypes.string, PropTypes.object])
    ),
  ]),
};

// an item's own Add in the tree: a button, and with several types a menu of
// them in a Popup — a portal, so the scrolling side list does not clip it
// (a Dropdown's menu would be)
const ChildAddButton = ({ label, options, onAdd }) => {
  const [open, setOpen] = useState(false);
  const button = (
    <Button
      type="button"
      icon
      labelPosition="left"
      size="mini"
      onClick={options.length === 1 ? () => onAdd(options[0].value) : undefined}
    >
      <Icon name="add" />
      {`Add ${label}`}
    </Button>
  );
  if (options.length === 1) return button;
  return (
    <Popup
      on="click"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      position="bottom left"
      basic
      className="mbdb-child-add-menu"
      trigger={button}
      content={
        <Menu vertical secondary size="small">
          {options.map((option) => (
            <Menu.Item
              key={option.label}
              content={option.label}
              onClick={() => {
                setOpen(false);
                onAdd(option.value);
              }}
            />
          ))}
        </Menu>
      }
    />
  );
};
ChildAddButton.propTypes = {
  label: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(
    PropTypes.shape({ label: PropTypes.string, value: PropTypes.object })
  ).isRequired,
  onAdd: PropTypes.func.isRequired,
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
