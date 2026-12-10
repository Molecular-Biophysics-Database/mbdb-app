import React from "react";
import { Icon, Label } from "semantic-ui-react";

// The labels and icons of common.requests' own types (registered in
// invenio.cfg), as oarepo's, which cover only oarepo's own request types.
// Without one a list shows the bare type id ("community_founding") and a "+".
export const PublishApprovedLabel = () => (
  <Label horizontal className="primary theme-secondary" size="small">
    Publish
  </Label>
);

export const PublishApprovedIcon = () => (
  <Icon name="cloud upload" className="neutral" />
);

const label = (text) => {
  const TypeLabel = () => (
    <Label horizontal className="primary theme-secondary" size="small">
      {text}
    </Label>
  );
  TypeLabel.displayName = `TypeLabel(${text})`;
  return TypeLabel;
};

const icon = (name) => {
  const TypeIcon = () => <Icon name={name} className="neutral" />;
  TypeIcon.displayName = `TypeIcon(${name})`;
  return TypeIcon;
};

// the names are the request types' (the dashboard's Type facet)
export const ReturnToDraftLabel = label("Return to draft");
export const ReturnToDraftIcon = icon("undo");
export const AddToCommunityLabel = label("Add to community");
export const AddToCommunityIcon = icon("users");
export const RemoveFromCommunityLabel = label("Remove from community");
export const RemoveFromCommunityIcon = icon("sign-out");
export const CommunityFoundingLabel = label("Community founding");
export const CommunityFoundingIcon = icon("flag outline");
export const CommunityDeletionLabel = label("Community deletion");
export const CommunityDeletionIcon = icon("trash alternate outline");
