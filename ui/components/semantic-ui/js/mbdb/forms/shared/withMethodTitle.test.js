import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { withMethodTitle } from "./withMethodTitle";

let mockFormConfig = {};
jest.mock("@js/oarepo_ui/forms", () => ({
  useFormConfig: () => ({ config: mockFormConfig }),
}));

const heading = (config) => {
  mockFormConfig = config;
  const container = document.createElement("div");
  const Titled = withMethodTitle("MST", () => null);
  act(() => {
    ReactDOM.render(<Titled />, container);
  });
  return container.querySelector("h2").textContent;
};

it("says depositing, and reviewing in the read-only review form", () => {
  expect(heading({})).toBe("You are depositing MST data");
  expect(heading({ review_only: true })).toBe("You are reviewing MST data");
});
