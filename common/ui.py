from collections.abc import Mapping
from copy import deepcopy
from datetime import date
from functools import cached_property, wraps

from flask import g, redirect, render_template, request, url_for
from flask_login import current_user
from flask_security import login_required
from invenio_app_rdm.records_ui.views.records import not_found_error
from invenio_app_rdm.records_ui.views.decorators import no_cache_response
from invenio_drafts_resources.resources.records.errors import DraftNotCreatedError
from invenio_oauthclient.models import UserIdentity
from invenio_records_resources.services.errors import PermissionDeniedError
from marshmallow import ValidationError

from common.datacite import iso690_citation
from common.requests.add_to_community import user_communities
from common.workflows.community import join_community
from common.workflows.generators import reviewer_role
from oarepo_runtime import current_runtime
from oarepo_runtime.typing import record_from_result
from oarepo_ui.resources.components import UIResourceComponent
from oarepo_ui.resources.decorators import (
    pass_draft,
    pass_draft_files,
    pass_route_args,
    response_header_signposting,
    secret_link_or_login_required,
)


class DraftIncompleteComponent(UIResourceComponent):
    """Tell the record page whether a draft still fails validation, so it can say the record is incomplete."""

    def before_ui_detail(self, *, api_record, identity, render_kwargs, **kwargs):
        # in extra_context: the record page (oarepo-ui's RecordDetail.jinja) passes on only the
        # arguments it declares, so a render_kwargs key of our own never reaches the template
        extra_context = render_kwargs["extra_context"]
        extra_context["draft_incomplete"] = False
        if not render_kwargs.get("is_draft"):
            return
        try:
            self.resource.api_service.validate_draft(identity, api_record.id, ignore_field_permissions=True)
        except ValidationError:
            extra_context["draft_incomplete"] = True
        # submitting also refuses a draft with files enabled and none uploaded (oarepo-requests'
        # PublishRequestType.validate_topic), which validate_draft does not check
        files = getattr(record_from_result(api_record), "files", None)
        if files is not None and files.enabled and not files.items():
            extra_context["draft_incomplete"] = True


class IncompleteDraftPreviewMixin:
    """The page of a draft that fails validation is shown, with the notice of DraftIncompleteComponent,
    instead of oarepo-ui's 404 (invenio-app-rdm #1051: incomplete drafts could break its landing page;
    the MBDB templates handle missing values)."""

    def _validate_draft_preview(self, record):
        pass


class CitationComponent(UIResourceComponent):
    """ISO 690 citation of a published record for its page; drafts are not citable yet."""

    def before_ui_detail(self, *, api_record, render_kwargs, **kwargs):
        if not render_kwargs.get("is_draft"):
            render_kwargs["extra_context"]["citation"] = iso690_citation(api_record.to_dict())


class ReviewFormMixin:
    """The edit page shows the method's reviewer, and the owner while the draft is locked under review,
    the form in review mode, read-only, instead of oarepo-ui's redirect to the preview. Anyone else
    who may only preview the draft (e.g. an administrator) gets 403: the form went blank for them.
    Saving stays refused by the service's permissions."""

    @pass_route_args("view")
    @secret_link_or_login_required()
    @pass_draft(expand=True)
    @pass_draft_files
    @no_cache_response
    @response_header_signposting
    def deposit_edit(self, draft, draft_files=None, files_locked=True, **kwargs):
        record = record_from_result(draft)
        service = self.api_service
        if service.check_permission(g.identity, "update_draft", record=record):
            return self._edit(draft, draft_files, files_locked, **kwargs)
        if service.check_permission(g.identity, "preview", record=record) and self._reviews_in_form(record):
            return self._edit(draft, draft_files, True, review_only=True, **kwargs)
        raise PermissionDeniedError

    def _reviews_in_form(self, record):
        owner = record.parent.access.owned_by
        if owner is not None and str(owner.owner_id) == str(g.identity.id):
            return True
        role = reviewer_role(current_runtime.models[self.config.model_name])
        return any(need.method == "role" and need.value == role for need in g.identity.provides)


def current_user_person(user):
    """The signed-in user as a record's person (model type Person): the name from their profile, the ORCID iD
    from their ORCID login. None when nothing is known."""
    # shortcut: the profile has one full name, its last word is taken as the family name; a two-word family
    # name ("van Dijk") needs correcting by hand or the ORCID prefill, which has the two separately
    given, _, family = ((user.user_profile or {}).get("full_name") or "").strip().rpartition(" ")
    person = {key: value for key, value in (("given_name", given), ("family_name", family)) if value}
    orcid = UserIdentity.query.filter_by(id_user=user.id, method="orcid").first()
    if orcid is not None:
        person["identifiers"] = [f"orcid:{orcid.id}"]
    return person or None


class DepositorFormComponent(UIResourceComponent):
    """The deposit form's "Add" of the Depositor starts from the signed-in user (Depositors.jsx)."""

    def form_config(self, *, form_config, **kwargs):
        form_config["current_user_person"] = current_user_person(current_user) if current_user.is_authenticated else None


