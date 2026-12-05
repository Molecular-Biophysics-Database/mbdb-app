import React from "react";
import { List, Message } from "semantic-ui-react";
import { i18next } from "@translations/invenio_communities/i18next";

// The community settings' "Workflows" section: in place of oarepo-communities' workflow dropdowns
// (invenio.cfg, COMMUNITIES_CUSTOM_FIELDS_UI). Every community uses the "Work community" workflow
// (common/workflows/community.py); choosing another would cut the members off their drafts, so it is
// only explained here and the stored value is left as it is.
export const WorkflowInfo = () => (
  <Message info className="mbdb-workflow-info">
    <Message.Header>{i18next.t("Work community")}</Message.Header>
    <p>{i18next.t("Records of the community follow this workflow:")}</p>
    <List bulleted>
      <List.Item>
        {i18next.t(
          "Members create drafts in the community and every member can read and edit all of its drafts."
        )}
      </List.Item>
      <List.Item>
        {i18next.t(
          "A draft's author or the PI submits it for review; it goes to the reviewers of its method, or to the PI first when the review policy above says so."
        )}
      </List.Item>
      <List.Item>
        {i18next.t(
          "While under review and once approved, the draft is locked. The author or the PI publishes the approved draft; a declined one returns to the author for changes."
        )}
      </List.Item>
      <List.Item>
        {i18next.t(
          "The author or the PI can delete drafts, ask an administrator to delete a published record and ask to move a record to another community, whose PI accepts. The PI can also give a record back to its author."
        )}
      </List.Item>
      <List.Item>
        {i18next.t(
          "A member who leaves keeps their published records, but loses their drafts in the community."
        )}
      </List.Item>
    </List>
  </Message>
);

export default WorkflowInfo;
