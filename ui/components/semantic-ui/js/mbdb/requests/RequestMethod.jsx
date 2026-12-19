import React, { createContext, useContext } from "react";
import PropTypes from "prop-types";
import Overridable from "react-overridable";
import { withState } from "react-searchkit";
import { Dropdown, Icon, Label } from "semantic-ui-react";
import { AppMedia } from "@js/invenio_theme/Media";
import { i18next } from "@translations/i18next";
import {
  ComputerTabletRequestItem,
  MobileRequestItem,
} from "@js/invenio_requests/search";
import { RequestAction } from "@js/invenio_requests/request/actions/RequestAction";
import { currentUserId, isReviewRequest, ReviewerButton, reviewerName } from "./ReviewAssignment";

// The method of a request's record (MST, BLI, MP, SPR, ITC) as a pill beside its type label,
// as on the request page (record_title.html). The request title stores it
// (common.requests.titles: "MST: <title> (<pid>)"); the list shows it as the
// pill and the title without it.
// shortcut: read from the title prefix, so requests titled before the prefix
// existed show no pill; store the method on the request if that matters.
const METHOD_NAMES = {
  MST: "Microscale thermophoresis",
  BLI: "Bio-layer interferometry",
  MP: "Mass photometry",
  SPR: "Surface plasmon resonance",
  ITC: "Isothermal titration calorimetry",
};
const PREFIX = /^([A-Z]+): /;

export const splitMethod = (title = "") => {
  const match = title.match(PREFIX);
  return match && METHOD_NAMES[match[1]]
    ? { method: match[1], title: title.slice(match[0].length) }
    : { method: null, title };
};

// the item's request, its method and, while it is open, the reviewer working on it (ReviewAssignment)
const MethodContext = createContext({});

const ComputerTabletItem = withState(ComputerTabletRequestItem);
const MobileItem = withState(MobileRequestItem);

// InvenioAppRdm.DashboardRequests.ResultsList.item: upstream's dashboard item
// (invenio_app_rdm user_dashboard/requests.js), with the method split off
export const RequestsListItemWithMethod = ({ result }) => {
  const { method, title } = splitMethod(result.title);
  const reviewer = result.is_open ? result.expanded?.reviewers?.[0] : undefined;
  const shown = { ...result, title };
  const detailsURL = `/me/requests/${result.id}`;
  return (
    <MethodContext.Provider value={{ request: result, method, reviewer }}>
      <ComputerTabletItem result={shown} detailsURL={detailsURL} />
      <MobileItem result={shown} detailsURL={detailsURL} />
    </MethodContext.Provider>
  );
};
RequestsListItemWithMethod.propTypes = { result: PropTypes.object.isRequired };

// InvenioRequests.RequestTypeLabel: upstream's label (still overridable per
// type), followed by the method pill of the item it is in and who reviews it, or, while
// nobody does, "Assign to me" for the method reviewers (those who may accept it)
export const RequestTypeLabelWithMethod = ({ type }) => {
  const { request, method, reviewer } = useContext(MethodContext);
  const me = currentUserId();
  const canAssign =
    request && !reviewer && me && request.is_open && isReviewRequest(request) && request.links?.actions?.accept;
  return (
    <>
      <Overridable id={`RequestTypeLabel.layout.${type}`}>
        <Label>{type}</Label>
      </Overridable>
      {method && (
        <Label size="small" title={METHOD_NAMES[method]}>
          {method}
        </Label>
      )}
      {reviewer && (
        <Label size="small" basic title={i18next.t("Reviewer")}>
          <Icon name="user" />
          {reviewerName(reviewer)}
        </Label>
      )}
      {canAssign && (
        <ReviewerButton request={request} userId={me} primary compact size="mini">
          {i18next.t("Assign to me")}
        </ReviewerButton>
      )}
    </>
  );
};
RequestTypeLabelWithMethod.propTypes = { type: PropTypes.string.isRequired };

// InvenioRequests.RequestActions.layout in the dashboard's list: no Accept and Decline on review
// requests, the reviewer opens the request to review the draft; otherwise upstream's layout
// (invenio_requests request/actions/RequestActions.js), keep in sync on upgrade
const REVIEWER_ACTIONS = ["accept", "decline"];

export const RequestActionsWithoutReview = ({ request, actions: allActions, size }) => {
  const actions = isReviewRequest(request)
    ? allActions.filter((a) => !REVIEWER_ACTIONS.includes(a))
    : allActions;
  if (!actions.length) return null;
  const { MediaContextProvider, Media } = AppMedia;
  return (
    <MediaContextProvider>
      <Media greaterThanOrEqual="tablet" className="media-inline-block">
        {actions.map((action) => (
          <RequestAction action={action} key={action} requestType={request.type} size={size} />
        ))}
      </Media>
      <Media lessThan="tablet">
        <Dropdown text={i18next.t("Actions")} icon="caret down" floating labeled button className="icon tiny">
          <Dropdown.Menu>
            {actions.map((action) => (
              <RequestAction key={action} action={action} requestType={request.type} />
            ))}
          </Dropdown.Menu>
        </Dropdown>
      </Media>
    </MediaContextProvider>
  );
};
RequestActionsWithoutReview.propTypes = {
  request: PropTypes.object.isRequired,
  actions: PropTypes.arrayOf(PropTypes.string).isRequired,
  size: PropTypes.string,
};
