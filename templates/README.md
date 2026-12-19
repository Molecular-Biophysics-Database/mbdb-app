# Templates

This folder holds custom Jinja2 templates for overriding the default InvenioRDM UI.  
See the official docs: [Customize templates](https://inveniordm.docs.cern.ch/operate/customize/look-and-feel/templates/).

## File overview

- **css.html**  
  Injects custom CSS styles into the rendered pages.  
  Use this file to load additional stylesheets or apply project-specific styling overrides.

- **footer.html**  
  Defines the footer section of the site.  
  Customize it to add branding, links, or other project-specific information at the bottom of every page.

- **header_frontpage.html**  
  Specialized header used on the repository’s front page (landing page).  
  Typically contains a simplified or more visual header layout compared to the standard header.

- **header.html**  
  Defines the main site header used across most repository pages.  
  Modify this to customize the navigation bar, branding, or global links.
  On mobile and tablet the links and account menus open in a side panel from a burger button (toggled in
  `ui/components/semantic-ui/js/custom-components.js`, styled in `assets/less/site/globals/site.overrides`).

- **javascript.html**  
  Injects custom JavaScript into the rendered pages.  
  Use this file for additional scripts, analytics, or behavior overrides. It also holds the signed-in user's
  id (`#mbdb-current-user`), for the review assignment buttons (`mbdb/requests/ReviewAssignment.jsx`).

- **page.html**  
  Base layout for rendering pages.  
  Other templates extend this file to ensure consistent structure across the site.

- **semantic-ui/invenio_communities/frontpage.html**  
  The communities page (`/communities`) in the style of the choose method page (styles `.mbdb-communities*`
  in `assets/less/site/globals/site.overrides`). "New community" is shown to PIs (who may create communities,
  `permissions.can_create`) and to anonymous users, who go through the login; the other users get "Request a
  community" (`/communities-request`, `ui/pages`), which asks the administrators for one.

- **semantic-ui/invenio_communities/details/about/index.html**  
  The community's About page without the custom-field sections ("Review policy", "Workflows"):
  they are members' settings, explained in the settings only. Every community uses the same workflow.
- **semantic-ui/invenio_communities/details/settings/base.html**  
  The community settings menu without "Submission policy": Invenio's review and submission policies
  (curators, managers, publishing without review) do not apply in MBDB. The PI's review policy is in
  Profile, "Review policy" (see [workflows](../common/workflows/README.md#communitypy)).
- **semantic-ui/invenio_communities/details/header.html**, **oarepo/invenio_communities/details/header.html**  
  The community page header: "New community deposition" leads to the choice of the method with the community
  (instead of RDM's "New upload"); the PI's institution is shown as RDM's organizations list (the
  community's organizations, ROR / affiliations vocabulary items).
  See [workflows](../common/workflows/README.md#communitypy).
  `semantic-ui/...` is a full copy of invenio-communities' header (keep in sync when upgrading): an override
  under `oarepo/` alone is not used locally, `./run.sh` (oarepo-cli) sets `INVENIO_APP_THEME=["semantic-ui"]`
  instead of invenio.cfg's `["mbdb-app", "oarepo", "semantic-ui"]`. With the latter, `oarepo/...` (it only
  extends the copy) wins over oarepo-communities' own override.

- **semantic-ui/invenio_communities/records/index.html**  
  A copy of invenio-app-rdm's community records tab (keep in sync when upgrading): the members see the
  community's drafts too. See [workflows](../common/workflows/README.md#communitypy).

- **semantic-ui/invenio_requests/community_founding/index.html**  
  The page of a request for a community (its name and URL, who asks, research group, institution, why),
  where the administrators accept or decline it; once accepted, it links to the created community. See
  [requests](../common/requests/README.md#community_foundingpy). Its emails:
  `invenio_notifications/email/community-founding-request-event.*.jinja` (common part `_community_founding.jinja`).

- **semantic-ui/invenio_requests/<type>/index.html** (publish_*, delete_published_record, add_to_community,
  remove_from_community, return_approved_draft)  
  The page of a request on a record, `/me/requests/<id>`: `review_base.html` with the type's name as heading.
  invenio-app-rdm renders `invenio_requests/<type>/index.html`, so every record request type needs one.
  On an accepted publish request whose draft is not yet published (state `approved`), its creator sees
  "Your publish request has been accepted" with a link to the draft's preview (`/<method>/<id>?preview=1`),
  where they publish it.

- **semantic-ui/mbdb_record_detail/**  
  The record page of every method, written once: `page.html` (the frame; each method's
  `<method>/record_detail.html` only extends it, oarepo-ui looks for that path), `main.html` (header, notices,
  record information, the simplified and detailed views, files), `files.html` (each file titled by its context, with
  all its other metadata and a download button) and `publish_approved.html`.
  A method has only its own `<method>/record_detail/measurements.html` (simplified view) and `detailed.html`,
  included by `model_name`.

- **semantic-ui/mbdb_requests/add_to_community.html**  
  The "Add to a community" form of the record page (included by `mbdb_record_detail/main.html`
  before `mbdb_record_detail/publish_approved.html`, whose script sends it). See
  [requests](../common/requests/README.md#add_to_communitypy).

- **oarepo/invenio_app_rdm/users/header.html**  
  The dashboard header: "New deposition" and "Records" instead of "New upload" and "Uploads".

- **semantic-ui/invenio_notifications/email/**  
  The emails in MBDB's style (`_layout.jinja`: the body, the navy button and the MBDB signature). Besides
  the request emails, `community-invitation.*.jinja` (invitation, accept, decline, cancel, expire; their
  common part in `_community_invitation.jinja`) replace invenio-communities' unstyled ones. Notification
  templates are not autoescaped: escape user text (`| e`). `mbdb-review-request-event.release` and
  `.take-over` are sent when a reviewer releases or takes over a review request
  (see [requests](../common/requests/README.md#review_assignmentpy)).

- **semantic-ui/oarepo_vocabularies_ui/VocabularyExtraInfo/**  
  Extra rows of a vocabulary item's detail page (`/vocabularies/<type>/<id>`), one file per type, picked by
  oarepo-vocabularies' `VocabulariesMain.jinja` (the `001-` prefix gives them priority). `001-chemicals.jinja`
  shows a chemical's identifiers (`custom_fields.additional_identifiers`), the CID linked to PubChem; its formula
  and molecular weight show in the page's "Chemical information" section (`VOCABULARIES_CF_UI`).
  `001-awards.jinja` is a temporary fix of oarepo's awards rows.

- **semantic-ui/001-ICustomFields.jinja**  
  oarepo_ui's custom fields section (the vocabulary detail page's `VOCABULARIES_CF_UI` sections) with dotted field
  names, e.g. `molecular_weight.value`: oarepo's looks the whole name up and shows "Not set". Keep in sync with
  oarepo_ui on upgrades.

## Notes

- All templates are written in Jinja2 (with optional use of JinjaX), following the Invenio theming system.  
- To apply changes, restart the development server or re-build assets if necessary.  
- Keep customizations minimal and well-documented to simplify future upgrades of Invenio repository.

---

Last updated: 2026-12-19, Tim Kadlec
