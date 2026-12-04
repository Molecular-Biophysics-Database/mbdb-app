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

`individual_workflow` - the workflow used by MBDB (registered in `invenio.cfg` with `configure_workflows`).
All records are so-called individual records, they do not belong to a community.

Record states: `draft` -> `submitted` -> `approved` -> `published`, or `revision_requested` when declined.

| Who | Can |
|---|---|
| owner | edit the draft, submit it for review, publish it once approved, return it to draft, ask to delete a published record |
| `reviewer_<model>` | read drafts of the method, accept/decline their publish requests |
| `editor` | read all drafts and edit them |
| `administrator` | read all drafts and delete them, accept the owners' requests to delete published records (they leave a tombstone with the reason) |

Submitted and approved drafts are locked, nobody can edit them.

`extend_permissions` adds the MBDB permissions to the base policy, `IndividualWorkflowRequests` defines
which request applies in which state and the state transitions (see [requests](../requests/README.md)).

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
Not used: communities are not used by MBDB (the `community` workflow in `invenio.cfg` uses oarepo's own).

---

Last updated: 2026-12-04, Tim Kadlec