class ReviewOnlyFormComponent(UIResourceComponent):
    """Tell the form it is read-only (ReviewFormMixin): it opens in review mode with no actions.
    On a draft's page, tell whether the user reviews its method, for the "Review in form" button."""

    def before_ui_edit(self, *, form_config, api_record=None, review_only=False, **kwargs):
        form_config["review_only"] = review_only
        # the draft's open request (as the record page finds it), for the form's "View request"
        requests = ((api_record.to_dict().get("expanded") or {}).get("requests") or []) if api_record else []
        submitted = next((r for r in requests if r.get("status") == "submitted"), None)
        form_config["request_url"] = (submitted or {}).get("links", {}).get("self_html")

    def before_ui_detail(self, *, identity, render_kwargs, **kwargs):
        role = reviewer_role(current_runtime.models[self.resource.config.model_name])
        # extra_context, as DraftIncompleteComponent explains
        render_kwargs["extra_context"]["reviews_in_form"] = bool(render_kwargs.get("is_draft")) and any(
            need.method == "role" and need.value == role for need in identity.provides
        )


def _plain(value):
    """A deep copy with every mapping a dict and every sequence a list."""
    if isinstance(value, Mapping):
        return {key: _plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_plain(item) for item in value]
    return value


class PlainUiModelMixin:
    """The form gets the ui_model as plain JSON. Its relation nodes (entity, chemical_environment, …)
    are oarepo-model's lazy ReferenceUIModel mappings, which the page's tojson writes as
    "<ReferenceUIModel object …>", so the form lost their labels and help."""

    @cached_property
    def ui_model(self):
        return _plain(super().ui_model)


class TombstoneMixin:
    """The tombstone page of a deleted record as in mbdb-app-rdm-12 (common/utils/tombstone.py there).

    oarepo-ui's page has other texts and no removal date or remover.
    """

    def tombstone(self, error, *args, **kwargs):
        record = getattr(error, "record", None)
        tombstone = getattr(record, "tombstone", None)
        if tombstone is None:  # e.g. PIDDeletedError, no record
            return super().tombstone(error, *args, **kwargs)
        if not tombstone.is_visible:
            return not_found_error(error)
        # the template masks the remover and formats the date (it also serves RDM's /records/<id>)
        return render_template("invenio_app_rdm/records/tombstone.html", record={"id": record.get("id"), "tombstone": tombstone.dump(), "pids": record.get("pids") or {}}), 410


class AddToCommunityComponent(UIResourceComponent):
    """The communities offered by the "Add to a community" / "Move to another community" form
    (mbdb_requests/add_to_community.html): the author's communities on their own record, the communities
    the user leads (PI) on someone else's; never the record's own. common/requests/add_to_community.py
    checks the choice again."""

    def before_ui_detail(self, *, api_record, identity, render_kwargs, **kwargs):
        record = record_from_result(api_record)
        owner = record.parent.access.owned_by
        own = owner is not None and str(owner.owner_id) == str(identity.id)
        current = record.parent.communities.ids
        # from the database, not the identity's (cached) needs; no deleted communities
        communities = [
            {"id": str(c.id), "title": (c.json or {}).get("metadata", {}).get("title") or c.slug}
            for c in user_communities(identity.id, None if own else "owner")
            if str(c.id) not in current
        ] if identity.id is not None else []
        render_kwargs["extra_context"]["in_community"] = bool(current)
        render_kwargs["extra_context"]["add_to_communities"] = sorted(communities, key=lambda c: c["title"].lower())


def pass_requested_community(f):
    """The community of a new deposition: only the one asked for, ?community=<slug> (the community page's
    "New community deposition", ui/choose_method). oarepo's pass_draft_community also takes the only
    community of a user who is a member of one, so the header's "Start new deposition" started a community
    deposition; it starts the user's own one."""

    @wraps(f)
    def view(self, **kwargs):
        if slug := request.args.get("community"):
            from invenio_communities.proxies import current_communities

            try:
                kwargs["community"] = current_communities.service.read(g.identity, slug)
            except Exception:  # noqa: BLE001 -- as oarepo's: an unknown or forbidden community, no community
                pass
        return f(self, **kwargs)

    return view


def duplicate_metadata(metadata, today):
    """The metadata of a copy of a record (rdm-12's Duplicate): deposited today, without the DOI and the date
    the original became available, which the copy gets on its own publishing."""
    copy = deepcopy(metadata or {})
    info = copy.setdefault("general_parameters", {}).setdefault("record_information", {})
    info["deposition_date"] = today.isoformat()
    info.pop("date_available", None)
    info.pop("external_identifier", None)
    return copy


class DuplicateMixin:
    """The record page's "Duplicate": a new draft of the same method with the record's metadata (no files,
    requests or reviews), in the record's community if the user is a member of it, opened in the form."""

    @login_required
    @no_cache_response
    @pass_route_args("view")
    def deposit_duplicate(self, pid_value, **kwargs):
        if not self.has_deposit_permissions(g.identity):
            raise PermissionDeniedError
        service = self.api_service
        try:
            source = service.read_draft(g.identity, pid_value)
        except DraftNotCreatedError:  # a published record without a draft
            source = service.read(g.identity, pid_value)
        draft = service.create(g.identity, {"metadata": duplicate_metadata(source.data.get("metadata"), date.today())})
        community = record_from_result(source).parent.communities.default
        if community is not None and str(community.id) in {str(c.id) for c in user_communities(g.identity.id)}:
            join_community(service, g.identity, draft.id, str(community.id))
        return redirect(url_for(f"{self.config.blueprint_name}.deposit_edit", pid_value=draft.id))
