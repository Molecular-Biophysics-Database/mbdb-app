import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Button, Form, Grid, Header, Icon, Message, Modal, Segment } from "semantic-ui-react";
import { http } from "react-invenio-forms";
import { i18next } from "@translations/invenio_communities/i18next";
import { CommunityApi } from "@js/invenio_communities/api";
import { RenameCommunitySlugButton } from "@js/invenio_communities/settings/profile/RenameCommunitySlugButton";
import { DeleteCommunityModal } from "@js/invenio_communities/settings/profile/DeleteCommunityModal";

// The community settings' "Danger zone" (OAREPO_UI_OVERRIDES, set in common/workflows/community.py):
// invenio's rename and delete (administrators delete), and for the PI the request to delete the community,
// which the administrators accept (common/requests/community_deletion.py).

const RequestDeletion = ({ url, onSent }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const response = await http.post(url, { reason });
      onSent(response.data.request);
      setOpen(false);
    } catch (e) {
      if (e.response?.status === 409) {
        onSent(e.response.data.request);
        setOpen(false);
      } else {
        setError(e.response?.data?.message ?? i18next.t("The request could not be sent."));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      size="small"
      trigger={
        <Button negative fluid icon labelPosition="left" type="button">
          <Icon name="trash" />
          {i18next.t("Request deletion")}
        </Button>
      }
    >
      <Modal.Header>{i18next.t("Request deletion of the community")}</Modal.Header>
      <Modal.Content>
        <p>
          {i18next.t(
            "The MBDB administrators decide on the request. A community is deleted only once it holds no records or drafts: move them to another community or give them back to their authors first."
          )}
        </p>
        <Form>
          <Form.TextArea
            id="deletion-reason"
            label={i18next.t("Why should the community be deleted?")}
            value={reason}
            onChange={(e, { value }) => setReason(value)}
            rows={4}
            required
          />
        </Form>
        {error && <Message negative content={error} />}
      </Modal.Content>
      <Modal.Actions>
        <Button type="button" onClick={() => setOpen(false)}>
          {i18next.t("Cancel")}
        </Button>
        <Button
          negative
          type="button"
          loading={sending}
          disabled={sending || !reason.trim()}
          onClick={send}
        >
          {i18next.t("Send the request")}
        </Button>
      </Modal.Actions>
    </Modal>
  );
};

RequestDeletion.propTypes = {
  url: PropTypes.string.isRequired,
  onSent: PropTypes.func.isRequired,
};

const settingsPermissions = () => {
  const data = document.getElementById("app")?.dataset?.permissions;
  return data ? JSON.parse(data) : {};
};

export const DangerZone = ({ community }) => {
  const permissions = settingsPermissions();
  const url = `/api/mbdb/communities/${community.id}/deletion-request`;
  // undefined: not the PI (the endpoint refuses); null: no open request; a link: the open request
  const [deletionRequest, setDeletionRequest] = useState(undefined);
  const [error, setError] = useState(null);

  useEffect(() => {
    http
      .get(url)
      .then((response) => setDeletionRequest(response.data.request))
      .catch(() => setDeletionRequest(undefined));
  }, [url]);

  const isPI = deletionRequest !== undefined;
  if (!permissions.can_rename && !permissions.can_delete && !isPI) {
    return null;
  }
  const row = (title, text, action) => (
    <>
      <Grid.Column mobile={16} tablet={10} computer={12}>
        <Header as="h3" size="small">
          {title}
        </Header>
        <p>{text}</p>
      </Grid.Column>
      <Grid.Column mobile={16} tablet={6} computer={4} floated="right">
        {action}
      </Grid.Column>
    </>
  );

  return (
    <Grid.Row className="danger-zone">
      <Grid.Column as="section" width={16}>
        <Segment className="negative rel-mt-2">
          <Header as="h2" className="negative">
            {i18next.t("Danger zone")}
          </Header>
          {error && <Message negative content={error} />}
          <Grid>
            {permissions.can_rename &&
              row(
                i18next.t("Change identifier"),
                i18next.t(
                  "Changing your community's unique identifier can have unintended side effects."
                ),
                <RenameCommunitySlugButton
                  community={community}
                  onError={(e) => setError(e?.message ?? String(e))}
                />
              )}
            {permissions.can_delete &&
              row(
                i18next.t("Delete community"),
                i18next.t("Once deleted, it will be gone forever. Please be certain."),
                <DeleteCommunityModal
                  community={community}
                  label={i18next.t("Delete community")}
                  redirectURL="/communities"
                  onDelete={async () => {
                    await new CommunityApi().delete(community.id);
                  }}
                />
              )}
            {isPI &&
              !permissions.can_delete &&
              row(
                i18next.t("Delete community"),
                deletionRequest
                  ? i18next.t(
                      "You asked the MBDB administrators to delete the community; they decide on the request."
                    )
                  : i18next.t(
                      "Only the MBDB administrators delete communities: ask them. Move the community's records to another community or give them back to their authors first."
                    ),
                deletionRequest ? (
                  <Button as="a" href={deletionRequest} fluid icon labelPosition="left">
                    <Icon name="eye" />
                    {i18next.t("View the request")}
                  </Button>
                ) : (
                  <RequestDeletion url={url} onSent={setDeletionRequest} />
                )
              )}
          </Grid>
        </Segment>
      </Grid.Column>
    </Grid.Row>
  );
};

DangerZone.propTypes = {
  community: PropTypes.object.isRequired,
};

export default DangerZone;
