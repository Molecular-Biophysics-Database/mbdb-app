import {
  DepositFormApp,
  TabForm,
  parseFormAppConfig,
  useFormConfig,
} from "@js/oarepo_ui/forms";
import React, { useState } from "react";
// not in @js/mbdb/forms: it loads the deposit state, which the section tests do not have
import { PublishButton } from "@js/mbdb/forms/building-blocks/PublishButton";
import { ErrorSummary } from "@js/mbdb/forms/building-blocks/ErrorSummary/ErrorSummary";
import { CommunityLabel } from "@js/mbdb/forms/building-blocks/CommunityLabel";
import PropTypes from "prop-types";
import ReactDOM from "react-dom";
import { DeleteButton, SaveButton } from "@js/invenio_rdm_records";
import {
  Button,
  HelpModeProvider,
  HelpModeToggle,
  ReviewModeProvider,
  useReviewMode,
  useReviewModeToggle,
} from "mbdb-semantic-ui-react";
import {
  ChemicalEnvironmentsSection,
  EntitiesOfInterestSection,
  MbdbDepositRecordSerializer,
  PreviewButton,
  RecordInformationSection,
  ResultsSection,
  entityHasField,
  requiredCompletion,
  withMethodTitle,
} from "@js/mbdb/forms";
// same file metadata as MST
import { FilesSection } from "@js/mst/forms/sections/Files";
import { MstFileApiClient } from "@js/mst/forms/sections/newFile";
import { dataAnalysisSection } from "@js/mst/forms/sections/DataAnalysis";
import { InstrumentSection } from "./sections/Instrument";
import { MeasurementProtocolSection } from "./sections/MeasurementProtocol";
import { MeasurementPositionsSection } from "./sections/MeasurementPositions";
import { MeasurementsSection } from "./sections/Measurements";
import { SensorSection } from "./sections/Sensor";

const { rootEl, config, ...rest } = parseFormAppConfig();
const recordSerializer = new MbdbDepositRecordSerializer();
const fileApiClient = new MstFileApiClient(
  {
    headers: {
      "vnd+json": {
        "Content-Type": "application/json",
        Accept: "application/vnd.inveniordm.v1+json",
      },
    },
  },
  config.default_transfer_type,
  config.enabled_transfer_types
);

// The Review toggle (design ReviewMode.md "Where it is switched on"): flips the
// mode held by ReviewModeRoot; the section re-reads it and remounts its content.
const ReviewToggle = () => {
  const review = useReviewMode();
  const toggle = useReviewModeToggle();
  return (
    <Button
      type="button"
      toggle
      active={review}
      content={review ? "Back to editing" : "Review"}
      onClick={toggle}
    />
  );
};

const sections = [
  RecordInformationSection,
  EntitiesOfInterestSection,
  ChemicalEnvironmentsSection,
  FilesSection,
  InstrumentSection,
  SensorSection,
  MeasurementPositionsSection,
  MeasurementProtocolSection,
  MeasurementsSection,
  ResultsSection,
  dataAnalysisSection({ withTimeWindow: false }),
].map((section) => ({
  // a tab is green only when every required field in it is filled
  sectionCompletion: (props) =>
    requiredCompletion({ ...props, belongs: entityHasField }),
  sectionCompletionThreshold: 1,
  ...section,
  component: withMethodTitle("SPR", section.component),
}));

// Above the form, as in mbdb-app-rdm-12 (dark, without icons).
const FormActions = () => {
  const { permissions } = useFormConfig();
  // read-only (ReviewFormMixin): nothing to save, publish or delete, and no
  // way back to editing
  if (config.review_only)
    return (
      <>
        <div className="mbdb-form-actions">
          <span className="ui label">Read-only review</span>
          {/* back to the record's page (the draft's preview) */}
          <a
            className="ui primary button"
            href={
              rest.record?.links?.preview_html ??
              `${window.location.pathname.replace(/\/edit$/, "")}?preview=1`
            }
          >
            View record
          </a>
          {config.request_url && (
            <a className="ui primary button" href={config.request_url}>
              View request
            </a>
          )}
        </div>
        <div className="mbdb-form-help-toggle">
          <HelpModeToggle />
        </div>
      </>
    );
  return (
    <>
      <div className="mbdb-form-actions">
        <div className="mbdb-form-actions-start">
          <SaveButton primary icon={null} labelPosition={null} content="Save" />
          <PreviewButton primary icon="eye" labelPosition={null} />
          <ReviewToggle />
        </div>
        {/* the steps that end the deposit, apart on the right */}
        <div className="mbdb-form-actions-end">
          <CommunityLabel />
          {permissions?.can_delete_draft && (
            <DeleteButton icon={null} labelPosition={null} />
          )}
          <PublishButton
            record={rest.record}
            primary
            positive={false}
            icon="paper plane"
            labelPosition={null}
          />
        </div>
      </div>
      <div className="mbdb-form-help-toggle">
        <HelpModeToggle />
      </div>
    </>
  );
};

const componentOverrides = {
  [`${config.overridableIdPrefix}.WizardForm.container`]: () => (
    <>
      <FormActions />
      <TabForm sections={sections} />
    </>
  ),
  // moved above the form
  [`${config.overridableIdPrefix}.TabForm.actions`]: () => null,
  // errors named by where they are; a click opens the modals on the way
  [`${config.overridableIdPrefix}.TabForm.TabContent.FormFeedbackPanel`]:
    ErrorSummary,
};

// The review state lives above DepositFormApp (so Formik is never remounted);
// the section reads it (useReviewMode) and remounts only its own content.
const ReviewModeRoot = ({ children }) => {
  // a read-only form (a reviewer, ReviewFormMixin) opens and stays in review
  const [review, setReview] = useState(Boolean(config.review_only));
  return (
    <ReviewModeProvider review={review} onToggle={() => setReview((v) => !v)}>
      {children}
    </ReviewModeProvider>
  );
};

ReviewModeRoot.propTypes = { children: PropTypes.node };

// Help as "?" icons by default; HelpModeToggle switches every field to the
// help text under it and back.
const HelpModeRoot = ({ children }) => {
  const [mode, setMode] = useState("popup");
  return (
    <HelpModeProvider
      mode={mode}
      onToggle={() => setMode((m) => (m === "popup" ? "invenio" : "popup"))}
    >
      {children}
    </HelpModeProvider>
  );
};

HelpModeRoot.propTypes = { children: PropTypes.node };

ReactDOM.render(
  <HelpModeRoot>
    <ReviewModeRoot>
      <DepositFormApp
        config={config}
        {...rest}
        sections={sections}
        recordSerializer={recordSerializer}
        fileApiClient={fileApiClient}
        componentOverrides={componentOverrides}
        useWizardForm
      />
    </ReviewModeRoot>
  </HelpModeRoot>,
  rootEl
);
