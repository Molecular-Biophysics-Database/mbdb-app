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

### Helpers

- `titles.py` - the request title: method, record title and pid, e.g. `MST: My record (abcde-12345)`.
- `waiting.py` - number of review requests waiting for the user's roles (badge in the header).
- `my_requests.py` - the dashboard's "Shared with me" tab also lists requests sent to the user's roles,
  e.g. `reviewer_bli`.
- `facets.py` - request type facet of the dashboard, labelled by name, not by id.

---

Last updated: 2026-12-04, Tim Kadlec
