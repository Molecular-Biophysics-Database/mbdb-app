"""RO-Crate archive of records (oarepo_formats' rocrate-aip export), only for holders of aip-access; run with pytest."""

import re

import pytest

from tests.test_pdf_export import MODELS, ROOT, TEMPLATES, render_header


@pytest.mark.parametrize("model", MODELS)
def test_every_method_has_the_rocrate_export(model):
    assert "AddROCrateAIPExport()" in (ROOT / f"models/{model}/model.py").read_text()


def test_record_page_passes_the_rocrate_url_only_with_aip_access():
    main = (TEMPLATES / "mbdb_record_detail/main.html").read_text()
    assert re.search(r'rocrate_url=\{\{ model.ui_url\(.*export_format="rocrate-aip".* if has_aip_access\(\) else None \}\}', main)


def test_header_offers_the_rocrate_in_the_download_menu():
    html = render_header(rocrate_url="/mst/abc/export/rocrate-aip")
    assert '<a class="item" role="menuitem" href="/mst/abc/export/rocrate-aip">RO-Crate (ZIP)</a>' in html


def test_header_without_rocrate_url_does_not_offer_it():
    assert "RO-Crate" not in render_header(pdf_url="/mst/abc/export/pdf")
