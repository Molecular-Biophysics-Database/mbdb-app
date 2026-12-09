import React, { useContext, useEffect, useRef } from "react";
import { focusField } from "@js/mbdb/forms/building-blocks/focusField";
import PropTypes from "prop-types";
import { Button, Form, Modal } from "mbdb-semantic-ui-react";

// The parent levels a nested modal shows as a breadcrumb, and the short noun of
// the level just above it (for the nested Done button). Each level provides
// [...trail, crumb] to its children (design ModalArrayField.md, "where am I in
// stacked modals"). The trail is text, never a link: clicking a parent crumb
// would have to guess whether it means Cancel or Done.
export const EditModalTrail = React.createContext([]);

// The shared edit-modal shell used by ModalArrayField and ModalObjectField
// (design: Semantic Modal, scrolling content, Cancel/Done). The scrolling
// content is an overflow box, so a dropdown opened near its bottom is cut off
// by it; `mbdb-edit-modal` (custom-components.less) gives the box a minimum
// height that fits an open dropdown menu and a higher maximum than Semantic's.
// closeOnDimmerClick={false}: one accidental click must not discard edits;
// Escape still reaches onClose, which IS Cancel.
//
// Focus return lives here so both modal blocks get it for free: the element
// that had focus when the modal opened is captured (Modal onMount, a read of
// document.activeElement — no querying) and focused back on unmount. The
// modal keeps itself mounted briefly for the dimmer transition, so the
// cleanup runs after close; that delay is accepted.
export const EditModal = ({
  header,
  crumb,
  open,
  onCancel,
  onDone,
  children,
  size,
  scrollToError = false,
  nav,
  doneLabel,
  covered = false,
}) => {
  // the element with focus before the modal opened; focused back on close
  const triggerRef = useRef(null);
  // the modal's own content, used to scope the error scroll to this modal
  const contentRef = useRef(null);
  // the parent levels (empty at depth 1): one breadcrumb line + a return target
  const trail = useContext(EditModalTrail);
  // a nested modal is one size smaller, so the parent stays visible as a frame
  // (design cue 3); `size` is an explicit override. One with a side list is as
  // large as its parent: the list and the breadcrumb say where it sits.
  const inset = nav ? 0 : trail.length;
  const modalSize = size ?? (inset > 0 ? undefined : "large");
  const parentNoun =
    trail.length > 0 ? trail[trail.length - 1]?.noun : undefined;

  useEffect(
    () => () => {
      // unmount cleanup: focus returns to the element that opened the modal
      triggerRef.current?.focus?.();
    },
    []
  );

  // Opened from an error badge: scroll the first errored field into view; from
  // the error summary (`scrollToError` is a field path): that field, or the
  // nearest enclosing one found here.
  // DOM access is scoped to the modal's own contentRef (lead decision, guide
  // §8): no document.querySelector, no jQuery — a scoped querySelector on our
  // own element plus the native scrollIntoView (React 16.14 suffices).
  useEffect(() => {
    if (!open || !scrollToError) return;
    const box = contentRef.current;
    // a path: its field, scrolled to and focused (the cursor in it)
    if (typeof scrollToError === "string" && focusField(scrollToError, box))
      return;
    const el = box?.querySelector(".field.error, .error.field");
    el?.scrollIntoView({ block: "center" });
  }, [open, scrollToError]);

  // a switched item starts at its top, not where the previous one was scrolled
  // the side list as a tree: `nav.tree` (nodes, `current` the edited one's
  // address), or the two-level `items`/`children` form (the files' modal)
  const navTree = nav && (nav.tree ?? toNavNodes(nav));
  const current =
    nav &&
    (nav.current ??
      (nav.activeChild != null ? [nav.active, nav.activeChild] : [nav.active]));
  const onSelect =
    nav && (nav.tree ? nav.onSelect : (addr) => nav.onSelect(...addr));
  const currentKey = current?.join(".");
  const activeItemRef = useRef(null);
  useEffect(() => {
    // a long list (measurements) may have the edited item out of view
    activeItemRef.current?.scrollIntoView?.({ block: "nearest" });
    const box = contentRef.current?.closest(".scrolling.content");
    if (box && !scrollToError) box.scrollTop = 0;
  }, [currentKey, scrollToError]);

  // A Semantic Modal is a portal on document.body, so nothing inside it has a
  // `.ui.form` ancestor — and every Semantic form rule needs one: field/label
  // spacing, Form.Group columns, required asterisks, textareas. `as="div"`
  // gives the `ui form` class without a second <form> (Enter must not submit,
  // and a submit cannot reach the portal from the deposit form).
  const form = (
    <Form as="div">
      {/* keyed: a form's local state must not leak into the switched item */}
      <div ref={contentRef} key={currentKey}>
        {children}
      </div>
    </Form>
  );

  return (
    <EditModalTrail.Provider value={crumb ? [...trail, crumb] : trail}>
      <Modal
        className={[
          "mbdb-edit-modal",
          nav && "with-nav",
          // a nested level with the side list takes its parent's place
          // (the parent is `covered`): one modal whose body changes
          nav && trail.length > 0 && "replaces-parent",
          covered && "covered",
        ]
          .filter(Boolean)
          .join(" ")}
        size={modalSize}
        // the CSS insets each nested level, so its parent stays visible
        style={{ "--mbdb-modal-depth": inset }}
        open={open}
        onClose={onCancel}
        closeOnDimmerClick={false}
        onMount={() => {
          triggerRef.current = document.activeElement;
        }}
      >
        <Modal.Header>
          {trail.length > 0 && (
            // the parents, small and muted, above the title (cue 1)
            <div className="mbdb-modal-trail">
              {trail
                .map((parent) => parent?.label)
                .filter(Boolean)
                .join(" › ")}
              {" ›"}
            </div>
          )}
          {header}
        </Modal.Header>
        <Modal.Content scrolling>
          {nav ? (
            <div className="mbdb-modal-layout">
              <div className="mbdb-modal-side">
                <nav className="mbdb-modal-nav" aria-label={nav.title}>
                  <div className="mbdb-modal-nav-title">{nav.title}</div>
                  {renderNavNodes(navTree, [], {
                    current,
                    onSelect,
                    activeItemRef,
                  })}
                </nav>
                {/* outside the scrolling list, so its menu is not clipped */}
                {nav.add && <div className="mbdb-modal-nav-add">{nav.add}</div>}
              </div>
              {form}
            </div>
          ) : (
            form
          )}
        </Modal.Content>
        <Modal.Actions>
          <Button type="button" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" primary onClick={onDone}>
            {/* cue 2 (B2): name the destination at depth 2, plain "Done" at
                depth 1 (there is nothing to return to) */}
            {doneLabel ?? (parentNoun ? `Done, back to ${parentNoun}` : "Done")}
          </Button>
        </Modal.Actions>
      </Modal>
    </EditModalTrail.Provider>
  );
};

