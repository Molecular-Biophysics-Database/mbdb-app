import React, { useState } from "react";
import PropTypes from "prop-types";
import axios from "axios";
import { Button, Divider, Header, Message } from "semantic-ui-react";
import { i18next } from "@translations/i18next";

/**
 * Who of the method reviewers works on a review request (its `reviewers`, one at most):
 * informational, any reviewer may still accept or decline it (common/requests/review_assignment.py).
 * Only once the request is with the method reviewers (a role), not while its community's PI has it.
 */
const REVIEW_TYPES = ["publish_draft", "publish_new_version", "publish_changed_metadata"];

export const isReviewRequest = (request) =>
  REVIEW_TYPES.includes(request.type) && "group" in (request.receiver || {});

// templates/javascript.html
export const currentUserId = () =>
  document.getElementById("mbdb-current-user")?.dataset.userId || undefined;

export const reviewerName = (reviewer) =>
  reviewer?.profile?.full_name || reviewer?.username || i18next.t("Unknown user");

const http = axios.create({
  withCredentials: true,
  xsrfCookieName: "csrftoken",
  xsrfHeaderName: "X-CSRFToken",
  headers: { "Content-Type": "application/json" },
});

// refresh: the requests list reads the search index; reloaded, the request page's timeline shows the change
const setReviewer = (request, userId) =>
  http.put(request.links.self, { reviewers: userId ? [{ user: userId }] : [] }, { params: { refresh: true } });

/** A button that sets the request's reviewer (none: releases it), then reloads the page. */
export const ReviewerButton = ({ request, userId, children, ...props }) => {
  const [state, setState] = useState("idle");
  const onClick = async (event) => {
    event.preventDefault();
    setState("loading");
    try {
      await setReviewer(request, userId);
      window.location.reload();
    } catch (e) {
      console.error("Error changing the reviewer", e);
      setState("error");
    }
  };
  return (
    <>
      <Button size="small" {...props} loading={state === "loading"} disabled={state === "loading"} onClick={onClick}>
        {children}
      </Button>
      {state === "error" && (
        <Message negative size="small">
          {i18next.t("Changing the reviewer failed, please reload the page and try again.")}
        </Message>
      )}
    </>
  );
};

ReviewerButton.propTypes = {
  request: PropTypes.object.isRequired,
  userId: PropTypes.string,
  children: PropTypes.node.isRequired,
};

/** The request page's panel, above the creator (ReviewRequestMetadata). */
export const ReviewAssignment = ({ request, permissions }) => {
  if (!isReviewRequest(request)) return null;
  const me = currentUserId();
  const reviewer = request.expanded?.reviewers?.[0];
  const reviewerId = request.reviewers?.[0]?.user;
  const isMine = me !== undefined && String(reviewerId) === me;
  const canChange = request.status === "submitted" && permissions.can_action_accept && me;

  return (
    <>
      <Header as="h3" size="tiny">
        {i18next.t("Reviewer")}
      </Header>
      <p>
        {reviewer
          ? isMine
            ? i18next.t("You are reviewing this request.")
            : reviewerName(reviewer)
          : i18next.t("Nobody is reviewing this request yet.")}
      </p>
      {canChange && !isMine && (
        <ReviewerButton
          request={request}
          userId={me}
          primary={!reviewer}
          title={
            reviewer
              ? i18next.t("{{name}} is told by email", { name: reviewerName(reviewer) })
              : i18next.t("The other reviewers see that you are reviewing it")
          }
        >
          {reviewer ? i18next.t("Take over") : i18next.t("Assign to me")}
        </ReviewerButton>
      )}
      {canChange && isMine && (
        <ReviewerButton request={request} title={i18next.t("The other reviewers are told by email")}>
          {i18next.t("Release")}
        </ReviewerButton>
      )}
      <Divider />
    </>
  );
};

ReviewAssignment.propTypes = {
  request: PropTypes.object.isRequired,
  permissions: PropTypes.object.isRequired,
};
