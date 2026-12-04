import React from "react";
import ReactDOM from "react-dom";
import { act, Simulate } from "react-dom/test-utils";
import { Dropdown, isShowAllQuery } from "./Dropdown";

const OPTIONS = ["Affinity", "Quantification", "Other"].map((text) => ({
  key: text,
  value: text,
  text,
}));

let container;
afterEach(() => {
  ReactDOM.unmountComponentAtNode(container);
  container.remove();
});

const shownAfterTyping = (query, props = {}) => {
  container = document.createElement("div");
  document.body.appendChild(container);
  act(() => {
    ReactDOM.render(
      <Dropdown selection search options={OPTIONS} {...props} />,
      container
    );
  });
  const input = container.querySelector("input.search");
  act(() => {
    input.value = query;
    Simulate.change(input, { target: { value: query } });
  });
  return [...container.querySelectorAll(".menu .item")].map(
    (item) => item.textContent
  );
};

it.each(["*", " ", "   ", " * "])("%p shows all the choices", (query) => {
  expect(shownAfterTyping(query)).toEqual([
    "Affinity",
    "Quantification",
    "Other",
  ]);
});

it("other text still filters the choices", () => {
  expect(shownAfterTyping("fic")).toEqual(["Quantification"]);
});

it("a caller's own search function still filters other text", () => {
  const search = (options, query) =>
    options.filter((o) => o.text.startsWith(query));
  expect(shownAfterTyping("O", { search })).toEqual(["Other"]);
  expect(shownAfterTyping("*", { search })).toHaveLength(3);
});

it("tells show-all queries from searches", () => {
  expect(isShowAllQuery("*")).toBe(true);
  expect(isShowAllQuery("  ")).toBe(true);
  expect(isShowAllQuery("")).toBe(true);
  expect(isShowAllQuery("a*")).toBe(false);
  expect(isShowAllQuery("**")).toBe(false);
});
