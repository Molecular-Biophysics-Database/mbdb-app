import React, { useState } from "react";
import { useFormikContext } from "formik";
import { useStore } from "react-redux";
import { Button } from "semantic-ui-react";
import { save } from "@js/invenio_rdm_records/src/deposit/state/actions";

// Unlike the invenio_rdm_records PreviewButton, opens the preview even when the
// draft has validation errors; the record page then says it is incomplete.
export const PreviewButton = (props) => {
  const { values, isSubmitting, setErrors } = useFormikContext();
  const store = useStore();
  const [loading, setLoading] = useState(false);

  const handlePreview = async () => {
    setLoading(true);
    try {
      await store.dispatch(save(values));
    } catch (error) {
      // the draft was saved, it only failed validation
      if (error?.data?.links) {
        if (error.errors) setErrors(error.errors);
      } else {
        // the save itself failed: the deposit form shows the error
        setLoading(false);
        return;
      }
    }
    window.location = `${store.getState().deposit.record.links.record_html}?preview=1`;
  };

  return (
    <Button
      name="preview"
      type="button"
      disabled={isSubmitting || loading}
      loading={loading}
      onClick={handlePreview}
      content="Preview"
      {...props}
    />
  );
};
