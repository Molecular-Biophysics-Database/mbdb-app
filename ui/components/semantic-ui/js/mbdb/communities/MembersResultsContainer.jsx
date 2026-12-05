import React from "react";
import PropTypes from "prop-types";
import { Table } from "semantic-ui-react";
import { i18next } from "@translations/invenio_communities/i18next";

// The members' (read-only) Members tab: invenio-communities' header has 5 columns, but its rows
// (ManagerMembersResultItem) have 6 (with "Notifications"); the actions get room for "Leave...".
export const MembersResultsContainer = ({ results }) => (
  <Table>
    <Table.Header>
      <Table.Row>
        <Table.HeaderCell width={5}>{i18next.t("Members")}</Table.HeaderCell>
        <Table.HeaderCell width={2}>{i18next.t("Member since")}</Table.HeaderCell>
        <Table.HeaderCell width={2}>{i18next.t("Visibility")}</Table.HeaderCell>
        <Table.HeaderCell width={2}>{i18next.t("Notifications")}</Table.HeaderCell>
        <Table.HeaderCell width={2}>{i18next.t("Role")}</Table.HeaderCell>
        <Table.HeaderCell width={3} />
      </Table.Row>
    </Table.Header>
    <Table.Body>{results}</Table.Body>
  </Table>
);

MembersResultsContainer.propTypes = {
  results: PropTypes.array.isRequired,
};
