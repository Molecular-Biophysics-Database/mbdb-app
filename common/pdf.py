"""PDF export of a record: its record information and detailed view (templates/semantic-ui/MBDB/Record/RecordPdf.jinja).

WeasyPrint needs the Pango system library. On macOS with Homebrew it is found only with
DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib; it is imported on the first PDF, so the app starts without it.
"""

from datetime import date
from pathlib import Path
from urllib.parse import urlsplit

from flask import Response, current_app, request, url_for
from oarepo_ui.proxies import current_oarepo_ui
from oarepo_ui.resources.decorators import pass_query_args, pass_record_or_draft, pass_route_args
from oarepo_ui.templating.data import FieldData
from oarepo_runtime.api import ExportEngine, ExportRepresentation

from common.datacite import iso690_citation


def static_file_fetcher():
    """Images of the page (ORCID, ROR icons, ...) are read from the static folder, never fetched over HTTP:
    a request to the server that is rendering the PDF would wait for itself. A refused URL is left out."""
    from weasyprint.urls import URLFetcher

    static = Path(current_app.static_folder).resolve()
    prefix = current_app.static_url_path + "/"

    class StaticFileFetcher(URLFetcher):
        def fetch(self, url, headers=None):
            if url.startswith("data:"):
                return super().fetch(url, headers)
            path = urlsplit(url).path
            file = (static / path.removeprefix(prefix)).resolve()
            if not path.startswith(prefix) or not file.is_relative_to(static):
                raise ValueError(f"PDF export fetches only static files, not {url}")
            return super().fetch(file.as_uri(), headers)

    return StaticFileFetcher(allowed_protocols={"data", "file"})


# written by Invenio's image and zip processors, not by the depositor
INVENIO_FILE_METADATA = ("width", "height", "zip_toc_position")


def downloaded_json(record):
    """The record as the record page's "JSON" download: each file with its checksum, size, mimetype and the
    depositor's metadata, without Invenio's internals (ids, storage class, order...). Hidden files are left out.
    The REST API's application/json stays complete (the same serializer serves it, and RO-Crate reads its entries)."""
    files = record.get("files")
    if files:
        record["files"] = {
            "count": files.get("count"),
            "total_bytes": files.get("total_bytes"),
            "entries": {
                key: {
                    **{name: entry[name] for name in ("checksum", "size", "mimetype") if name in entry},
                    "metadata": {
                        k: v for k, v in (entry.get("metadata") or {}).items() if k not in INVENIO_FILE_METADATA
                    },
                }
                for key, entry in (files.get("entries") or {}).items()
                if not (entry.get("access") or {}).get("hidden")
            },
        }
    return record


class PdfExportMixin:
    """/<model>/<id>/export/pdf: the record as a PDF; /export/json: downloaded_json; other formats stay
    oarepo-ui's exports."""

    def record_export(self, *args, **kwargs):
        export_format = (request.view_args or {}).get("export_format", "").lower()
        if export_format == "pdf":
            return self.record_pdf()
        if export_format == "json":
            return self.record_json()
        return super().record_export(*args, **kwargs)

    @pass_route_args("view", "record_export")
    @pass_query_args("record_detail")
    @pass_record_or_draft(expand=True)
    def record_json(self, record, **kwargs):
        return ExportEngine.export(
            record_dict=downloaded_json(record.to_dict()),
            representation=ExportRepresentation.RESPONSE,
            export_code="json",
        )

    @pass_route_args("view", "record_export")
    @pass_query_args("record_detail")
    @pass_record_or_draft(expand=True)
    def record_pdf(self, record, **kwargs):
        from weasyprint import HTML

        record_ui = self._prepare_record_ui(record)
        is_draft = record_ui.get("is_draft", False)
        html = current_oarepo_ui.catalog.render(
            "RecordPdf",
            d=FieldData.create(
                api_data=record.to_dict(),
                ui_data=record_ui,
                ui_definitions=self.ui_model,
                item_getter=self.config.field_data_item_getter,
            ),
            record_ui=record_ui,
            model_name=self.config.model_name,
            # the record page, also for a draft (whose self_html link is its edit page)
            record_url=url_for(
                f"{self.config.blueprint_name}.record_detail",
                pid_value=record.id,
                preview=1 if is_draft else None,
                _external=True,
            ),
            exported=date.today().isoformat(),
            # drafts are not citable yet (common.ui.CitationComponent)
            citation=None if is_draft else iso690_citation(record.to_dict()),
        )
        pdf = HTML(string=html, base_url=request.host_url, url_fetcher=static_file_fetcher()).write_pdf()
        return Response(
            pdf,
            mimetype="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{record.id}.pdf"'},
        )
