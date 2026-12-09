"""Read MO.Control / MO.Affinity (NanoTemper) exports and propose MST measurement metadata.

Two export styles are seen in real MBDB depositions:
  A) one ``*MSTTracesRawData.xlsx`` per titration and replicate
     (``Titration<N>_<1st|2nd|3rd>Measurement``) plus a ``*FullReport.pdf`` with the fits;
  B) one ``*MSTTrace(s)RawData.xlsx`` holding every replicate, told apart by "Run Name",
     plus a ``*CompareResultsRawData.xlsx`` with the fit, linked by "Merge-Set Name".
Or the MO.Control project itself (``*.ntp``, read_ntp): the traces and settings, no fit.

``propose(files)`` returns plain data for the deposit form, which turns it into
measurements and data analyses once the depositor picks the entities, chemical
environment and container (the exports only say "Target", "Ligand", "Unspecified").

shortcut: relies on MO.Affinity v2.x labels ("Capillary Position:", "Cold Region Start:", ...)
and report wording; other software versions need their own samples before they are supported.
"""

from __future__ import annotations

import datetime
import io
import re
import shutil
import statistics
import struct
import subprocess
from collections.abc import Iterable

import openpyxl

MST_POWER = {"Low": 20.0, "Medium": 40.0, "High": 60.0}  # per the model's help text
ORDINALS = {"1st": 1, "2nd": 2, "3rd": 3}
UNIT_WORDS = {"pM", "nM", "µM", "uM", "mM", "M"}
COLD_HOT = ("Cold Region Start:", "Cold Region End:", "Hot Region Start:", "Hot Region End:")
TRACE_POINTS = 120  # per capillary, enough for a preview chart

TRACES = re.compile(r"MSTTraces?RawData\.xlsx$", re.I)
COMPARE = re.compile(r"CompareResultsRawData\.xlsx$", re.I)
REPORT = re.compile(r"Report\.pdf$", re.I)
NTP = re.compile(r"\.ntp$", re.I)


class RawDataError(ValueError):
    """The files hold nothing this importer can read."""


def is_raw_data(key: str) -> bool:
    return bool(TRACES.search(key) or COMPARE.search(key) or REPORT.search(key) or NTP.search(key))


def _close(a: float, b: float) -> bool:
    return abs(a - b) <= 0.01 * max(abs(a), abs(b))


def _software(text: str | None) -> dict:
    m = re.match(r"\s*(.+?)\s+(v[\d.]+)\s*$", text or "")
    return {"software_name": m.group(1), "software_version": m.group(2)} if m else {}


def _header(rows: list[tuple]) -> dict:
    """Label in column A -> its whole row, for the header block above the data columns."""
    out = {}
    for r in rows:
        if r and isinstance(r[0], str):
            if r[0] in ("Time [s]", "Dose"):
                break
            out.setdefault(r[0], r)
    return out


def _cold_hot(h: dict) -> dict | None:
    if not all(k in h and isinstance(h[k][1], (int, float)) for k in COLD_HOT):
        return None
    cs, ce, hs, he = (float(h[k][1]) for k in COLD_HOT)
    return {"time_unit": "seconds", "f_cold_start": cs, "f_cold_end": ce, "f_hot_start": hs, "f_hot_end": he}


def _rows(content: bytes) -> list[tuple]:
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    return list(wb.worksheets[0].iter_rows(values_only=True))