EditModal.propTypes = {
  header: PropTypes.node.isRequired,
  // this modal's own level: `{ label, noun }`, provided to a nested modal's
  // breadcrumb and return button. Omit at depth 1 (nothing nests above it).
  crumb: PropTypes.shape({
    label: PropTypes.node,
    noun: PropTypes.string,
  }),
  open: PropTypes.bool.isRequired,
  onCancel: PropTypes.func.isRequired,
  onDone: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired,
  size: PropTypes.oneOf(["small", "large", "fullscreen"]),
  // true: the first errored field; a field path: that field
  scrollToError: PropTypes.oneOfType([PropTypes.bool, PropTypes.string]),
  // hidden while a nested level's modal is open in its place
  covered: PropTypes.bool,
  // the Done button's text, when the action is more than closing (Upload)
  doneLabel: PropTypes.string,
  // the sibling items, listed on the left to switch between them, as a tree:
  // `tree` holds nodes { content, children: [nodes], add: (onSelect) =>
  // node (the node's own Add, under its children) }, `current` the edited
  // node's address ([item, child, ...]) and `onSelect(addr)` gets a clicked
  // one's. Or two levels as `items`, `children[i]` (item i's children),
  // `active`, `activeChild` and `onSelect(i, childIndex)`.
  nav: PropTypes.shape({
    title: PropTypes.string.isRequired,
    tree: PropTypes.arrayOf(PropTypes.object),
    current: PropTypes.arrayOf(PropTypes.number),
    items: PropTypes.arrayOf(PropTypes.node),
    children: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.node)),
    active: PropTypes.number,
    activeChild: PropTypes.number,
    onSelect: PropTypes.func.isRequired,
    // the list's Add button or menu, under the list
    add: PropTypes.node,
  }),
};

// the two-level nav (`items`, `children`) as tree nodes
export const toNavNodes = ({ items = [], children }) =>
  items.map((content, i) => ({
    content,
    children: (children?.[i] ?? []).map((child) => ({ content: child })),
  }));

const sameAddr = (a, b) =>
  a.length === b.length && a.every((v, i) => v === b[i]);
const isAncestor = (addr, of) =>
  addr.length < of.length && addr.every((v, i) => v === of[i]);

// the tree's rows, depth-first: an item, its children (indented by depth),
// then its own Add. The current node is marked; its ancestors are the
// highlighted branch.
const renderNavNodes = (nodes, prefix, ctx) =>
  nodes.map((node, i) => {
    const addr = [...prefix, i];
    const depth = prefix.length;
    const isCurrent = sameAddr(addr, ctx.current);
    const classes = [
      depth > 0 && "mbdb-modal-nav-child",
      isAncestor(addr, ctx.current) && "mbdb-modal-nav-branch",
    ].filter(Boolean);
    return (
      // rows can be neither reordered nor removed while open
      // eslint-disable-next-line react/no-array-index-key
      <React.Fragment key={i}>
        <button
          type="button"
          className={classes.length ? classes.join(" ") : undefined}
          style={depth > 0 ? { "--mbdb-nav-depth": depth } : undefined}
          ref={isCurrent ? ctx.activeItemRef : undefined}
          aria-current={isCurrent ? "true" : undefined}
          onClick={() => !isCurrent && ctx.onSelect(addr)}
        >
          {node.content}
        </button>
        {renderNavNodes(node.children ?? [], addr, ctx)}
        {node.add && (
          <div
            className="mbdb-modal-nav-child-add"
            style={{ "--mbdb-nav-depth": depth + 1 }}
          >
            {node.add(ctx.onSelect)}
          </div>
        )}
      </React.Fragment>
    );
  });
