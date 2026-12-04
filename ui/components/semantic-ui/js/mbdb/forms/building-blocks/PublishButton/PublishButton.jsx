// SPDX-FileCopyrightText: 2024-2026 CESNET z.s.p.o.
// SPDX-License-Identifier: MIT

import React from "react";
import PropTypes from "prop-types";
import _get from "lodash/get";
import { useDispatch, useSelector } from "react-redux";
import { useFormikContext } from "formik";
import { Button } from "semantic-ui-react";
import { i18next } from "@translations/oarepo_ui/i18next";
import { PublishButton as InvenioPublishButton } from "@js/invenio_rdm_records";
import { DRAFT_PUBLISH_REQUEST_STARTED } from "@js/oarepo_ui/forms/state/deposit/types";
import { createPublishRequest } from "@js/oarepo_ui/forms/state/deposit/actions";
import { useDepositFormAction } from "@js/oarepo_ui/forms/hooks";
import {
  PUBLISH_DRAFT_REQUEST_TYPE,
  PUBLISH_CHANGED_METADATA_REQUEST_TYPE,
  PUBLISH_NEW_VERSION_REQUEST_TYPE,
} from "@js/oarepo_ui/forms/constants";

const PUBLISH_REQUEST_TYPES = [
  PUBLISH_DRAFT_REQUEST_TYPE,
  PUBLISH_CHANGED_METADATA_REQUEST_TYPE,
  PUBLISH_NEW_VERSION_REQUEST_TYPE,
];

const isDisabledByFiles = (values, filesState) => {
  const filesEnabled = _get(values, "files.enabled", false);
  const filesArray = Object.values(filesState?.entries ?? {});
  if (filesEnabled && filesArray.length === 0) return true;
  return !filesArray.every((file) => file.status === "finished");
};

// Copy of oarepo_ui's PublishButton (keep in sync when upgrading), except that
// community drafts use the publish request as well.
export const PublishButton = ({ record: _recordProp, ...props }) => {
  const dispatch = useDispatch();
  const { values, isSubmitting } = useFormikContext();
  const record = useSelector((state) => state.deposit.record);
  const filesState = useSelector((state) => state.files);
  const actionState = useSelector((state) => state.deposit.actionState);
  const canPublish = useSelector(
    (state) => state.deposit.permissions?.can_publish
  );

  const activeRequestType = record?.expanded?.request_types?.find(
    (rt) =>
      PUBLISH_REQUEST_TYPES.includes(rt.type_id) && rt.links?.actions?.create
  );
  // MBDB: drafts in a work community go to the method reviewers too, never
  // through Invenio's community-submission (common/workflows/community.py)
  const shouldUseRequestFlow = !!activeRequestType;

  const publishAction = React.useCallback(
    (formValues) =>
      dispatch(createPublishRequest(formValues, activeRequestType?.type_id)),
    [dispatch, activeRequestType]
  );
  const { handleAction } = useDepositFormAction({ action: publishAction });
  // MBDB: Invenio's button only to publish directly (role direct-publisher);
  // its "Submit for review" would go to the blocked community-submission
  if (!shouldUseRequestFlow) {
    return canPublish ? (
      <InvenioPublishButton record={_recordProp} {...props} />
    ) : null;
  }

  return (
    <Button
      name="publish"
      positive
      icon="upload"
      labelPosition="left"
      type="button"
      disabled={isSubmitting || isDisabledByFiles(values, filesState)}
      loading={isSubmitting && actionState === DRAFT_PUBLISH_REQUEST_STARTED}
      content={i18next.t("Submit publish request")}
      onClick={handleAction}
      {...props}
    />
  );
};

PublishButton.propTypes = {
  record: PropTypes.object,
};
