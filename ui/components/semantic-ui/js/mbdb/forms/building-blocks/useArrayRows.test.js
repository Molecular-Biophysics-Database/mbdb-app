import React from "react";
import PropTypes from "prop-types";
import { act, Simulate } from "react-dom/test-utils";
import fs from "fs";
import path from "path";
import {
  dropReferences,
  findReferences,
  useArrayRows,
} from "@js/mbdb/forms/building-blocks/useArrayRows";
import { modelYamlPath } from "@js/mbdb/forms/building-blocks/testUtils";
import {
  renderInForm,
  unmountForm,
  ValueProbe,
  readProbe,
} from "@js/mbdb/forms/building-blocks/testUtils";

// jsdom has no WebCrypto; client-only row keys.
jest.mock("@js/mbdb/forms/building-blocks/randomUUID", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockRandomUUID()
);

const Rows = ({ fieldPath }) => {
  const { items, keyFor, remove, push, replace } = useArrayRows(fieldPath);
  return (
    <>
      <ul>
        {items.map((item, i) => (
          <li key={keyFor(item, i)} data-key={keyFor(item, i)}>
            {item.name}
          </li>
        ))}
      </ul>
      <button
        type="button"
        data-testid="remove-mid"
        onClick={() => remove(1)}
      />
      <button
        type="button"
        data-testid="remove-last"
        onClick={() => remove(items.length - 1)}
      />
      <button
        type="button"
        data-testid="push"
        onClick={() => push({ name: "added" })}
      />
      <button
        type="button"
        data-testid="replace"
        onClick={() => replace(0, { name: "replaced" })}
      />
    </>
  );
};
Rows.propTypes = { fieldPath: PropTypes.string.isRequired };

let container;

const mount = (ui, opts = {}) => {
  container = renderInForm(ui, opts);
};

afterEach(() => {
  unmountForm(container);
  container = null;
});

const click = async (testId) => {
  await act(async () => {
    Simulate.click(container.querySelector(`[data-testid="${testId}"]`));
  });
};
const keys = () =>
  [...container.querySelectorAll("li")].map((l) => l.dataset.key);
const names = () =>
  [...container.querySelectorAll("li")].map((l) => l.textContent);
const probe = () => readProbe(container);

describe("useArrayRows", () => {
  it("keys stay stable on remove-middle and last-remove clears the key", async () => {
    mount(
      <>
        <Rows fieldPath="list" />
        <ValueProbe path="list" />
      </>,
      {
        initialValues: {
          list: [{ name: "A" }, { name: "B" }, { name: "C" }],
        },
      }
    );
    const before = keys();
    expect(before).toHaveLength(3);
    expect(new Set(before).size).toBe(3); // all distinct

    // remove the middle row: A and C keep their keys
    await click("remove-mid");
    expect(names()).toEqual(["A", "C"]);
    expect(keys()).toEqual([before[0], before[2]]);

    // remove the last remaining rows: the whole key list empties and the
    // Formik key is cleared (never [])
    await click("remove-last");
    await click("remove-last");
    expect(names()).toEqual([]);
    expect(probe()).toBeNull();
  });

  it("push mints a fresh key; replace keeps the slot's key", async () => {
    mount(<Rows fieldPath="list" />, {
      initialValues: { list: [{ name: "A" }] },
    });
    const [a] = keys();

    await click("push");
    expect(names()).toEqual(["A", "added"]);
    const afterPush = keys();
    expect(afterPush[0]).toBe(a); // original key untouched
    expect(afterPush[1]).not.toBe(a); // new key minted

    await click("replace");
    expect(names()).toEqual(["replaced", "added"]);
    expect(keys()[0]).toBe(a); // replace keeps the slot key
  });

  it("removing a link target clears the fields that point to it", async () => {
    const env = { id: "env-1", name: "Buffer" };
    mount(
      <>
        <Rows fieldPath="envs" />
        <ValueProbe path="measurements" />
      </>,
      {
        initialValues: {
          envs: [
            { id: "env-0", name: "Other" },
            { ...env, ph: 7 },
          ],
          measurements: [
            {
              name: "M1",
              sample: { chemical_environment: env, position: "A1" },
            },
          ],
        },
      }
    );
    await click("remove-last");
    expect(names()).toEqual(["Other"]);
    expect(probe()).toEqual([{ name: "M1", sample: { position: "A1" } }]);
  });
});

describe("dropReferences", () => {
  const ref = { id: "p1", name: "Measurement" };
  const other = { id: "p2", name: "Reference" };

  it("unsets single references and drops them from lists", () => {
    expect(
      dropReferences(
        { position: ref, results: [ref, other], keep: { id: "p1", ph: 7 } },
        "p1"
      )
    ).toEqual({ results: [other], keep: { id: "p1", ph: 7 } });
  });

  it("unsets a list emptied by the removal, also a list in a list", () => {
    expect(
      dropReferences({ path: [[ref], [other, ref]], results: [ref] }, "p1")
    ).toEqual({ path: [[other]] });
    expect(dropReferences({ path: [[ref]] }, "p1")).toEqual({});
  });

  it("leaves everything else as it was", () => {
    const value = { a: [], b: "", c: 0, d: null, e: [other], f: { g: other } };
    expect(dropReferences(value, "p1")).toEqual(value);
  });
});

describe("findReferences", () => {
  it("names every field of the SPR sample that uses a chemical environment", () => {
    const sample = path.join(
      path.dirname(modelYamlPath()),
      "../common/samples/spr/rdm12-SPR-converted.json"
    );
    const record = JSON.parse(fs.readFileSync(sample, "utf8"));
    const found = findReferences(record, "chem-env-measurement-buffer");
    expect(found).toContain(
      "Measurements › Activation › Samples › 1 › Chemical environment"
    );
    expect(found).toContain(
      "Measurements › Activation › Reference samples › 1 › Chemical environment"
    );
    // the cleanup clears exactly the listed fields
    expect(
      findReferences(
        dropReferences(record, "chem-env-measurement-buffer"),
        "chem-env-measurement-buffer"
      )
    ).toEqual([]);
  });
});
