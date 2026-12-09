import React, { useContext } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { OverridableContext } from "react-overridable";
import { FundingField } from "@js/invenio_vocabularies";
import {
  FieldHelp,
  Form,
  HelpLabel,
  Label,
  List,
  useReviewMode,
} from "mbdb-semantic-ui-react";
import {
  collectMessages,
  mergedErrorNode,
  useFieldErrors,
} from "@js/mbdb/forms/building-blocks/errors";
import { ErrorMessages } from "@js/mbdb/forms/building-blocks/ErrorMessages";
import { useModelFieldData } from "@js/mbdb/forms/building-blocks/fieldData";
import { VocabularyValue } from "@js/mbdb/forms/building-blocks/DetailView/values";
import { MbdbVocabularyField } from "@js/mbdb/forms/shared/VocabularyFields/MbdbVocabularyField";
import { describeAffiliation } from "@js/mbdb/forms/shared/VocabularyFields/describers";
import { FUNDING_REFERENCES_PATH } from "./path";

// The funding references: invenio's funding field (as in the community
// settings): a card per grant, "Add" searches the awards in OpenAIRE
// (/api/openaire/awards, common/openaire.py), "Add custom" enters a funder
// and the award's number, title and link. The record keeps RDM's funding
// shape, also of records imported from rdm12 (fundingValues.js converts a
// custom award's title and link). Label and help come from the model.

// the awards search of the "Add" modal: OpenAIRE, paged and filtered by funder
export const SEARCH_CONFIG = {
  searchApi: {
    axios: {
      url: "/api/openaire/awards",
      headers: { Accept: "application/json" },
      withCredentials: false,
    },
  },
  initialQueryState: {
    queryString: "",
    sortBy: "bestmatch",
    sortOrder: "asc",
    layout: "list",
    page: 1,
    size: 5,
  },
};

// an OpenAIRE hit (common/openaire.py _suggestion) as the field's award
export const deserializeAward = (award) => ({
  id: award.id,
  number: award.number,
  title: award.title_l10n,
  ...(award.acronym && { acronym: award.acronym }),
  funder: award.funder,
});

export const deserializeFunder = (funder) => ({
  id: funder?.id,
  ...(funder?.name && { name: funder.name }),
});

// a funder picked in "Add custom" is stored by its id only: its name is looked up
const FunderName = ({ funder }) =>
  funder?.name ?? (funder?.id ? <VocabularyValue vocabulary="funders" value={funder} /> : "");

// The card of one grant: the award's title (or acronym) with its number, the
// funder below. An award with a number only (some of rdm12's) keeps the
// number, under the funder's name.
export const computeFundingContents = (funding) => {
  const award = funding?.award;
  const funder = <FunderName funder={funding?.funder} />;
  const title = award?.title || award?.acronym;
  if (title) {
    return { headerContent: title, descriptionContent: funder, awardOrFunder: "award" };
  }
  return {
    headerContent: funder,
    descriptionContent: "",
    awardOrFunder: award?.number || award?.url ? "award" : "funder",
  };
};

// The registries also match on what the option text does not show (a grant
// number, "GAČR"), so the dropdown must not filter their results by its text.
const keepAllOptions = (options) => options;

// "Add custom": the funder from ROR and MBDB's funders, a missing one added
// ("Add new funder:"), as everywhere in the deposit form; invenio's searches
// only the local funders vocabulary.
export const CUSTOM_FUNDER_ID = "InvenioVocabularies.CustomAwardForm.RemoteSelectField.Container";

const CustomAwardFunder = ({ fieldPath }) => (
  <MbdbVocabularyField
    fieldPath={fieldPath}
    vocabularyName="funders"
    suggestionAPIUrl="/api/ror/funders"
    searchQueryParamName="q"
    search={keepAllOptions}
    describe={describeAffiliation}
    addNewUrl="/api/ror/funders"
    additionLabel="Add new funder: "
    label="Funder"
    required
  />
);

CustomAwardFunder.propTypes = {
  fieldPath: PropTypes.string.isRequired,
};

// review mode: the same cards, without the buttons
const FundingCards = ({ items }) => (
  <List className="mbdb-funding-cards">
    {items.map((funding, index) => {
      const { headerContent, descriptionContent, awardOrFunder } =
        computeFundingContents(funding);
      return (
        // eslint-disable-next-line react/no-array-index-key -- a read-only list
        <List.Item key={index}>
          <List.Content>
            <List.Header>
              <span className="mr-5">{headerContent}</span>
              {awardOrFunder === "award" && funding?.award?.number && (
                <Label basic size="mini">
                  {funding.award.number}
                </Label>
              )}
            </List.Header>
            {descriptionContent && <List.Description>{descriptionContent}</List.Description>}
          </List.Content>
        </List.Item>
      );
    })}
  </List>
);

FundingCards.propTypes = {
  items: PropTypes.array.isRequired,
};

export const FundingReferences = () => {
  const formik = useFormikContext();
  const reviewMode = useReviewMode();
  const data = useModelFieldData(FUNDING_REFERENCES_PATH, {});
  const { hasError } = useFieldErrors(FUNDING_REFERENCES_PATH);
  // the list's and its grants' messages (e.g. an award OpenAIRE does not know)
  const messages = [
    ...new Set(collectMessages(mergedErrorNode(formik, FUNDING_REFERENCES_PATH), [])),
  ];
  // the funder picker of "Add custom" only here: the community settings keep invenio's
  const overrides = useContext(OverridableContext);
  const items = getIn(formik.values, FUNDING_REFERENCES_PATH) ?? [];

  let content;
  if (reviewMode) {
    content =
      items.length > 0 ? (
        <FundingCards items={items} />
      ) : (
        <p className="mbdb-muted-text">No items yet</p>
      );
  } else {
    content = (
      <OverridableContext.Provider
        value={{ ...overrides, [CUSTOM_FUNDER_ID]: CustomAwardFunder }}
      >
        <FundingField
          fieldPath={FUNDING_REFERENCES_PATH}
          // the label is the model's, above (with its help)
          label=""
          labelIcon=""
          searchConfig={SEARCH_CONFIG}
          deserializeAward={deserializeAward}
          deserializeFunder={deserializeFunder}
          computeFundingContents={computeFundingContents}
        />
      </OverridableContext.Provider>
    );
  }

  return (
    <Form.Field required={data.required} error={hasError}>
      {data.label && (
        <label htmlFor={FUNDING_REFERENCES_PATH}>
          <HelpLabel label={data.label} help={data.helpText} />
        </label>
      )}
      {data.helpText && <FieldHelp help={data.helpText} />}
      {/* mbdb-funding-field: gap between invenio's Add / Add custom buttons */}
      <div className="mbdb-funding-field">{content}</div>
      <ErrorMessages messages={messages} />
    </Form.Field>
  );
};
