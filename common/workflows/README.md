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
roles and add people to them. `invenio rdm-records fixtures` (the last step of `services setup`) also creates
the missing roles, and their test users where `USERS_PASSWORD` is set (the test deployment)
(`roles.py`, `setup_deployment`); in local development (`FLASK_DEBUG`) the app does so on every start
(`finalize_app`).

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
prepared together by a research group. The rules come from the MBDB meeting on communities (2026-12).

Community roles (`configure_communities` in `invenio.cfg`): `owner` - the PI (principal investigator), and
`member`. Only the PI manages the members and can not make anyone else an owner (no delegation).

| Who | Can |
|---|---|
| any user | ask for a community (`/communities-request`); accepted, it is created with them as its PI |
| PI (community owner) | invite and remove members, accept membership requests, rename the community and edit its settings (incl. its review policy; the organizations are locked, administrators change them); read, edit, submit, publish and delete every draft of the community, ask to delete its published records, ask to add someone's record outside communities to the community, move a record to another community, remove a record from the community (back to its author) |
| member | see the community's members (the Members tab, read only), create drafts in the community, read and edit all its drafts; submit, publish and delete their own drafts, ask to delete their own published records and to move them to another community |
| member who left | keeps their published records (RDM's owner, "My records"), loses their drafts in the community and can not delete its records |
| `administrator` | administers every community without being its member, so other users never see them in it (site role, not a community role; does not create communities, can not ask to join): the Records tab with the drafts (`ui/choose_method`), the Members and Requests tabs, the settings, deleting (Settings, "Danger zone"), inviting, changing and removing members with any role, incl. the PI, invitations and membership requests |

- Nobody creates communities directly (`can_create` is the system's only). A user asks for one on
  `/communities-request` (`ui/pages`, the `community_founding` request,
  [requests](../requests/README.md#community_foundingpy)): the community's name and URL, who they are,
  the research group, institution and why. An administrator accepts it in their requests, which creates
  the community with the user as its PI; students do not get communities. PI is no site role, only the
  owner of a community.
- The PI invites people from the community's Members tab, they accept the invitation in their requests.
  Only users with a public profile can be found there (by name or email; Invenio has no invitations of
  people without an account), so new users' profiles are public (`ACCOUNTS_DEFAULT_USER_VISIBILITY`;
  the email stays hidden, users can hide the profile in their settings).
  People can also ask to join (`COMMUNITIES_ALLOW_MEMBERSHIP_REQUESTS`), the PI accepts. A person can be a
  member of several communities.
- Leaving: a member's rights are those of a member (`CommunityRole`), RDM's record owners are dropped from
  `can_rdm_manage` (`community_permissions`), and the owner's own rights (delete, submit, publish, ask to
  delete) need the membership too (`RecordOwnerInPrimaryRecordCommunity` in `OWNERS`).
- Deleting a community is left to administrators (the meeting advised against deleting: move the records
  first). The PI asks for it in the settings' "Danger zone" ("Request deletion", with a reason; the
  `community_deletion` request, [requests](../requests/README.md#community_deletionpy)), an administrator
  accepts it in their requests or deletes the community in its settings. A community still holding records
  or drafts is not deleted: `CommunityRecordsComponent` (`COMMUNITIES_SERVICE_COMPONENTS` in `invenio.cfg`)
  refuses it, its message is shown in the "Danger zone" or on accepting the request. The "Danger zone" is
  MBDB's (`mbdb/communities/DangerZone`): oarepo-communities hides invenio's with a UI override,
  `mbdb_danger_zone` (on `app_loaded`, before the asset build reads the overrides) replaces it; the zone
  shows the rename and delete by their permissions, and the deletion request to the PI.
- The community workflow is fixed: `CommunityWorkflowComponent` (`COMMUNITIES_SERVICE_COMPONENTS`) refuses any
  other `workflow` or `allowed_workflows` through the API. Invenio's "Submission policy" settings URL leads
  to the profile settings (`no_submission_policy_page`).
- Changing the PI: the PI can not hand the community over. The statutory representative of the institution
  asks MBDB (an electronically signed letter; or MBDB notifies the PI and changes them when there is no
  answer in time). Then an administrator, in the community's Members tab, invites the new PI with the role
  "PI (community owner)" and, once accepted, changes the previous PI to "Member"; or at once with
  `./run.sh invenio shell scripts/change_pi.py <community slug> <new PI email>` (no invitation). Invenio keeps a community with an owner always.
- The PI's institution: the community's organizations (invenio's `metadata.organizations`), items of the
  affiliations vocabulary. The settings field searches ROR and MBDB's organizations (`/api/ror/affiliations`,
  override `mbdb/communities/MetadataOrganizations`); `CommunityOrganizationsComponent` (first of
  `COMMUNITIES_SERVICE_COMPONENTS`) creates a picked ROR organization in the vocabulary and turns a typed
  name into a custom item (`common.vocabularies.organization_reference`). The founding request's institution
  becomes the first organization. The organizations are locked: only administrators change them
  (`can_update_organizations`); the field is disabled for the PI and the component keeps the stored ones on
  the PI's update. The former custom field `institution`: moved once by
  `scripts/institution_to_organizations.py`.
- Review policy: the PI chooses in the settings ("Review policy", community custom field `pi_review`; search
  mapping `invenio communities custom-fields init -f pi_review`; the widget `mbdb/communities/ReviewPolicy`, two
  explained radio options, through `OAREPO_UI_OVERRIDES` by the field's `props.id`) whether the members' drafts go to the PI
  first. Then a member's publish request goes to the PI (`REVIEW_RECIPIENTS`, `IfPIReview`); the PI's
  Accept does not approve it but forwards it to the method reviewers (`common/requests/review.py`,
  `forward_to_reviewers`: receiver changed, reviewers preselected, a comment by the PI, who thus gets the
  reviewers' comments too), the draft stays locked; the PI's Decline returns it to the member as the
  reviewers' would. The PI's own drafts, and all drafts without the policy, go to the reviewers directly.
  Comments on a request email its creator, its receiver (the reviewers' role, or the PI) and whoever
  commented; not the other members.
- The settings' "Workflows" section is MBDB's (`COMMUNITIES_CUSTOM_FIELDS_UI` in `invenio.cfg`; the same
  section name keeps oarepo-communities' workflow dropdowns out): `mbdb/communities/WorkflowInfo` only
  explains the community workflow, a PI can not switch a community to another workflow ("individual" would cut
  the members off its drafts). Invenio's "Submission policy" settings page (curators, direct publishing) is
  left out of the menu (`templates/semantic-ui/invenio_communities/details/settings/base.html`).
- Not done (from the meeting): restricted records (none planned), the PI's secret links to let a former
  member finish a draft (RDM's sharing does it), the email change in Perun.
- A deposition is started from the community page: "New community deposition" leads to the choice of the method
  (`/choose-method?community=<slug>`, it names the community) and the form of the method
  (`/<method>/new?community=<slug>`). The form shows the community next to the submit button, the
  dashboard's record cards have a "Community" row.
  Only that button starts a community deposition: the header's "Start new deposition" is the user's own,
  also of a member of one community (`common.ui.pass_requested_community` in each method's `deposit_create`,
  in place of oarepo's `pass_draft_community`, which takes the only community of such a user).
- The community's "Records" tab shows its members the drafts and the published records together, as the
  dashboard (others see the published records only): `templates/semantic-ui/invenio_communities/records/index.html`
  points its search app to `/communities/<slug>/records/search` (`ui/choose_method`), which searches the
  member's drafts of the community (`search_drafts`, also the published records without a draft) and
  serializes them as `/api/user/records`.
- A record made outside a community joins one with the `add_to_community` request
  ([requests](../requests/README.md#add_to_communitypy)): its author asks and the community's PI accepts,
  or a PI asks and the author accepts (`IndividualWorkflowRequests`). The author has to be a member of the
  community. In the community workflow the same request moves the record to another community (the author
  or the PI asks, the target's PI accepts), and `remove_from_community` gives it back to its author (the PI,
  at once; `leave_community`). The forms are on the record page
  (`templates/semantic-ui/mbdb_requests/add_to_community.html`, the choices from
  `common.ui.AddToCommunityComponent`, never the record's own community). While the request is open its
  receiver reads the draft (`OpenRequestReceiver` in `can_rdm_preview`), the request page shows it.
- The Records tab's draft cards have an "Edit" button (`ui/components/semantic-ui/js/mbdb/search/ResultsListItem.jsx`) while the
  draft is not under review and the member may edit it (its `edit_html` link).
- Users whose profile is hidden (made before `ACCOUNTS_DEFAULT_USER_VISIBILITY = "public"`) see a notice on
  `/communities` that PIs can not find them to invite them.
- The community permission policy is `MbdbCommunitiesPermissionPolicy` in `community_policy.py`, set in
  `invenio.cfg`; `tests/test_communities.py` checks it (no services needed).
- A user's membership is public from the start (`public_membership` in `community.py`; Invenio hides it):
  added, invited, asking to join, or the PI of a new community. Everyone, the PI too, hides or shows their
  own in the Members tab (`can_members_update` adds Invenio's `CommunitySelfMember`, which oarepo's policy
  leaves out); the PI can hide a member, only the member makes themselves public again.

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
overridden in `templates/semantic-ui/invenio_communities/details/header.html` (see [templates](../../templates/README.md)) ("New community deposition" instead of RDM's
"New upload", whose form is not MBDB's).

## generators.py

The custom (permission) generators: `DynamicReviewer` (the reviewers of the record's method, i.e. the role
`reviewer_<model code>`; in rdm-12 it was taken from `metadata.resource_type`), `IfHasReviewerRole` and
`AnyCommunityOwner` (the PI of any community, who may ask that a record outside communities joins theirs;
in a request it takes the logged-in user's own owner needs, invenio does not pass the checked identity to
generators, elsewhere one need per community) and `OpenRequestReceiver` (the receiver of an open request
of the given types on the record, e.g. the PI asked to add an author's draft to their community).

## policy.py

`RDMWorkflowPermissionPolicy` - the permission policy of the global record service (`/api/records`,
`/api/user/records`, search across all models), so that each record's workflow decides who reads it, as in
the per-model services.

## roles.py

Creation of the roles and the test users (`mbdb_<name>@email.cz`), their REST tokens in local development
(`~/Desktop/mbdb_localdev_tokens.txt`) and the administration pages of the test administrators. Used by
`scripts/setup_roles.py`, `setup_deployment` (the `oarepo.fixtures` entry point `test_data` of
`common/app_data.py`: the roles, and the test users where `USERS_PASSWORD` is set) and `finalize_app`
(only with `FLASK_DEBUG`, on every app start once the search indices exist: the roles and the test users
with the password of `mbdb_user@email.cz`). Not on app start elsewhere: `./run.sh install` starts the app
in build containers without database or search.

## default.py

oarepo's default community workflow permissions and requests, from the repository template.
Not used: the `community` workflow is `community.py`.

---

Last updated: 2026-12-18, Tim Kadlec
