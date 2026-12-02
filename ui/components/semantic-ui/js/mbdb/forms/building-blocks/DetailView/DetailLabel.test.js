import React from "react";
import {
  renderInForm,
  setFakeUiModel,
  unmountForm,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { DetailLabel } from "./DetailLabel";

// eslint-disable-next-line no-restricted-syntax -- canonical shared fake (§8)
jest.mock(
  "@js/oarepo_ui/forms",
  () =>
    jest.requireActual("@js/mbdb/forms/building-blocks/testUtils").oarepoFake
);

let container;
afterEach(() => {
  unmountForm(container);
  setFakeUiModel({});
});

const helpIcon = () => container.querySelector(".mbdb-help-icon");

it("withHelp adds the model's help icon; an own label keeps the help", () => {
  setFakeUiModel({ "s.ph": { label: "pH", helpText: "Acidity" } });
  container = renderInForm(<DetailLabel path="s.ph" fallback="ph" withHelp />);
  expect(container.textContent).toContain("pH");
  expect(helpIcon().getAttribute("aria-label")).toBe("Help: pH");
  unmountForm(container);

  container = renderInForm(
    <DetailLabel path="s.ph" fallback="ph" label="Acidity" withHelp />
  );
  expect(helpIcon().getAttribute("aria-label")).toBe("Help: Acidity");
});

it("without withHelp, or without help in the model, it is the bare label", () => {
  setFakeUiModel({ "s.ph": { label: "pH", helpText: "Acidity" } });
  container = renderInForm(<DetailLabel path="s.ph" fallback="ph" />);
  expect(helpIcon()).toBeNull();
  unmountForm(container);

  container = renderInForm(<DetailLabel path="s.x" fallback="x" withHelp />);
  expect(helpIcon()).toBeNull();
});
