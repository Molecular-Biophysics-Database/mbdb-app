import React, { useEffect } from "react";
import { RDMRecordSearchBarElement } from "@js/invenio_app_rdm/search/components";

// The dashboard's requests: the "My requests" tab carries the same red count
// as the Requests tab (the requests waiting for the user, common.requests.waiting,
// which oarepo-communities lists under "My requests" by their receiver grants). The tab
// switch (invenio-requests SharedOrMineFilter) is not overridable, so the count
// is added beside its label, and again whenever the search re-renders it.
const BADGE = "mbdb-shared-tab-badge";

export const decorateSharedTab = (root = document) => {
  const count = root
    .querySelector(".page-subheader a.item.active .ui.red.label")
    ?.textContent.trim();
  if (!count) return;
  root.querySelectorAll(".ui.buttons > .ui.button").forEach((button) => {
    if (button.querySelector(`.${BADGE}`)) return;
    if (button.textContent.trim() !== "My requests") return;
    const badge = document.createElement("span");
    badge.className = `ui red circular mini label ${BADGE}`;
    badge.textContent = count;
    button.append(" ", badge);
  });
};

// InvenioAppRdm.DashboardRequests.SearchBar.element: upstream's search bar,
// mounted once on the page, keeping the badge on the tab
export const RequestsSearchBarWithSharedBadge = (props) => {
  useEffect(() => {
    decorateSharedTab();
    const observer = new MutationObserver(() => decorateSharedTab());
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return <RDMRecordSearchBarElement {...props} />;
};
