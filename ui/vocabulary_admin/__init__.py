"""Open a vocabulary from the administration's Vocabulary Types list."""

from __future__ import annotations

from flask import Blueprint, redirect, url_for


def vocabulary_type(type: str):  # noqa: A002 -- the rule's name, as in oarepo_vocabularies_ui
    return redirect(url_for("oarepo_vocabularies_ui.search", type=type))


def create_blueprint(app):
    # invenio-vocabularies registers only the list view, but its rows link to
    # /administration/vocabulary-types/<type>: send them to the vocabulary's page.
    blueprint = Blueprint("vocabulary_admin", __name__)
    blueprint.add_url_rule("/administration/vocabulary-types/<type>", view_func=vocabulary_type)
    return blueprint
