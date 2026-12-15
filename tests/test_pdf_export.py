"""PDF export of records (common/pdf.py); run with pytest, no services needed.

The tests that render with WeasyPrint need its system libraries (Pango); they are skipped without them.
On macOS with Homebrew: DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib uv run pytest tests/test_pdf_export.py
"""

import re
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask, request
from jinja2 import Environment, FileSystemLoader

from common.pdf import PdfExportMixin, downloaded_json, static_file_fetcher
from ui.bli import BliUIResource
from ui.itc import ItcUIResource
from ui.mp import MpUIResource
from ui.mst import MstUIResource
from ui.spr import SprUIResource

ROOT = Path(__file__).parent.parent
TEMPLATES = ROOT / "templates/semantic-ui"
PDF_TEMPLATE = TEMPLATES / "MBDB/Record/RecordPdf.jinja"
MODELS = ["mst", "bli", "mp", "spr", "itc"]


def weasyprint_html():
    try:
        from weasyprint import HTML
    except OSError as e:  # the Python package is installed, its system libraries may not be
        pytest.skip(f"WeasyPrint system libraries are missing: {e}")
    return HTML


# --- wiring -------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("resource", [MstUIResource, BliUIResource, MpUIResource, SprUIResource, ItcUIResource])
def test_every_model_ui_has_pdf_export(resource):
    assert resource.record_export is PdfExportMixin.record_export


def test_record_page_passes_the_pdf_url():
    main = (TEMPLATES / "mbdb_record_detail/main.html").read_text()
    assert re.search(r'pdf_url=\{\{ model.ui_url\(view_name="record_export", .*export_format="pdf"', main)


@pytest.mark.parametrize("model", MODELS)
def test_every_method_uses_the_shared_record_page(model):
    page = (ROOT / f"ui/{model}/templates/semantic-ui/{model}/record_detail.html").read_text()
    assert '{% extends "mbdb_record_detail/page.html" %}' in page
    for own in ("measurements.html", "detailed.html"):  # included by model_name from mbdb_record_detail/main.html
        assert (ROOT / f"ui/{model}/templates/semantic-ui/{model}/record_detail/{own}").exists()


class Base:
    """oarepo-ui's record_export below the mixin."""

    def record_export(self, *args, **kwargs):
        return "oarepo-ui export"


class Resource(PdfExportMixin, Base):
    def record_pdf(self):  # stands for the decorated PDF view
        return "pdf"

    def record_json(self):  # stands for the decorated JSON view
        return "json"


@pytest.mark.parametrize(
    ("export_format", "expected"),
    [("pdf", "pdf"), ("PDF", "pdf"), ("json", "json"), ("datacite", "oarepo-ui export")],
)
def test_pdf_goes_to_the_pdf_view_other_formats_to_oarepo_ui(export_format, expected):
    with Flask(__name__).test_request_context(f"/mst/abc/export/{export_format}"):
        request.view_args = {"pid_value": "abc", "export_format": export_format}
        assert Resource().record_export() == expected


def test_downloaded_json_keeps_the_depositors_file_metadata_only():
    entry = {
        "id": "71a3", "checksum": "md5:20af", "ext": "png", "size": 778002, "mimetype": "image/png",
        "storage_class": "L", "key": "a.png", "access": {"hidden": False},
        "metadata": {"width": 1919, "height": 1125, "context": "Raw measurement data", "description": "x"},
    }
    record = {"id": "abc", "files": {"enabled": True, "order": [], "count": 2, "total_bytes": 778003, "entries": {
        "a.png": entry, "h.txt": {"size": 1, "access": {"hidden": True}},
    }}}
    assert downloaded_json(record)["files"] == {"count": 2, "total_bytes": 778003, "entries": {"a.png": {
        "checksum": "md5:20af", "size": 778002, "mimetype": "image/png",
        "metadata": {"context": "Raw measurement data", "description": "x"},
    }}}
    assert downloaded_json({"id": "abc"}) == {"id": "abc"}


# --- the record header's buttons ----------------------------------------------------------------------------


def render_header(**kwargs):
    env = Environment(loader=FileSystemLoader(TEMPLATES), extensions=["jinja2.ext.i18n"])
    env.install_null_translations()
    d = SimpleNamespace(
        state="published",
        metadata=SimpleNamespace(
            general_parameters=SimpleNamespace(record_information=SimpleNamespace(title="A record"))
        ),
    )
    html = env.get_template("MBDB/RecordInfo/RecordHeader.jinja").render(
        d=d, ui_value=lambda v, *args: v, export_url="/mst/abc/export/json", **kwargs
    )
    return " ".join(html.split())