def read_traces(name: str, content: bytes) -> tuple[list[dict], dict | None, dict]:
    """One dict per capillary of an MST-trace export (3 columns per capillary)."""
    rows = _rows(content)
    h = _header(rows)
    if "Capillary Position:" not in h:
        raise RawDataError(f"{name}: no 'Capillary Position:' row, not an MST trace export")
    start = next((i + 1 for i, r in enumerate(rows) if r and r[0] == "Time [s]"), len(rows))
    caps = []
    for c in range(1, len(h["Capillary Position:"]), 3):
        if h["Capillary Position:"][c] is None:
            continue

        def get(label, c=c):
            row = h.get(label)
            return row[c] if row and c < len(row) else None

        temp = get("Thermostat Setpoint:")
        date = get("Date of Measurement:")
        trace = [(r[c - 1], r[c]) for r in rows[start:]
                 if c < len(r) and isinstance(r[c - 1], (int, float)) and isinstance(r[c], (int, float))]
        caps.append({
            "file": name,
            "run": get("Run Name:") or "",
            "merge_set": get("Merge-Set Name:") or "",
            "position": str(get("Capillary Position:")),
            "measured_at": date.isoformat(timespec="seconds") if hasattr(date, "isoformat") else None,
            "ligand_label": get("Ligand:"),
            "ligand_conc": float(get("Ligand Concentration:")),
            "target_label": get("Target:"),
            "target_conc": float(get("TargetConcentration:")),
            "mst_power": get("MST-Power:"),
            "excitation_power": float(get("Excitation-Power:")),
            "excitation_type": get("Excitation type:"),
            "temperature": float(temp) if isinstance(temp, (int, float)) else None,  # "(disabled)"
            "capillary_type": get("Capillary Type:"),
            "trace": trace,
        })
    software = next((k for k in h if k.startswith("MO.")), None)
    return caps, _cold_hot(h), _software(software)


# MO.Control project (.ntp): .NET BinaryWriter records, each a length-prefixed tag. Decoded from
# RNAP_EfTu2026.ntp (MO.Control, Monolith NT.115, 2026); no specification is published.
# shortcut: one sample file; the order of the RUN record's two powers is inferred (the second changes
# between runs, as the MST power does), check both against MO.Control once a matching export exists.
NTP_EXPERIMENT, NTP_RUN, NTP_TRACE = b"\x0aEXPERIMENT", b"\x03RUN", b"\x09TIMETRACE"
NET_EPOCH = datetime.datetime(1, 1, 1)


