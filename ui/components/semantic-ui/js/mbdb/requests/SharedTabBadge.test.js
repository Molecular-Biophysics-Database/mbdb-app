import { decorateSharedTab } from "./SharedTabBadge";

jest.mock("@js/invenio_app_rdm/search/components", () => ({
  RDMRecordSearchBarElement: () => null,
}));

const page = (count) => {
  document.body.innerHTML = `
    <div class="page-subheader"><a class="item active">Requests${
      count ? ` <span class="ui red circular mini label">${count}</span>` : ""
    }</a></div>
    <div class="ui buttons"><button class="ui button">My requests</button><button class="ui button">Shared with me</button></div>`;
};
const badges = () =>
  [...document.querySelectorAll(".mbdb-shared-tab-badge")].map((b) => [
    b.parentElement.textContent.trim(),
    b.textContent,
  ]);

it("puts the Requests tab's count on Shared with me, once", () => {
  page(2);
  decorateSharedTab();
  decorateSharedTab();
  expect(badges()).toEqual([["Shared with me 2", "2"]]);
});

it("adds nothing when nothing waits", () => {
  page(0);
  decorateSharedTab();
  expect(badges()).toEqual([]);
});
