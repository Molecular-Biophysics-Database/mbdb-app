import React, { createContext, useContext } from "react";
import PropTypes from "prop-types";
import Overridable from "react-overridable";
import { withState } from "react-searchkit";
import { Label } from "semantic-ui-react";
import {
  ComputerTabletRequestItem,
  MobileRequestItem,
} from "@js/invenio_requests/search";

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

const MethodContext = createContext(null);

const ComputerTabletItem = withState(ComputerTabletRequestItem);
const MobileItem = withState(MobileRequestItem);

// InvenioAppRdm.DashboardRequests.ResultsList.item: upstream's dashboard item
// (invenio_app_rdm user_dashboard/requests.js), with the method split off
export const RequestsListItemWithMethod = ({ result }) => {
  const { method, title } = splitMethod(result.title);
  const shown = { ...result, title };
  const detailsURL = `/me/requests/${result.id}`;
  return (
    <MethodContext.Provider value={method}>
      <ComputerTabletItem result={shown} detailsURL={detailsURL} />
      <MobileItem result={shown} detailsURL={detailsURL} />
    </MethodContext.Provider>
  );
};
RequestsListItemWithMethod.propTypes = { result: PropTypes.object.isRequired };

// InvenioRequests.RequestTypeLabel: upstream's label (still overridable per
// type), followed by the method pill of the item it is in
export const RequestTypeLabelWithMethod = ({ type }) => {
  const method = useContext(MethodContext);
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
    </>
  );
};
RequestTypeLabelWithMethod.propTypes = { type: PropTypes.string.isRequired };
