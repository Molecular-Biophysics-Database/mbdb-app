"""GET /api/mst-raw-data/<draft id>: read the draft's uploaded NanoTemper exports, propose metadata."""

from __future__ import annotations

from typing import Any

from flask import Blueprint, Flask, current_app, g, jsonify
from invenio_pidstore.errors import PIDDoesNotExistError
from invenio_records_resources.proxies import current_service_registry
from invenio_records_resources.services.errors import PermissionDeniedError
from sqlalchemy.orm.exc import NoResultFound

from .raw_data import RawDataError, is_raw_data, propose

MAX_FILE_BYTES = 50 * 1024 * 1024  # an MO.Affinity export is a few MB; refuse to load anything huge


def create_blueprint(
    app: Flask,  # noqa: ARG001 -- part of the entry-point signature
) -> Blueprint:
    """Registered under ``invenio_base.api_blueprints`` (served under ``/api``)."""
    blueprint = Blueprint("mbdb_mst_raw_data", __name__)

    @blueprint.get("/mst-raw-data/<pid_value>")
    def raw_data(pid_value: str) -> Any:
        files = current_service_registry.get("mst-draft-files")
        try:
            # the draft files service checks that the user may read this draft's files
            entries = files.list_files(g.identity, pid_value).to_dict().get("entries", [])
            contents = []
            for entry in entries:
                key = entry["key"]
                if not is_raw_data(key) or entry.get("status") != "completed":
                    continue
                if (entry.get("size") or 0) > MAX_FILE_BYTES:
                    return jsonify({"message": f"{key} is too large to read."}), 400
                stream = files.get_file_content(g.identity, pid_value, key).get_stream("rb")
                try:
                    contents.append((key, stream.read()))
                finally:
                    stream.close()
        except PermissionDeniedError:
            return jsonify({"message": "You may not read this draft's files."}), 403
        except (PIDDoesNotExistError, NoResultFound):
            return jsonify({"message": "No such draft."}), 404
        if not contents:
            return jsonify({"message": "Upload the NanoTemper exports (…MSTTraceRawData.xlsx, and the "
                                       "…CompareResultsRawData.xlsx or the …FullReport.pdf) or the MO.Control "
                                       "project (.ntp) in Files first."}), 400
        try:
            return jsonify(propose(contents))
        except RawDataError as e:
            return jsonify({"message": str(e)}), 400
        except Exception:  # noqa: BLE001 -- an unexpected export must not become a 500 page
            current_app.logger.exception("MST raw data import failed for %s", pid_value)
            return jsonify({"message": "The files could not be read."}), 400

    return blueprint
