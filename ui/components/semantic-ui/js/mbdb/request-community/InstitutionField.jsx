import React from "react";
import PropTypes from "prop-types";
import { Formik } from "formik";
import { RemoteSelectField } from "react-invenio-forms";
import { describeAffiliation } from "@js/mbdb/forms/shared/VocabularyFields/describers";

// "Request a community" (ui/pages, pages/request_community.html): the institution is picked as in the
// deposit form's affiliations - ROR and MBDB's own organizations (/api/ror/affiliations), the name with
// its location. The page's form is plain HTML: the pick goes to its hidden inputs, the name always,
// the id when picked (a typed name becomes a new organization when the request is accepted).
export const InstitutionField = ({ initialName, initialId, nameInput, idInput }) => {
  const write = (name, id) => {
    nameInput.value = name ?? "";
    idInput.value = id ?? "";
  };
  const initial = initialName ? [{ key: initialId || initialName, value: initialId || initialName, text: initialName }] : [];
  return (
    <Formik initialValues={{ institution: initialId || initialName || "" }} onSubmit={() => {}}>
      <RemoteSelectField
        fieldPath="institution"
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
            description: describeAffiliation(hit),
          }))
        }
        serializeAddedValue={(value) => ({ key: value, value, text: value, mbdbAddition: true })}
        onValueChange={({ data, formikProps }, selected) => {
          const option = selected.find((o) => o.value === data.value);
          formikProps.form.setFieldValue("institution", data.value ?? "");
          write(option?.text ?? data.value, option && !option.mbdbAddition ? option.value : "");
        }}
        placeholder="Search for your institution by name"
        noQueryMessage="Search for your institution..."
        additionLabel="Not in the list, use the name: "
        allowAdditions
        additionPosition="bottom"
        clearable
        search={(options) => options}
        label=""
      />
    </Formik>
  );
};

InstitutionField.propTypes = {
  initialName: PropTypes.string,
  initialId: PropTypes.string,
  nameInput: PropTypes.object.isRequired,
  idInput: PropTypes.object.isRequired,
};

InstitutionField.defaultProps = {
  initialName: "",
  initialId: "",
};
