import React from "react";
import PropTypes from "prop-types";
import { VocabularyResultsListItemComponent } from "@js/oarepo_vocabularies/search/components";

// Upstream's awards list item, with the funder label linked to the funder's page.
// It renders `funder.name` as the label text, so the link goes in its place.
export const AwardResultsListItem = ({ result, ...props }) => {
  const { funder } = result;
  const linked = funder?.id
    ? {
        ...result,
        funder: {
          ...funder,
          name: (
            <a href={`/vocabularies/funders/${encodeURIComponent(funder.id)}`}>
              {funder.name || funder.id}
            </a>
          ),
        },
      }
    : result;
  return <VocabularyResultsListItemComponent result={linked} {...props} />;
};

AwardResultsListItem.propTypes = {
  result: PropTypes.object.isRequired,
};
