"""Static information pages linked from the header, footer and front page, and the form to ask for a
community (common/requests/community_founding.py)."""

from __future__ import annotations

from flask import Blueprint, redirect, render_template, request, url_for
from flask_login import current_user, login_required
from flask_wtf.csrf import CSRFError, generate_csrf, validate_csrf
from oarepo_runtime import current_runtime
from wtforms import ValidationError

from common.requests.community_founding import SLUG, CommunityFoundingRequestType, open_request, slug_taken
from common.requests.community_founding import request_community as send_request

PAGES = {
    "tutorial": "/tutorial",
    "supported_methods": "/supported-methods",
    "developers_team": "/developers-team",
    "contact": "/contact",
    "communities": "/communities-help",
}
FIELDS = CommunityFoundingRequestType.form_fields


def request_url(request_id):
    return url_for("invenio_app_rdm_requests.user_dashboard_request_view", request_pid_value=request_id)


@login_required
def request_community():
    """A user asks the administrators for a community; accepted, it is created with them as its PI."""
    existing = open_request(current_user.id)
    if existing:
        return redirect(request_url(existing["id"]))
    values = {"full_name": (current_user.user_profile or {}).get("full_name", "")}
    errors = {}
    if request.method == "POST":
        try:
            validate_csrf(request.form.get("csrf_token"))
        except (ValidationError, CSRFError):
            errors["form"] = True
        values = {field: request.form.get(field, "").strip() for field in FIELDS}
        values["community_slug"] = values["community_slug"].lower()
        errors |= {field: True for field in FIELDS if not values[field]}
        if values["community_slug"] and not SLUG.match(values["community_slug"]):
            errors["community_slug"] = "invalid"
        elif values["community_slug"] and slug_taken(values["community_slug"]):
            errors["community_slug"] = "taken"
        # picked from the ROR suggestions (pages/request_community.html), optional: a name alone becomes
        # a custom organization on accepting
        values["institution_id"] = request.form.get("institution_id", "").strip()
        if not errors:
            created = send_request(current_user, {k: v for k, v in values.items() if v})
            return redirect(request_url(created.id))
    html = render_template("pages/request_community.html", values=values, errors=errors, csrf=generate_csrf())
    return html, 400 if errors else 200


def methods():
    """The method models for the front page: code, English name (the model's description) and search page.
    Sorted by code: OAREPO_MODELS follows the extensions' start-up order, not invenio.cfg."""
    return [
        {"code": model.code.upper(), "name": model.description.strip(), "search": f"{model.ui_blueprint_name}.search"}
        for model in sorted(current_runtime.rdm_models, key=lambda model: model.code)
    ]


def create_blueprint(app):
    blueprint = Blueprint("mbdb_pages", __name__, template_folder="templates/semantic-ui")
    for name, url in PAGES.items():
        blueprint.add_url_rule(url, name, lambda name=name: render_template(f"pages/{name}.html"))
    blueprint.add_app_template_global(methods, "mbdb_methods")
    blueprint.add_url_rule("/communities-request", "request_community", request_community, methods=["GET", "POST"])
    return blueprint
