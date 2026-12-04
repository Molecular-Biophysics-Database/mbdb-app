# workflows

## Creating roles

Roles and local test users are created by [scripts/setup_roles.py](../../scripts/setup_roles.py)
(safe to run repeatedly):

```bash
./run.sh invenio shell scripts/setup_roles.py              # production: roles only
./run.sh invenio shell scripts/setup_roles.py test-users   # dev/stage: also a test user for each role
```

People are added to a role by

```bash
./run.sh invenio roles add <user-email-address> <role>
```

The following roles are used:

- `reviewer_<model>` - one per method (`reviewer_mst`, `reviewer_bli`, `reviewer_mp`); created from the
  registered models, so a new model gets its reviewer role automatically
- `editor`
- `administrator`

What the roles may do is defined completely by the workflow below; the commands above only create the
roles and add people to them. In local development (`FLASK_DEBUG`) the app also creates missing reviewer
roles and their test users on start (`roles.py`, `finalize_app`).

## individual.py

`individual_workflow` - the workflow of records outside a community (registered in `invenio.cfg` with
`configure_workflows`, together with the community workflow below).

Record states: `draft` -> `submitted` -> `approved` -> `published`, or `revision_requested` when declined.

| Who | Can |
|---|---|
| owner | edit the draft, submit it for review, publish it once approved, return it to draft, ask to delete a published record |
| `reviewer_<model>` | read drafts of the method, accept/decline their publish requests |
| `editor` | read all drafts and edit them |
| `administrator` | read all drafts and delete them, accept the owners' requests to delete published records (they leave a tombstone with the reason) |

Submitted and approved drafts are locked, nobody can edit them.

`extend_permissions` adds the MBDB permissions to the base policy, `workflow_requests(owners)` defines
which request applies in which state and the state transitions (see [requests](../requests/README.md));
`owners` are who submit, publish and ask to delete the record (`IndividualWorkflowRequests`: the record owner).

## community.py

`community_workflow` (code `community`, the default of every community) - work communities: depositions
prepared together.

- Any logged-in user creates a community (`MbdbCommunitiesPermissionPolicy` in `invenio.cfg`; oarepo allows
  only administrators) and becomes its owner. The owner (and curators) invite people from the community's
  Members tab; they accept the invitation in their requests.
- The owner renames or deletes the community in its Settings, "Danger zone" (Invenio refuses to delete it
  while it has open requests, e.g. invitations). oarepo-communities hides that zone with a UI override;
  `allow_deleting_communities` (on `app_loaded`) removes the override, so the asset build does not
  generate it (`assets/js/_overrides/invenio_communities.communities_settings.js` - a file generated before
  has to be deleted, `webpack create` does not remove it).
- A deposition is started from the community page: "New deposition" leads to the choice of the method
  (`/choose-method?community=<slug>`, it names the community) and the form of the method
  (`/<method>/new?community=<slug>`). The form shows the community next to the submit button, the
  dashboard's record cards have a "Community" row.
- The community's "Records" tab shows its members the drafts and the published records together, as the
  dashboard (others see the published records only): `templates/semantic-ui/invenio_communities/records/index.html`
  points its search app to `/communities/<slug>/records/search` (`ui/choose_method`), which searches the
  member's drafts of the community (`search_drafts`, also the published records without a draft) and
  serializes them as `/api/user/records`.

How the draft belongs to the community: `join_community` (called by each method's `deposit_create`) puts
the community in the draft's `parent.communities`, by which the community roles find it (e.g. in the
members' dashboards), and creates RDM's community-submission request for the draft, which sets the
community workflow (the deposit form also creates it when the community is selected). The request is never
submitted: `CommunityDraftComponent` (in each model's `record_service_components`) refuses it, as its
acceptance by the community would publish the draft without the method review. RDM does not publish a draft
with a review, so when the approved draft is published, `include_in_community` (from
`publish_approved_draft`) deletes the request; the record stays in the community.

The deposit form uses MBDB's copy of oarepo_ui's `PublishButton`
(`ui/components/.../mbdb/forms/building-blocks/PublishButton`): oarepo's sends a new draft in a community to
the community-submission, MBDB's to the publish request as for any draft. The community page's header is
overridden in `templates/semantic-ui/invenio_communities/details/header.html` (see [templates](../../templates/README.md)) ("New deposition" instead of RDM's
"New upload", whose form is not MBDB's).

## generators.py

The custom (permission) generators: `DynamicReviewer` (the reviewers of the record's method, i.e. the role
`reviewer_<model code>`; in rdm-12 it was taken from `metadata.resource_type`) and `IfHasReviewerRole`.

## policy.py

`RDMWorkflowPermissionPolicy` - the permission policy of the global record service (`/api/records`,
`/api/user/records`, search across all models), so that each record's workflow decides who reads it, as in
the per-model services.

## roles.py

Creation of the roles and the local test users (`mbdb_<name>@email.cz`) and their REST tokens
(`~/Desktop/mbdb_localdev_tokens.txt`). Used by `scripts/setup_roles.py` and `finalize_app`.

## default.py

oarepo's default community workflow permissions and requests, from the repository template.
Not used: the `community` workflow is `community.py`.

---

Last updated: 2026-12-04, Tim Kadlec
