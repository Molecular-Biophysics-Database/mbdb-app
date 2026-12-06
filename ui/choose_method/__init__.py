"""Choose method page: the start of a new deposition; and the records search of a work community's members."""

from __future__ import annotations

from oarepo_workflows.services.permissions.generators import UserWithRole
from flask import Blueprint, abort, current_app, g, render_template, request
from flask_principal import PermissionDenied
from invenio_communities.proxies import current_communities
from invenio_communities.views.decorators import pass_community
from invenio_communities.views.ui import not_found_error, record_permission_denied_error
from invenio_pidstore.errors import PIDDoesNotExistError
from invenio_rdm_records.proxies import current_rdm_records_service
from invenio_records_resources.services.errors import PermissionDeniedError
from oarepo_formats.rocrate.permissions import has_aip_access
from oarepo_rdm.resources.records.response_handlers import get_response_handlers


def choose_method():
    # a work community's "New deposition": the draft is created in it
    slug = request.args.get("community")
    community = None
    if slug:
        try:
            community = current_communities.service.read(g.identity, slug).to_dict()
        except (PIDDoesNotExistError, PermissionDeniedError):
            abort(404)
    return render_template("choose_method/choose_method.html", community=community)


def _is_member(community_id):
    """Members, and the site administrators, who manage every community without being seen in it."""
    return any(n.method == "community" and n.value == str(community_id) for n in g.identity.provides) or bool(
        set(UserWithRole("administrator").needs()) & g.identity.provides
    )


@pass_community(serialize=False)
def community_records_search(pid_value, community):
    """The members' records tab: the community's drafts and published records together, as in the
    dashboard (search_drafts, which also has the published records without a draft), serialized as
    /api/user/records (the search app's result items need the ui serialization)."""
    if not _is_member(community.id):
        raise PermissionDeniedError()
    in_community = f'parent.communities.ids:"{community.id}"'
    q = request.args.get("q")
    params = {
        "q": f"{in_community} AND ({q})" if q else in_community,
        "sort": request.args.get("sort", "newest"),
        "page": request.args.get("page", 1, type=int),
        "size": request.args.get("size", 10, type=int),
    }
    results = current_rdm_records_service.search_drafts(g.identity, params=params)
    serializer = get_response_handlers()["application/vnd.inveniordm.v1+json"].serializer
    return current_app.response_class(serializer.serialize_object_list(results.to_dict()), mimetype="application/json")


def create_blueprint(app):
    blueprint = Blueprint("choose_method", __name__, template_folder="templates/semantic-ui")
    blueprint.add_url_rule("/choose-method", view_func=choose_method)
    blueprint.add_url_rule("/communities/<pid_value>/records/search", view_func=community_records_search)
    # invenio_communities/records/index.html: the members' records tab searches there
    blueprint.add_app_template_global(_is_member, "is_community_member")
    # the record page offers the RO-Crate archive (rocrate-aip export) only to who may download it
    blueprint.add_app_template_global(lambda: has_aip_access(g.identity), "has_aip_access")
    # as the community pages: anonymous to the login, other users a 403
    blueprint.register_error_handler(PermissionDenied, record_permission_denied_error)
    blueprint.register_error_handler(PIDDoesNotExistError, not_found_error)

    return blueprint