def test_header_has_one_download_button_with_json_and_pdf_in_its_menu():
    html = render_header(pdf_url="/mst/abc/export/pdf")
    assert html.count("dropdown button") == 1
    assert '<a class="item" role="menuitem" href="/mst/abc/export/json">JSON</a>' in html
    assert '<a class="item" role="menuitem" href="/mst/abc/export/pdf">PDF</a>' in html
    # a .text label would be replaced by the chosen format (Semantic dropdown's default action)
    assert 'class="text"' not in html


def test_header_without_pdf_url_offers_only_json():
    html = render_header()
    assert "/export/json" in html
    assert ">PDF<" not in html


# --- images: only from the static folder, never over HTTP ---------------------------------------------------


@pytest.fixture
def static_app(tmp_path):
    static = tmp_path / "static"
    (static / "images").mkdir(parents=True)
    (static / "images/icon.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
    (tmp_path / "secret.txt").write_text("secret")
    app = Flask(__name__, static_folder=str(static), static_url_path="/static")
    with app.app_context():
        yield app


def test_fetcher_reads_static_files_from_disk(static_app):
    weasyprint_html()
    assert static_file_fetcher()("https://mbdb.test/static/images/icon.svg").read().startswith(b"<svg")


@pytest.mark.parametrize(
    "url",
    [
        "https://example.org/tracker.png",  # another server
        "https://mbdb.test/api/users/1/avatar.svg",  # this server, but not a static file: would wait for itself
        "https://mbdb.test/static/../secret.txt",  # out of the static folder
        "https://mbdb.test/static/images/../../secret.txt",
    ],
)
def test_fetcher_refuses_anything_else(static_app, url):
    weasyprint_html()
    with pytest.raises(ValueError, match="only static files"):
        static_file_fetcher()(url)


def test_fetcher_refuses_local_files(static_app):
    weasyprint_html()
    with pytest.raises(ValueError):
        static_file_fetcher()("file:///etc/passwd")


def test_refused_image_is_left_out_of_the_pdf(static_app):
    HTML = weasyprint_html()
    html = '<p>text</p><img src="/static/images/icon.svg"><img src="https://example.org/tracker.png">'
    pdf = HTML(string=html, base_url="https://mbdb.test/", url_fetcher=static_file_fetcher()).write_pdf()
    assert pdf.startswith(b"%PDF")


# --- the PDF stylesheet -------------------------------------------------------------------------------------


def pdf_stylesheet():
    style = re.search(r"<style>.*?</style>", PDF_TEMPLATE.read_text(), re.S).group(0)
    return Environment().from_string(style).render(record_url="https://mbdb.test/mst/abc")


def test_pdf_stylesheet_uses_no_css_grid():
    # WeasyPrint lays nested grids out again and again: a record with nested entities took minutes
    assert not re.search(r"display:\s*(inline-)?grid", pdf_stylesheet())


def nested_list(depth, width=6):
    """The markup of DetailedFields: dt/dd rows; a nested object as dd > dl, a list item as title + nested."""
    rows = "".join(f"<dt>Field {i}</dt><dd>Value {i} {'MAHLTPEEKS ' * 3}</dd>" for i in range(width))
    if depth:
        rows += f'<dt>Nested object</dt><dd><dl class="mbdb-name-value-list">{nested_list(depth - 1, width)}</dl></dd>'
        rows += f'<dt class="mbdb-detailed-title">Item 1</dt><dd class="mbdb-detailed-nested">'
        rows += f'<dl class="mbdb-name-value-list">{nested_list(depth - 1, width)}</dl></dd>'
    return rows


def test_deeply_nested_record_renders_quickly():
    HTML = weasyprint_html()
    body = "".join(
        f'<section class="mbdb-record-section"><h2>Section {s}</h2><div class="mbdb-record-subsection">'
        f'<h3>Entity {s}</h3><dl class="mbdb-name-value-list">{nested_list(4)}</dl></div></section>'
        for s in range(3)
    )
    html = f"<html><head>{pdf_stylesheet()}</head><body>{body}</body></html>"
    start = time.monotonic()
    document = HTML(string=html).render()
    assert time.monotonic() - start < 20  # with the page's nested CSS grid this did not finish in minutes
    assert len(document.pages) > 1
