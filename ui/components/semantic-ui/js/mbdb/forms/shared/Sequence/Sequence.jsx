import React from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { Button, Label } from "mbdb-semantic-ui-react";
import { TextAreaField } from "@js/mbdb/forms/building-blocks/TextField";
import { blastUrl, countResidues, normalizeSequence } from "./sequenceText";

const LinkButton = (props) => (
  <Button
    as="a"
    primary
    circular
    size="small"
    target="_blank"
    rel="noreferrer"
    {...props}
  />
);

// The primary sequence of a polymer: UniProt and BLAST links (pills, as in
// rdm-12), a monospace textarea and a residue counter. Normalization (drop
// FASTA header, strip whitespace) is onBlur only — never on every keystroke or
// in an effect, or the cursor would jump mid-paste. The blur handler reads the
// value from Formik because the DOM value can lag one keystroke in tests and
// because semantic may pass the event only.
export const Sequence = ({ fieldPath }) => {
  const { values, setFieldValue } = useFormikContext();
  const sequence = getIn(values, fieldPath);
  return (
    <>
      <div className="mbdb-sequence-links">
        <LinkButton href="https://www.uniprot.org/" content="UniProt" />
        <LinkButton
          // with the sequence filled in once there is one
          href={
            sequence
              ? blastUrl(sequence)
              : "https://blast.ncbi.nlm.nih.gov/Blast.cgi"
          }
          content="BLAST"
        />
      </div>
      <TextAreaField
        fieldPath={fieldPath}
        monospace
        autoHeight
        onBlur={() => {
          const current = getIn(values, fieldPath);
          const normalized = normalizeSequence(current);
          // Skip the write when already normalized. Formik returns the same
          // values object for an equal value, so the real cost of a no-op
          // write is a dispatch plus a validation run (which resets `errors`).
          if (normalized !== current) setFieldValue(fieldPath, normalized);
        }}
      />
      <Label basic size="tiny">
        {`${countResidues(sequence)} residues`}
      </Label>
    </>
  );
};

Sequence.propTypes = {
  fieldPath: PropTypes.string.isRequired,
};
