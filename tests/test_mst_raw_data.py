"""MST raw-data import (models/mst/raw_data.py, raw_data_api.py); no services needed.

The exports are built in memory in the MO.Affinity v2.2.4 layouts of two real
depositions: per-replicate trace files + PDF report (style A), one trace file
with every run + Compare Results (style B).
"""

import datetime
import io
import struct
from types import SimpleNamespace

import openpyxl
import pytest
from flask import Flask, g

from models.mst import raw_data, raw_data_api
from models.mst.raw_data import RawDataError, parse_report_text, propose

# a trace: flat at 1.0 before the laser, 0.9 while it is on
TIMES = [-2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0]


def trace(drop):
    return [1.0 if t <= 0 else 1.0 - drop for t in TIMES]


def traces_xlsx(caps, *, top=(), temperature=21, run="", merge_set=""):
    """caps: (position, ligand nM, drop); `top` rows go above "Sample Information"."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["NanoTemper Technologies", "NanoTemper Technologies"])
    ws.append(["MO.Affinity Analysis v2.2.4", "MO.Affinity Analysis v2.2.4"])
    for row in top:
        ws.append(list(row))
    header = [
        ("Merge-Set Name:", lambda c: merge_set),
        ("Run Name:", lambda c: run),
        ("Date of Measurement:", lambda c: datetime.datetime(2026, 3, 6, 16, 34, c[0])),
        ("Capillary Type:", lambda c: "Unspecified container/capillary type"),
        ("Capillary Position:", lambda c: c[0]),
        ("Ligand:", lambda c: "Ligand"),
        ("Ligand Concentration:", lambda c: c[1]),
        ("Target:", lambda c: "Target"),
        ("TargetConcentration:", lambda c: 25),
        ("MST-Power:", lambda c: "High"),
        ("Excitation-Power:", lambda c: 80),
        ("Excitation type:", lambda c: "Red"),
        ("Thermostat Setpoint:", lambda c: temperature),
    ]
    for label, value in header:
        ws.append([v for c in caps for v in (label, value(c), None)])
    ws.append([v for _ in caps for v in ("Time [s]", "Normalized Fluorescence [-]", None)])
    for i, t in enumerate(TIMES):
        ws.append([v for c in caps for v in (t, trace(c[2])[i], None)])
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def compare_xlsx(merge_set, doses):
    wb = openpyxl.Workbook()
    ws = wb.active
    for row in [
        ("MO.Affinity Analysis v2.2.4", "MO.Affinity Analysis v2.2.4"),
        ("Merge-Set Name:", merge_set),
        ("Cold Region Start:", -1.0), ("Cold Region End:", 0.0),
        ("Hot Region Start:", 1.5), ("Hot Region End:", 2.5),
        ("Fit Model:", "Kd"), ("Kd", 1242.5), ("TargetConc", 25), ("Kd Confidence:", 270.6),
        ("Dose", "Response", "Err-Values"),
        *[(d, 900.0, 1.0) for d in doses],
    ]:
        ws.append(list(row))
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


REPORT = """Analysis Report
Cold Region Start:     -1 s
Cold Region End:       0s
Hot Region Start:      1.5 s
Hot Region End:        2.5 s
Software Version:      MO.Affinity Analysis v2.2.4
                      Name:    runB                    runA
      Target Concentration:    100                     25
                         Kd:   15.589                  13.221
             Kd Confidence:    ± 2.8525                ± 7.5199
                 Reduced χ²:   0.71763588              10.124038
Page 6 of 8
Raw data of merged Dose-Response #1
runA

Dose                    Response (Average)   Std. Dev.   n
100                     939.88796            2.55519     3
10                      950.46173            0.56931     3

