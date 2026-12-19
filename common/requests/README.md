# requests

Custom MBDB requests. MBDB publishes in two steps: a reviewer accepts the draft, then its owner
publishes it.

## Registering requests

The request types and their notification builders are listed in [`__init__.py`](__init__.py)
(`REQUEST_TYPES`, `NOTIFICATION_BUILDERS`) and registered in [invenio.cfg](../../invenio.cfg)
(`REQUESTS_REGISTERED_TYPES`, `NOTIFICATIONS_BUILDERS`). They are registered before the entry points,
so they replace oarepo's types with the same id.

(In rdm-12 they were registered in `pyproject.toml` under `[project.entry-points."invenio_requests.types"]`.)

Which request applies to a record in which state, who can create it and who receives it is set in the
workflow, see [workflows](../workflows/README.md).

## Request implementations

### review.py

oarepo's publish requests (`publish_draft`, `publish_new_version`, `publish_changed_metadata`), except that
accepting does **not** publish the draft: the record goes to the `approved` state. They keep oarepo's type
ids, because the deposit form's submit button knows only those. Includes the notifications sent to the
reviewers and the owner on submit, accept and decline.

### review_assignment.py

A method reviewer assigns a review request to themselves ("Assign to me" on the request page,
`ui/.../mbdb/requests/ReviewAssignment.jsx`), so the other reviewers know someone is working on it. They can
"Release" it (out of time, need help) or another reviewer can "Take over" it. This is only for information:
any reviewer can still accept or decline. The assignee is the request's `reviewers` field of invenio-requests
(`REQUESTS_REVIEWERS_ENABLED`, at most one user), which logs each change in the request's timeline; the
dashboard's request list shows the assignee beside the method pill, or "Assign to me" while nobody reviews it;
the list has no Accept and Decline for review requests, the reviewer opens the request to review the draft. Upstream's own reviewers panel, which adds
any user, is hidden. `ReviewAssignmentComponent` (in `REQUESTS_SERVICE_COMPONENTS`, invenio.cfg) emails the
other method reviewers on release (`mbdb-review-request-event.release`) and the previous reviewer on take-over
(`mbdb-review-request-event.take-over`). Assigning sends no email; the submit email asks the reviewers to
assign themselves. The workflow lets the method reviewers create the change's timeline event
(`reviewers_updated`, `publish_request` in `common/workflows/individual.py`); without it the change is refused.

### publish_approved.py

`publish_approved_draft` - the owner publishes an approved draft. It is accepted right away
(`AutoApprove`), without a notification. A draft in a work community becomes a record of the community
(`include_in_community`, see [workflows](../workflows/README.md#communitypy)).

### return_to_draft.py

`return_approved_draft` - the owner returns an approved draft to the `draft` state to edit it
(it has to be reviewed again). Accepted right away.

### delete_published_record.py

The owner asks to delete a published record, an administrator accepts it. Accepting leaves a tombstone
with the reason.

### add_to_community.py

`add_to_community` - a record made outside a community (a draft or a published record) joins one: its
author asks and the community's PI accepts, or a PI asks and the author accepts (recipients in
`common/workflows/individual.py`). The payload is the community (`{"community": <id>}`); the author has
to be a member of it, a PI may ask only for their own community (only published communities, the
user's active memberships). Accepting an unpublished draft makes it join as a draft made in the community
(`join_community`: its never submitted community-submission, which RDM's deposit form needs to show the
community - without it the form does not render); a published record gets the community as its primary
one and the community workflow. Based on oarepo-communities'
`secondary_community_submission`; its form is MBDB's (`templates/semantic-ui/mbdb_requests/add_to_community.html`).

The same request moves a record that is in a community to another one: its author (while a member) or the
PI asks, the PI of the target community accepts (`CommunityWorkflowRequests`); accepting replaces the
community (`join_community` for an unpublished draft, oarepo's `change_primary_community` otherwise).

Submitting sets the request title to the record and the target community, and emails who accepts
(`add-to-community-request-event.submit`); accepting and declining email who asked (`.accept`, `.decline`;
templates in `templates/semantic-ui/invenio_notifications/email/`, the layout of `_community_founding.jinja`).

`remove_from_community` - the PI gives a record (a draft or published record) back to its author: it
leaves the community and returns to the individual workflow (`leave_community`: for an unpublished draft
also deletes its community-submission). Auto-approved; listed in the individual workflow with no requesters,
as its accept ends there. Submitting sets the request title to the record and the community it leaves.

### community_deletion.py

`community_deletion` - the PI asks the administrators to delete their community, from the settings'
"Danger zone" (`mbdb/communities/DangerZone`, which posts the reason to
`/api/mbdb/communities/<id>/deletion-request`, an `invenio_base.api_blueprints` entry point: only the PI,
one open request per community; GET returns the open one). Its topic is the community, its receiver the
`administrator` role; accepting deletes the community, refused while it holds records or drafts or has open
invitations or membership requests. Its page:
`templates/semantic-ui/invenio_requests/community_deletion/user_dashboard.html`; emails
`community-deletion-request-event.*.jinja`.

### community_founding.py

`community_founding` - a user asks for a community, from the "Request a community" page
(`/communities-request`, `ui/pages`; the communities page has it instead of "New community"): the
community's name and URL (slug, checked to be free), the user's name, research group, institution and
reason. The institution is picked from ROR and MBDB's organizations (`/api/ror/affiliations`, as the deposit
form's affiliations; `js/mbdb/request-community`): its name and, when picked, its id (`institution_id`).
The request goes to the role `administrator` (in their dashboard's "My requests"). Accepting creates the
community (by the system, with the institution as its organization; the slug gets
-2, -3, ... if it was taken meanwhile) with the user as its PI (owner), and stores its slug in the payload
(`community`). Nobody creates communities otherwise. Emails: to the administrators on submit, to the user
on accept (with the link to the community) and decline (`community-founding-request-event.*.jinja`). Its
topic is the user who asks: oarepo-requests expects every request to have one. Its page:
`templates/semantic-ui/invenio_requests/community_founding/index.html`. A user has one open request at a
time (the page redirects to it).

### Helpers

- `titles.py` - the request title: method, record title and pid, e.g. `MST: My record (abcde-12345)`.
- `waiting.py` - number of open requests waiting for the user to decide: sent to them, to their role
  (reviewers, administrators) or to their community role (the PI), by the request's receiver grants; not
  their own. The red count on the account button and the dashboard's "My requests" tab, where
  oarepo-communities lists them (the "Requests waiting for you" link).
- `my_requests.py` - the dashboard's "Shared with me" tab also lists requests sent to the user's roles,
  e.g. `reviewer_bli`.
- `facets.py` - request type facet of the dashboard, labelled by name, not by id.
- `draft_requests.py` - `DraftRequestsComponent` (in each model's `record_service_components`): deleting a
  draft that was never published deletes its requests (any status, with their comments), e.g. an open
  `add_to_community`. Nothing in RDM or oarepo does it, so they stayed in the request lists with a
  "Page not found" detail. RDM's own community-submission is left to RDM's `ReviewComponent`.

---

Last updated: 2026-12-19, Tim Kadlec
