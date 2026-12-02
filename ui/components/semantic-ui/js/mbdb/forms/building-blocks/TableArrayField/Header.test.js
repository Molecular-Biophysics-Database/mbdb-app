import React from "react";
import {
  renderInForm,
  setStructuredUiModel,
  unmountForm,
} from "@js/mbdb/forms/building-blocks/testUtils";
import { HeaderRow } from "./Header";

jest.mock("@js/oarepo_ui/forms", () =>
  jest
    .requireActual("@js/mbdb/forms/building-blocks/testUtils")
    .mockOarepoForms()
);

let container;
afterEach(() => {
  unmountForm(container);
  setStructuredUiModel(undefined);
});

it("a column title takes its help from the array's item node", () => {
  setStructuredUiModel({
    children: {
      targets: {
        child: {
          children: {
            concentration: {
              label: { en: "Concentration" },
              help: { en: "Concentration of the entity" },
              required: true,
            },
          },
        },
      },
    },
  });
  container = renderInForm(
    <table>
      <HeaderRow fieldPath="targets" columns={[{ field: "concentration" }]} />
    </table>
  );
  expect(
    container.querySelector(".mbdb-help-icon").getAttribute("aria-label")
  ).toBe("Help: Concentration");
});
