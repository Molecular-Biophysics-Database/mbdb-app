import { fundingFromForm, fundingToForm } from "./fundingValues";

// The funding as stored (also of records imported from rdm12,
// common/samples/convert_production.py) and as invenio's funding field edits it.
describe("funding references between the record and the form", () => {
  const picked = {
    funder: { id: "05k73zm37", name: "Academy of Finland" },
    award: { id: "05k73zm37::213912", number: "213912", title: { en: "PLTP" } },
  };
  const custom = {
    funder: { id: "01pv73b02", name: "Czech Science Foundation" },
    award: {
      number: "GA20-12345S",
      title: { en: "Kinases" },
      identifiers: [
        { scheme: "url", identifier: "https://gacr.cz/GA20-12345S" },
      ],
    },
  };
  const numberOnly = {
    funder: { id: "01pv73b02" },
    award: { number: "LM2023042" },
  };

  it("the form gets the titles as text and a custom award's link as url", () => {
    expect(fundingToForm([picked, custom, numberOnly])).toEqual([
      { ...picked, award: { ...picked.award, title: "PLTP" } },
      {
        ...custom,
        award: {
          number: "GA20-12345S",
          title: "Kinases",
          url: "https://gacr.cz/GA20-12345S",
        },
      },
      numberOnly,
    ]);
  });

  it("saving gives back what was stored: a picked award by its id, a custom one whole", () => {
    expect(
      fundingFromForm(fundingToForm([picked, custom, numberOnly]))
    ).toEqual([
      { ...picked, award: { id: "05k73zm37::213912" } },
      custom,
      numberOnly,
    ]);
  });

  it("an award added in the form gets a multilingual title", () => {
    expect(
      fundingFromForm([
        { funder: { id: "01pv73b02" }, award: { number: "1", title: "New" } },
      ])
    ).toEqual([
      {
        funder: { id: "01pv73b02" },
        award: { number: "1", title: { en: "New" } },
      },
    ]);
  });

  it("leaves a missing list and a grant without an award alone", () => {
    expect(fundingToForm(undefined)).toBeUndefined();
    expect(fundingFromForm([{ funder: { id: "x" } }])).toEqual([
      { funder: { id: "x" } },
    ]);
  });
});
