import React from "react";
import PropTypes from "prop-types";
import { FieldLabel, RemoteSelectField } from "react-invenio-forms";
import { i18next } from "@translations/invenio_communities/i18next";
import { describeAffiliation } from "@js/mbdb/forms/shared/VocabularyFields/describers";

// The community settings' "Organizations": searched in ROR and MBDB's own organizations
// (/api/ror/affiliations, as the record form's affiliations), not only in the small local vocabulary.
// The settings form sends an organization it did not get from invenio's suggestions as { name },
// here the picked id; common/workflows/community.py (CommunityOrganizationsComponent) turns it, or a
// typed name, into an affiliations vocabulary item. Locked but for administrators: the server keeps the
// others' changes out (can_update_organizations), whom the settings page tells apart by can_delete.
export const MetadataOrganizations = ({ community }) => {
  const permissions = JSON.parse(document.getElementById("app")?.dataset?.permissions || "{}");
  // in the shape of the search hits: RemoteSelectField passes these through serializeSuggestions too
  // (a custom organization's value is its name, as in invenio's form)
  const initial = (community?.metadata?.organizations ?? []).map((org) => ({
    id: org.id ?? org.name,
    title_l10n: org.name,
  }));
  return (
    <RemoteSelectField
      fieldPath="metadata.organizations"
      suggestionAPIUrl="/api/ror/affiliations"
      // as oarepo's VocabularyField: typing or leaving the field must not pick the typed text
      selectOnBlur={false}
      selectOnNavigation={false}
      searchQueryParamName="q"
      initialSuggestions={initial}
      serializeSuggestions={(hits) =>
        hits.map((hit) => ({
          key: hit.id,
          value: hit.id,
          text: hit.title_l10n,
          description: describeAffiliation(hit), // as the deposit form's affiliations
        }))
      }
      label={
        <FieldLabel
          htmlFor="metadata.organizations"
          icon="university"
          label={i18next.t("Organizations")}
        />
      }
      placeholder={i18next.t("Search for an organization by name")}
      noQueryMessage={i18next.t("Search for organizations...")}
      additionLabel={i18next.t("Add organization: ")}
      allowAdditions
      clearable
      disabled={!permissions.can_delete}
      multiple
      search={(options) => options}
    />
  );
};

MetadataOrganizations.propTypes = {
  community: PropTypes.object,
};

MetadataOrganizations.defaultProps = {
  community: null,
};

export default MetadataOrganizations;