Outlier
Dose                      Response             Std. Dev.    Number of merged Points
1000                      932.32768            0.95234448   0
Page 7 of 8
"""


# pdftotext keeps the columns, pypdf's plain text has one word per line: both must read the same
@pytest.mark.parametrize("text", [REPORT, "\n".join(REPORT.split())], ids=["columns", "one-word-per-line"])
def test_report_text(text):
    found = parse_report_text(text)
    assert set(found) == {"runA", "runB"}
    assert found["runA"]["kd"] == 13.221
    assert found["runA"]["kd_error"] == 7.5199
    assert found["runA"]["quality"] == 10.124038
    assert found["runA"]["doses"] == [100.0, 10.0]
    assert found["runA"]["outliers"] == [1000.0]
    assert found["runB"]["target_conc"] == 100
    assert found["runA"]["f_cold_and_hot"] == {
        "time_unit": "seconds", "f_cold_start": -1.0, "f_cold_end": 0.0, "f_hot_start": 1.5, "f_hot_end": 2.5,
    }


def test_style_a_per_replicate_files_and_report(monkeypatch):
    monkeypatch.setattr(raw_data, "pdf_text", lambda content: REPORT)
    caps = [(1, 1000, 0.07), (2, 100, 0.08), (3, 10, 0.1)]
    files = [(f"X_Titration1_{n}Measurement__MSTTracesRawData.xlsx", traces_xlsx(caps)) for n in ("1st", "2nd", "3rd")]
    out = propose([("X_FullReport.pdf", b"%PDF"), *files])

    assert len(out["measurements"]) == 9
    first = out["measurements"][0]
    assert first["name"] == "runA rep1 cap1"
    assert first["outlier"] is True  # 1000 nM is in the report's outlier table
    assert {m["replicate"] for m in out["measurements"]} == {1, 2, 3}
    assert out["settings"]["ir_mst_laser_power"] == 60.0
    assert out["settings"]["temperature"] == {"value": 21.0, "unit": "°C"}
    (analysis,) = [a for a in out["analyses"] if a["key"] == "runA"]
    assert analysis["kd"] == {"value": 13.221, "error": 7.5199, "unit": "nM"}
    assert analysis["data_fitting"]["quality_type"] == "red. Chi^2"
    assert analysis["data_processing"][0]["name"] == "Outlier removal"
    # Fnorm = F_hot / F_cold * 1000 from the traces, averaged over the 3 replicates
    assert [round(p["fnorm"], 6) for p in analysis["dose_response"]] == [900.0, 920.0, 930.0]
    assert analysis["dose_response"][0]["n"] == 3
    assert len(out["traces"]["capillaries"]) == 3


def test_style_b_one_file_with_runs_and_compare_results():
    caps = [(16, 3.9673, 0.07), (15, 7.9346, 0.08)]
    top = [("Cold Region Start:", 1.64), ("Cold Region End:", 4.83),
           ("Hot Region Start:", 13.38), ("Hot Region End:", 19.33)]
    wb = openpyxl.load_workbook(io.BytesIO(traces_xlsx(caps, top=top, temperature="(disabled)",
                                                      run="Run #03 of Experiment #05", merge_set="lys")))
    ws = wb.active
    # a second run of the same capillaries in the same file, as MO.Affinity exports it
    for row in ws.iter_rows():
        values = [c.value for c in row[:6]]
        for i, v in enumerate(values):
            ws.cell(row=row[0].row, column=7 + i, value="Run #01 of Experiment #05" if v == "Run #03 of Experiment #05" else v)
    out_xlsx = io.BytesIO()
    wb.save(out_xlsx)

    out = propose([
        ("Lys_MSTTraceRawData.xlsx", out_xlsx.getvalue()),
        ("Lys_CompareResultsRawData.xlsx", compare_xlsx("lys", [3.9673, 7.9346])),
    ])
    names = [m["name"] for m in out["measurements"]]
    # sorted by replicate, then position
    assert names == ["lys rep1 cap15", "lys rep1 cap16", "lys rep3 cap15", "lys rep3 cap16"]
    assert all(m["analysis"] == "lys" and not m["outlier"] for m in out["measurements"])
    assert out["settings"]["temperature"] is None
    assert any("thermostat" in w for w in out["warnings"])
    # the fit's windows win over the trace export's, and the difference is reported
    assert out["analyses"][0]["f_cold_and_hot"]["f_cold_start"] == -1.0
    assert any("windows differ" in w for w in out["warnings"])
    assert out["analyses"][0]["kd"]["value"] == 1242.5


def test_no_traces():
    with pytest.raises(RawDataError):
        propose([("X_CompareResultsRawData.xlsx", compare_xlsx("lys", [1.0]))])


def test_unreadable_file_is_a_warning_not_an_error():
    caps = [(1, 10, 0.1)]
    out = propose([("bad_MSTTraceRawData.xlsx", b"not a workbook"), ("ok_MSTTraceRawData.xlsx", traces_xlsx(caps))])
    assert len(out["measurements"]) == 1
    assert any("bad_MSTTraceRawData.xlsx" in w for w in out["warnings"])


class FakeFiles:
    def __init__(self, files, deny=False):
        self.files = files
        self.deny = deny

    def list_files(self, identity, pid):
        if self.deny:
            raise raw_data_api.PermissionDeniedError("read_files")
        entries = [{"key": k, "status": "completed", "size": len(v)} for k, v in self.files.items()]
        return SimpleNamespace(to_dict=lambda: {"entries": entries})

    def get_file_content(self, identity, pid, key):
        return SimpleNamespace(get_stream=lambda mode: io.BytesIO(self.files[key]))


@pytest.fixture
def client(monkeypatch):
    def use(files):
        monkeypatch.setattr(raw_data_api, "current_service_registry", SimpleNamespace(get=lambda name: files))
        app = Flask(__name__)
        app.before_request(lambda: setattr(g, "identity", object()))
        app.register_blueprint(raw_data_api.create_blueprint(app))
        return app.test_client()

    return use


def test_api_reads_the_drafts_files(client):
    files = {"a.txt": b"ignored", "x_MSTTraceRawData.xlsx": traces_xlsx([(1, 10, 0.1)])}
    res = client(FakeFiles(files)).get("/mst-raw-data/abc")
    assert res.status_code == 200
    assert res.json["files"] == ["x_MSTTraceRawData.xlsx"]


def test_api_errors(client):
    assert client(FakeFiles({}, deny=True)).get("/mst-raw-data/abc").status_code == 403
    res = client(FakeFiles({"a.txt": b""})).get("/mst-raw-data/abc")
    assert res.status_code == 400
    assert "Upload the NanoTemper exports" in res.json["message"]


def ntp_project(experiments):
    """An MO.Control project in the layout of a real one (models/mst/raw_data.py read_ntp).
    experiments: (name, [(led %, mst %, [(position, ligand nM, drop)])]) per experiment."""
    ticks = (datetime.datetime(2026, 12, 8, 16, 34, 22) - datetime.datetime(1, 1, 1)) // datetime.timedelta(
        microseconds=1) * 10
    out = bytearray(b"\xbc\x1a\x87\xa1\x00\x00\x00\x00\x05\x00\x10N71NANOMST, True")
    for name, runs in experiments:
        out += b"\x0aEXPERIMENT" + struct.pack("<Qi", ticks, 1) + bytes(10)
        out += bytes([len(name)]) + name.encode() + struct.pack("<dHHHii", 25.0, 625, 625, 1480, 25, 2) + b"\xff" * 8
        for led, mst, caps in runs:
            out += b"\x03RUN" + struct.pack("<5i", led, mst, 5, 25, 5) + b"\xff" * 4 + struct.pack("<i", 25) + bytes(16)
            for position, ligand, drop in caps:
                times = [5.44 + t for t in TIMES]
                points = [v for t, y in zip(times, trace(drop)) for v in (t, 300 * y)]
                out += b"\x09TIMETRACE" + struct.pack("<Q", ticks) + bytes(4) + struct.pack("<d", ligand)
                out += bytes([position, 0, 0, 1, 0, 1]) + struct.pack("<3di", 2099.0, 5.44, 30.44, len(times))
                out += struct.pack(f"<{len(points)}d", *points)
    return bytes(out)


def test_mo_control_project():
    project = ntp_project([
        ("GDPNP", [(60, 60, [(1, 200, 0.1), (2, 100, 0.05)]), (60, 80, [(1, 200, 0.1), (2, 100, 0.05)])]),
        ("GDP", [(60, 80, [(1, 50, 0.02)])]),
    ])
    out = propose([("RNAP.ntp", project)])
    assert [m["name"] for m in out["measurements"]] == [
        "GDP rep1 cap1", "GDPNP rep1 cap1", "GDPNP rep1 cap2", "GDPNP rep2 cap1", "GDPNP rep2 cap2"]
    m = out["measurements"][1]
    assert m["ligand_concentration"] == 200.0
    assert m["target_concentration"] is None
    assert m["measured_at"] == "2026-12-08T16:34:22"
    assert out["settings"]["excitation_led_power"] == 60.0
    assert out["settings"]["excitation_type"] == "Red"
    assert out["settings"]["temperature"] == {"value": 25.0, "unit": "°C"}
    # 60 % in one run, 80 % in the others: the depositor decides
    assert out["settings"]["ir_mst_laser_power"] is None
    assert any("mst power differs" in w for w in out["warnings"])
    assert any("target concentration is not in the files" in w for w in out["warnings"])
    assert out["analyses"] == [] and any("No fit results" in w for w in out["warnings"])
    assert not any("no fit result matches" in w for w in out["warnings"])
    # time from laser on, fluorescence normalised to the cold part, as in the exports
    points = out["traces"]["capillaries"][0]["points"]
    assert out["traces"]["series"] == "GDP"
    assert points[0] == [-2.0, 1.0] and points[-1] == [3.0, 0.98]


def test_mo_control_project_one_power():
    out = propose([("RNAP.ntp", ntp_project([("GDP", [(40, 80, [(1, 50, 0.02)])])]))])
    assert (out["settings"]["ir_mst_laser_power"], out["settings"]["mst_power_label"]) == (80.0, None)


def test_mo_control_project_beside_the_exports_is_not_read_twice():
    out = propose([("RNAP.ntp", ntp_project([("GDP", [(60, 80, [(1, 50, 0.02)])])])),
                   ("x_MSTTraceRawData.xlsx", traces_xlsx([(1, 10, 0.1)]))])
    assert len(out["measurements"]) == 1 and out["files"] == ["x_MSTTraceRawData.xlsx"]
    assert any("RNAP.ntp: not read" in w for w in out["warnings"])


def test_not_a_mo_control_project():
    with pytest.raises(RawDataError, match="No MST traces"):
        propose([("random.ntp", b"\x00" * 100)])
