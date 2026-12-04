"""Static information pages linked from the header, footer and front page."""

from __future__ import annotations

from flask import Blueprint, render_template

PAGES = {
    "tutorial": "/tutorial",
    "supported_methods": "/supported-methods",
    "developers_team": "/developers-team",
    "contact": "/contact",
}


def create_blueprint(app):
    blueprint = Blueprint("mbdb_pages", __name__, template_folder="templates/semantic-ui")
    for name, url in PAGES.items():
        blueprint.add_url_rule(url, name, lambda name=name: render_template(f"pages/{name}.html"))
    return blueprint