def _ntp_time(ticks: int) -> str:
    """A .NET DateTime (100 ns ticks; the top two bits are its Kind) as an ISO string."""
    t = NET_EPOCH + datetime.timedelta(microseconds=(ticks & 0x3FFFFFFFFFFFFFFF) // 10)
    return t.isoformat(timespec="seconds")


def _led_color(nm: int) -> str | None:
    return "Red" if 600 <= nm <= 650 else "Green" if 500 <= nm <= 560 else "Blue" if 440 <= nm <= 500 else None


def read_ntp(name: str, content: bytes) -> list[dict]:
    """One dict per capillary and run, as read_traces gives them.

    EXPERIMENT: name, temperature setpoint (double), LED wavelengths (uint16, nm), IR laser wavelength.
    RUN: excitation (LED) power %, MST (IR laser) power %, seconds before / with / after the laser.
    TIMETRACE: measured at (.NET ticks), ligand concentration (double), capillary position (byte),
    laser on and off (seconds, doubles), point count, then (time s, raw fluorescence) pairs.
    """
    b = content
    if NTP_TRACE not in b:
        raise RawDataError(f"{name}: no MST runs in this file, not an MO.Control project")
    caps, experiment, run, runs_of, pos = [], None, None, {}, 0
    while True:
        found = [(at, tag) for tag in (NTP_EXPERIMENT, NTP_RUN, NTP_TRACE) if (at := b.find(tag, pos)) >= 0]
        if not found:
            break
        at, tag = min(found)
        if tag == NTP_EXPERIMENT:
            n = b[at + 33]
            p = at + 34 + n
            temperature, led, _led2, ir = struct.unpack_from("<dHHH", b, p)
            experiment = {"name": b[at + 34:p].decode("utf-8", "replace"), "temperature": temperature,
                          "led": led, "ir": ir}
            pos = p + 14
        elif tag == NTP_RUN:
            if experiment is None:
                raise RawDataError(f"{name}: a run before any experiment, not a project this reader knows")
            led_power, mst_power, _before, on, _after = struct.unpack_from("<5i", b, at + 4)
            runs_of[experiment["name"]] = runs_of.get(experiment["name"], 0) + 1
            run = {"name": f"Run #{runs_of[experiment['name']]}", "led_power": led_power,
                   "mst_power": mst_power, "on": on}
            pos = at + 24
        else:
            h = at + len(NTP_TRACE)
            ticks, = struct.unpack_from("<Q", b, h)
            ligand, = struct.unpack_from("<d", b, h + 12)
            position = b[h + 20]
            laser_on, laser_off = struct.unpack_from("<2d", b, h + 34)
            n, = struct.unpack_from("<i", b, h + 50)
            end = h + 54 + 16 * n
            if run is None or not 0 < n < 100_000 or end > len(b):
                raise RawDataError(f"{name}: a capillary trace this reader does not understand")
            if not _close(laser_off - laser_on, run["on"]):
                raise RawDataError(f"{name}: laser times do not match the run's settings, unknown layout")
            values = struct.unpack_from(f"<{2 * n}d", b, h + 54)
            # time from laser on, fluorescence over its mean before it, as MO.Affinity exports them
            points = [(values[k] - laser_on, values[k + 1]) for k in range(0, 2 * n, 2)]
            cold = [y for x, y in points if x < 0]
            base = statistics.mean(cold) if cold else 1.0
            caps.append({
                "file": name,
                "run": f"{experiment['name']} {run['name']}",
                "merge_set": experiment["name"],
                "position": str(position),
                "measured_at": _ntp_time(ticks),
                "ligand_label": "Ligand",
                "ligand_conc": ligand,
                "target_label": "Target",
                "target_conc": None,  # not in the project file
                "mst_power": float(run["mst_power"]),
                "excitation_power": float(run["led_power"]),
                "excitation_type": _led_color(experiment["led"]),
                "temperature": experiment["temperature"],
                "capillary_type": None,
                "trace": [(x, y / base) for x, y in points],
            })
            pos = end
    if not caps:
        raise RawDataError(f"{name}: no capillary traces in this MO.Control project")
    return caps


def read_compare_results(name: str, content: bytes) -> dict:
    """Style B: one fit per Compare-Results export, keyed by its merge set."""
    rows = _rows(content)
    h = _header(rows)
    if "Kd" not in h or "Merge-Set Name:" not in h:
        raise RawDataError(f"{name}: no Kd fit result in this Compare Results export")
    doses = [float(r[0]) for r in rows if r and isinstance(r[0], (int, float))
             and len(r) > 1 and isinstance(r[1], (int, float))]
    std = h.get("Standard Deviation:")
    return {h["Merge-Set Name:"][1]: {
        "match": "merge_set",
        "f_cold_and_hot": _cold_hot(h),
        "model": h["Fit Model:"][1] if "Fit Model:" in h else "Kd",
        "kd": float(h["Kd"][1]),
        "kd_error": float(h["Kd Confidence:"][1]) if "Kd Confidence:" in h else None,
        "quality": None,
        "fit_std": float(std[1]) if std else None,
        "target_conc": float(h["TargetConc"][1]) if "TargetConc" in h else None,
        "doses": doses, "outliers": [],
        "software": _software(next((k for k in h if k.startswith("MO.")), None)),
    }}


def pdf_text(content: bytes) -> str | None:
    """Text of a PDF in reading order: pypdf, else the poppler CLI, else None.

    Only the order of the words matters (parse_report_text reads a word stream):
    pypdf's layout mode reorders this report's tables, its plain mode does not.
    """
    try:
        import pypdf
    except ImportError:
        pypdf = None
    if pypdf:
        reader = pypdf.PdfReader(io.BytesIO(content))
        return "\n".join(p.extract_text() for p in reader.pages)
    if shutil.which("pdftotext"):
        return subprocess.run(["pdftotext", "-layout", "-", "-"], input=content,
                              capture_output=True, check=True).stdout.decode()
    return None


NUMBER = re.compile(r"^[-±]?\d[\d.]*(?:E[+-]?\d+)?$", re.I)


def _words(text: str) -> list[str]:
    """The report's words; a word split at a hyphen across lines ("Dose-" "Response") is rejoined."""
    out: list[str] = []
    for w in text.split():
        if out and out[-1].endswith("-") and len(out[-1]) > 1 and out[-1][-2].isalpha():
            out[-1] += w
        else:
            out.append(w)
    return out


def _find(words: list[str], label: str, start: int = 0) -> int:
    """Index just after the label's words, or -1."""
    lw = label.split()
    for i in range(start, len(words) - len(lw) + 1):
        if words[i:i + len(lw)] == lw:
            return i + len(lw)
    return -1


def _number(word: str) -> float | None:
    w = word.lstrip("±").rstrip("%s").split("[")[0]
    return float(w) if NUMBER.match(w) else None


def parse_report_text(text: str) -> dict:  # noqa: C901 -- one pass over the report's sections
    """Style A: per-run columns of the MO.Affinity "Analysis Report" PDF, read as a word stream
    (so pypdf's one-word-per-line text and pdftotext's columns both work)."""
    words = _words(text)

    def seconds(label):
        i = _find(words, label)
        if i < 0:
            return None
        joined = "".join(words[i:i + 3])  # "-1 s", "- 1 s", "0s"
        m = re.match(r"(-?[\d.]+)s", joined)
        return float(m.group(1)) if m else None

    cold_hot = [seconds(k) for k in ("Cold Region Start:", "Cold Region End:", "Hot Region Start:", "Hot Region End:")]
    fch = (dict(zip(("f_cold_start", "f_cold_end", "f_hot_start", "f_hot_end"), cold_hot), time_unit="seconds")
           if None not in cold_hot else None)

    software = {}
    i = _find(words, "Software Version:")
    if i >= 0:
        j = next((k for k in range(i, min(i + 6, len(words))) if re.match(r"v[\d.]+$", words[k])), None)
        if j is not None:
            software = {"software_name": " ".join(words[i:j]), "software_version": words[j]}

    overview = _find(words, "Dataset Overview")
    names_at = _find(words, "Name:", max(overview, 0))
    names = []
    for w in words[names_at:] if names_at >= 0 else []:
        if w.endswith(":") or w == "Graph":
            break
        names.append(w)

    def row(label):
        i = _find(words, label, max(overview, 0))
        values = []
        while 0 <= i < len(words) and len(values) < len(names):
            n = _number(words[i])
            if n is not None:
                values.append(n)
            elif words[i].endswith(":"):
                break
            i += 1
        return values + [None] * (len(names) - len(values))

    def table(i):
        """(dose, response, sd, n) rows from i on; returns the doses and where it stopped."""
        while i < len(words) and _number(words[i]) is None and words[i] != "Outlier":
            i += 1
        doses = []
        while i + 3 < len(words) and all(_number(w) is not None for w in words[i:i + 4]):
            doses.append(_number(words[i]))
            i += 4
        return doses, i

    doses = {}
    for m, w in enumerate(words):
        if w == "Dose-Response" and m + 2 < len(words) and words[m + 1].startswith("#"):
            name = words[m + 2]
            included, i = table(m + 3)
            outliers = []
            if i < len(words) and words[i] == "Outlier":
                outliers, _ = table(i + 1)
            doses[name] = {"doses": included, "outliers": outliers}

    kd, kd_error, chi2, target = row("Kd:"), row("Kd Confidence:"), row("Reduced χ²:"), row("Target Concentration:")
    out = {}
    for k, name in enumerate(names):
        if kd[k] is None:
            continue
        out[name] = {"match": "doses", "f_cold_and_hot": fch, "model": "Kd",
                     "kd": kd[k], "kd_error": kd_error[k], "quality": chi2[k], "fit_std": None,
                     "target_conc": target[k], "software": software,
                     **doses.get(name, {"doses": [], "outliers": []})}
    return out


def _analysis_for(cap: dict, analyses: dict, run_caps: list[dict]) -> str | None:
    for name, a in analyses.items():
        if a["match"] == "merge_set" and cap["merge_set"] == name:
            return name
        if a["match"] == "doses":
            wanted = a["doses"] + a["outliers"]
            if wanted and all(any(_close(d, c["ligand_conc"]) for c in run_caps) for d in wanted):
                return name
    return None


def _mean_between(trace, a, b):
    ys = [y for x, y in trace if a <= x <= b]
    return statistics.mean(ys) if ys else None


def propose(files: Iterable[tuple[str, bytes]]) -> dict:  # noqa: C901, PLR0912, PLR0915 -- one linear pass
    """Proposal for the deposit form from (file name, content) pairs."""
    warnings: list[str] = []
    analyses: dict = {}
    caps: list[dict] = []
    trace_windows, software, used = [], {}, []
    files = list(files)
    exported = any(TRACES.search(name) for name, _ in files)
    for name, content in files:
        try:
            if NTP.search(name) and exported:
                # the same runs as the trace exports, which also name the samples
                warnings.append(f"{name}: not read, the trace exports are used instead")
                continue
            if NTP.search(name):
                caps += read_ntp(name, content)
                software = software or {"software_name": "MO.Control"}
            elif TRACES.search(name):
                got, window, sw = read_traces(name, content)
                caps += got
                trace_windows.append(window)
                software = software or sw
            elif COMPARE.search(name):
                analyses.update(read_compare_results(name, content))
            elif REPORT.search(name):
                text = pdf_text(content)
                if text is None:
                    warnings.append(f"{name}: no PDF reader on the server (install pypdf), report skipped")
                    continue
                found = parse_report_text(text)
                if not found:
                    warnings.append(f"{name}: no fit results found in this report")
                analyses.update(found)
            else:
                continue
            used.append(name)
        except RawDataError as e:
            warnings.append(str(e))
        except Exception as e:  # noqa: BLE001 -- one unreadable file must not hide the others
            warnings.append(f"{name}: could not be read ({type(e).__name__})")
    if not caps:
        raise RawDataError("No MST traces (…MSTTraceRawData.xlsx or an MO.Control .ntp project) could be read "
                           "in the uploaded files.")

    # a replicate is one instrument run: a file (style A) or a Run Name inside a file (style B)
    runs: dict[tuple, list] = {}
    for c in caps:
        runs.setdefault((c["file"], c["run"]), []).append(c)

    measurements, replicates = [], {}
    for (file, run), run_caps in runs.items():
        m = re.search(r"Titration(\d+)_(\w+?)Measurement", file)
        n = re.search(r"Run #0*(\d+)", run)
        replicate = ORDINALS.get(m.group(2), m.group(2)) if m else int(n.group(1)) if n else run or 1
        replicates[(file, run)] = replicate
        for c in sorted(run_caps, key=lambda c: int(c["position"]) if c["position"].isdigit() else 0):
            a = _analysis_for(c, analyses, run_caps)
            outlier = bool(a and any(_close(c["ligand_conc"], d) for d in analyses[a]["outliers"]))
            series = a or c["merge_set"] or (f"Titration {m.group(1)}" if m else file)
            measurements.append({
                "name": f"{series} rep{replicate} cap{c['position']}",
                "position": c["position"],
                "series": series,
                "replicate": replicate,
                "ligand_concentration": c["ligand_conc"],
                "target_concentration": c["target_conc"],
                "measured_at": c["measured_at"],
                "analysis": a,
                "outlier": outlier,
            })
            if a is None:
                if analyses:  # without any fit results one warning below says so
                    warnings.append(f"{measurements[-1]['name']}: no fit result matches it")
            elif None not in (c["target_conc"], analyses[a]["target_conc"]) and not _close(
                    c["target_conc"], analyses[a]["target_conc"]):
                msg = (f"{a}: target concentration {c['target_conc']:g} in the trace export, "
                       f"{analyses[a]['target_conc']:g} in the fit results")
                if msg not in warnings:
                    warnings.append(msg)

    if not analyses:
        warnings.append("No fit results (…CompareResultsRawData.xlsx or …FullReport.pdf): "
                        "measurements only, without data analyses.")
    if any(c["target_conc"] is None for c in caps):
        warnings.append("The target concentration is not in the files: enter it below, once for every capillary.")

    measurements.sort(key=lambda m: (m["series"], str(m["replicate"]),
                                     int(m["position"]) if m["position"].isdigit() else 0))

    def uniform(key):
        values = {c[key] for c in caps}
        if len(values) > 1:
            warnings.append(f"{key.replace('_', ' ')} differs between capillaries: {sorted(map(str, values))}")
        return values.pop() if len(values) == 1 else None

    labels = {"target": sorted({str(c["target_label"]) for c in caps}),
              "ligand": sorted({str(c["ligand_label"]) for c in caps})}
    for role, names in labels.items():
        if set(names) & UNIT_WORDS:
            warnings.append(f"The {role} is labelled {names} in the files, which looks like a unit, not a name.")
    temperature = uniform("temperature")
    if temperature is None and all(c["temperature"] is None for c in caps):
        warnings.append("The thermostat was disabled or is missing in the export: enter the temperature by hand.")
    mst_power = uniform("mst_power")

    # Fnorm = F_hot / F_cold * 1000 per capillary, averaged over replicates: the dose-response chart
    out_analyses = []
    for name, a in analyses.items():
        fch = a["f_cold_and_hot"] or next((w for w in trace_windows if w), None)
        for w in filter(None, trace_windows):
            if fch and any(not _close(w[k], fch[k]) for k in ("f_cold_start", "f_cold_end", "f_hot_start", "f_hot_end")):
                warnings.append(f"{name}: F cold/hot windows differ between the trace export and the fit results; "
                                "the fit results' windows are used")
                break
        points: dict[float, list] = {}
        for c in caps:
            if fch and _analysis_for(c, {name: a}, runs[(c["file"], c["run"])]):
                cold = _mean_between(c["trace"], fch["f_cold_start"], fch["f_cold_end"])
                hot = _mean_between(c["trace"], fch["f_hot_start"], fch["f_hot_end"])
                if cold and hot:
                    points.setdefault(round(c["ligand_conc"], 6), []).append(1000 * hot / cold)
        sw = a["software"] or software
        out_analyses.append({
            "key": name,
            "f_cold_and_hot": fch,
            "data_fitting": {k: v for k, v in {
                "model": f"{a['model']} model",
                **sw,
                "quality": a["quality"],
                "quality_type": "red. Chi^2" if a["quality"] is not None else None,
            }.items() if v is not None},
            "outliers": a["outliers"],
            "data_processing": ([{"name": "Outlier removal", **sw,
                                  "description": "Excluded ligand concentrations (nM): "
                                                 + ", ".join(f"{d:g}" for d in a["outliers"])}]
                                if a["outliers"] else []),
            "kd": {"value": a["kd"], "error": a["kd_error"], "unit": "nM"},
            "dose_response": [{"concentration": conc, "fnorm": statistics.mean(v),
                               "sd": statistics.stdev(v) if len(v) > 1 else 0.0, "n": len(v),
                               "outlier": any(_close(conc, d) for d in a["outliers"])}
                              for conc, v in sorted(points.items())],
        })

    first_run = runs[min(runs, key=lambda k: (str(replicates[k]), k))]
    step = max(1, len(first_run[0]["trace"]) // TRACE_POINTS)
    return {
        "files": used,
        "settings": {
            "excitation_led_power": uniform("excitation_power"),
            # exports name the power (High...), an MO.Control project gives the percentage
            "ir_mst_laser_power": mst_power if isinstance(mst_power, float) else MST_POWER.get(mst_power),
            "mst_power_label": None if isinstance(mst_power, float) else mst_power,
            "excitation_type": uniform("excitation_type"),
            "temperature": {"value": temperature, "unit": "°C"} if temperature is not None else None,
            "capillary_type": uniform("capillary_type"),
        },
        "labels": labels,
        # MO.Control exports carry no unit; nM is its default and the form lets the depositor change it
        "concentration_unit": "nM",
        "measurements": measurements,
        "analyses": out_analyses,
        "traces": {
            "series": measurements[0]["series"] if measurements else "",
            "f_cold_and_hot": next((a["f_cold_and_hot"] for a in out_analyses if a["f_cold_and_hot"]), None),
            "capillaries": [{"position": c["position"], "concentration": c["ligand_conc"],
                             "points": [[round(x, 3), round(y, 5)] for x, y in c["trace"][::step]]}
                            for c in first_run],
        },
        "warnings": warnings,
    }
