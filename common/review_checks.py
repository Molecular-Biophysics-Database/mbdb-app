"""Reviewer checks of a draft: the rule-based (and, if enabled, LLM) checks of mbdb_review_checks
(fork of the MBDB Review Tool diploma thesis, https://github.com/timkadlec/krejcidiplomka, branch rdm-14).

The read-only review form (ReviewFormMixin) gets the URL and the check groups in its config
(ReviewOnlyFormComponent) and, on the reviewer's request, asks for every group at once, one request each
(?check=<group>), and lists the issues as each group finishes: the LLM checks take minutes, the rules
not even a second. Anyone who can read the draft may run them: the issues
only restate the draft's own data.

MBDB_REVIEW_CHECKS_AI (default False) adds the LLM checks; they send the draft's metadata to the
e-INFRA CZ Chat AI service, need E_INFRA_API_TOKEN in the environment and take up to minutes.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Any

from flask import Blueprint, current_app, g, jsonify, request
from invenio_pidstore.errors import PIDDoesNotExistError
from invenio_records_resources.services.errors import PermissionDeniedError
from mbdb_review_checks import RULE_CHECKS, run_checks
from oarepo_runtime import current_runtime

if TYPE_CHECKING:
    from flask import Flask

# the groups the form runs separately (?check=), in this order: every rule check at once, then each LLM check
RULE_GROUP = "rules"
GROUP_LABELS = {
    RULE_GROUP: "Rule checks",
    "text": "Spelling and wording (AI)",
    "numeric": "Numeric values (AI)",
    "measurement_name": "Measurement names (AI)",
    "semantic_coherence": "Coherence (AI)",
    "chem_env_name": "Chemical environment names (AI)",
}


def ai_enabled() -> bool:
    return bool(current_app.config.get("MBDB_REVIEW_CHECKS_AI", False))


def check_groups() -> list[dict[str, str]]:
    """The groups the form runs: the rules, and the LLM checks if enabled."""
    ids = list(GROUP_LABELS) if ai_enabled() else [RULE_GROUP]
    return [{"id": group, "label": GROUP_LABELS[group]} for group in ids]


# path parts that every issue shares and that tell the reviewer nothing
UNLABELLED = {"metadata", "general_parameters", "method_specific_parameters"}


def location(metadata_record: dict[str, Any], path: str) -> str:
    """'metadata.general_parameters.entities_of_interest[1].sequence' -> 'Entities of interest › dsDNA20 › Sequence'.

    An array item is named by its own name, else by its position (from 1).
    """
    labels = []
    node: Any = metadata_record
    for part in re.findall(r"[^.\[\]]+", path):
        if part.isdigit():  # an [i] index; the array may be missing from the record
            index = int(part)
            node = node[index] if isinstance(node, list) and index < len(node) else None
            name = node.get("name") if isinstance(node, dict) else None
            labels.append(name if isinstance(name, str) and name.strip() else f"#{index + 1}")
            continue
        node = node.get(part) if isinstance(node, dict) else None
        if part not in UNLABELLED:
            labels.append(part.replace("_", " ").capitalize())
    return " › ".join(labels)


def check_draft(identity: Any, model_name: str, pid_value: str, group: str = RULE_GROUP) -> list[dict[str, Any]]:
    """The issues one check group finds in a draft, each with its location; raises the service's errors."""
    draft = current_runtime.models[model_name].service.read_draft(identity, pid_value).to_dict()
    # only the metadata: links, expanded relations etc. are not the depositor's input
    record = {"metadata": draft.get("metadata") or {}}
    only = list(RULE_CHECKS) if group == RULE_GROUP else [group]
    issues = run_checks(record, ai=ai_enabled(), only=only)
    for issue in issues:
        issue["location"] = location(record, issue.get("path") or "")
    return issues


def create_blueprint(
    app: Flask,  # noqa: ARG001 -- part of the entry-point signature, the route needs no app state
) -> Blueprint:
    """Create the /api/review-checks/<model>/<id>?check=<group> endpoint."""
    blueprint = Blueprint("mbdb_review_checks", __name__)

    @blueprint.get("/review-checks/<model_name>/<pid_value>")
    def review_checks(model_name: str, pid_value: str) -> Any:
        if model_name not in current_runtime.models:
            return jsonify({"message": "Unknown model"}), 404
        group = request.args.get("check", RULE_GROUP)
        if group not in {group_["id"] for group_ in check_groups()}:
            return jsonify({"message": "Unknown check"}), 404
        try:
            return jsonify({"issues": check_draft(g.identity, model_name, pid_value, group)})
        except PermissionDeniedError:
            return jsonify({"message": "Permission denied"}), 403
        except PIDDoesNotExistError:  # also a published record without a draft (DraftNotCreatedError)
            return jsonify({"message": "Draft not found"}), 404

    return blueprint
