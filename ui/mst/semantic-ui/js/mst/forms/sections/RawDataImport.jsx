import React, { useState } from "react";
import PropTypes from "prop-types";
import { getIn, useFormikContext } from "formik";
import { useSelector } from "react-redux";
import { httpApplicationJson } from "@js/oarepo_ui/util";
import {
  Button,
  Dropdown,
  Form,
  Icon,
  List,
  Message,
  Radio,
} from "mbdb-semantic-ui-react";
import {
  CHEMICAL_ENVIRONMENTS_PATH,
  CONCENTRATION_UNITS,
  ENTITIES_OF_INTEREST_PATH,
  RESULTS_PATH,
} from "@js/mbdb/forms";
import { randomUUID } from "@js/mbdb/forms/building-blocks/randomUUID";
import { EditModal } from "@js/mbdb/forms/building-blocks/EditModal";
import {
  DATA_ANALYSIS_PATH,
  MEASUREMENTS_PATH,
  MEASUREMENT_CONTAINERS,
  METHOD_PATH,
} from "./constants";
import {
  buildImport,
  containerDefault,
  ledOptions,
  missingChoices,
  rawDataUrl,
} from "./rawData";

const W = 560;
const H = 260;
const PAD = { l: 52, r: 12, t: 12, b: 34 };
const sx = (v, a, b) => PAD.l + ((v - a) / (b - a || 1)) * (W - PAD.l - PAD.r);
const sy = (v, a, b) =>
  H - PAD.b - ((v - a) / (b - a || 1)) * (H - PAD.t - PAD.b);
const FIGURE = { margin: 0, flex: "1 1 360px", minWidth: 0 };
const fmt = (v) => Number(v.toPrecision(3)).toLocaleString("en-US");

// Normalized fluorescence over time, one line per capillary of the first run;
// darker = more ligand. The F cold / F hot windows are shaded.
export const TracesChart = ({ traces }) => {
  const caps = traces?.capillaries ?? [];
  const pts = caps.flatMap((c) => c.points);
  if (!pts.length) return null;
  const [x0, x1] = [
    Math.min(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[0])),
  ];
  const [y0, y1] = [
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[1])),
  ];
  const logs = caps.map((c) => Math.log10(c.concentration || 1));
  const [l0, l1] = [Math.min(...logs), Math.max(...logs)];
  const w = traces.f_cold_and_hot;
  const band = (a, b, fill) => (
    <rect
      x={sx(a, x0, x1)}
      y={PAD.t}
      width={sx(b, x0, x1) - sx(a, x0, x1)}
      height={H - PAD.t - PAD.b}
      fill={fill}
    />
  );
  return (
    <figure className="mbdb-raw-chart" style={FIGURE}>
      <figcaption>MST traces · {traces.series}, first replicate</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Normalized fluorescence over time per capillary"
      >
        {w && band(w.f_cold_start, w.f_cold_end, "rgba(11,94,134,0.10)")}
        {w && band(w.f_hot_start, w.f_hot_end, "rgba(194,65,12,0.12)")}
        {[y0, (y0 + y1) / 2, y1].map((v) => (
          <text
            key={v}
            x={PAD.l - 6}
            y={sy(v, y0, y1)}
            fontSize="11"
            textAnchor="end"
            dominantBaseline="middle"
          >
            {v.toFixed(2)}
          </text>
        ))}
        {[x0, 0, x1].map((v) => (
          <text
            key={v}
            x={sx(v, x0, x1)}
            y={H - 16}
            fontSize="11"
            textAnchor="middle"
          >
            {Math.round(v)}
          </text>
        ))}
        {caps.map((c, i) => {
          const k = (logs[i] - l0) / (l1 - l0 || 1);
          return (
            <polyline
              key={c.position}
              fill="none"
              strokeWidth="1.2"
              stroke={`hsl(200 ${55 + 25 * k}% ${78 - 52 * k}%)`}
              points={c.points
                .map(
                  ([x, y]) =>
                    `${sx(x, x0, x1).toFixed(1)},${sy(y, y0, y1).toFixed(1)}`
                )
                .join(" ")}
            />
          );
        })}
        <text x={W / 2} y={H - 2} fontSize="11" textAnchor="middle">
          Time (s)
        </text>
      </svg>
    </figure>
  );
};
TracesChart.propTypes = { traces: PropTypes.object };

// Fnorm (F hot ÷ F cold × 1000) per ligand concentration, mean ± SD of the
// replicates, log x; hollow = outlier excluded from the fit; dashed = Kd.
export const DoseResponseChart = ({ analysis, unit }) => {
  const pts = analysis?.dose_response ?? [];
  if (!pts.length) return null;
  const xs = pts.map((p) => Math.log10(p.concentration));
  const [x0, x1] = [Math.floor(Math.min(...xs)), Math.ceil(Math.max(...xs))];
  const [y0, y1] = [
    Math.min(...pts.map((p) => p.fnorm - p.sd)) - 1,
    Math.max(...pts.map((p) => p.fnorm + p.sd)) + 1,
  ];
  const kd = analysis.kd?.value;
  const decades = Array.from({ length: x1 - x0 + 1 }, (_, i) => x0 + i);
  return (
    <figure className="mbdb-raw-chart" style={FIGURE}>
      <figcaption>
        Dose-response · {analysis.key} · Kd {fmt(kd)}
        {analysis.kd?.error != null && ` ± ${fmt(analysis.kd.error)}`} nM
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Fnorm against ligand concentration, log scale"
      >
        {[y0 + 1, (y0 + y1) / 2, y1 - 1].map((v) => (
          <text
            key={v}
            x={PAD.l - 6}
            y={sy(v, y0, y1)}
            fontSize="11"
            textAnchor="end"
            dominantBaseline="middle"
          >
            {v.toFixed(0)}
          </text>
        ))}
        {decades.map((d) => (
          <text
            key={d}
            x={sx(d, x0, x1)}
            y={H - 16}
            fontSize="11"
            textAnchor="middle"
          >
            {fmt(10 ** d)}
          </text>
        ))}
        {kd > 0 && Math.log10(kd) >= x0 && Math.log10(kd) <= x1 && (
          <line
            x1={sx(Math.log10(kd), x0, x1)}
            x2={sx(Math.log10(kd), x0, x1)}
            y1={PAD.t}
            y2={H - PAD.b}
            stroke="#c2410c"
            strokeDasharray="4 3"
          />
        )}
        {pts.map((p) => {
          const cx = sx(Math.log10(p.concentration), x0, x1);
          return (
            <g key={p.concentration}>
              <line
                x1={cx}
                x2={cx}
                y1={sy(p.fnorm - p.sd, y0, y1)}
                y2={sy(p.fnorm + p.sd, y0, y1)}
                stroke="#0b5e86"
              />
              <circle
                cx={cx}
                cy={sy(p.fnorm, y0, y1)}
                r="4"
                stroke="#0b5e86"
                strokeWidth="1.5"
                fill={p.outlier ? "#fff" : "#0b5e86"}
              />
            </g>
          );
        })}
        <text x={W / 2} y={H - 2} fontSize="11" textAnchor="middle">
          Ligand ({unit}, log scale)
        </text>
      </svg>
    </figure>
  );
};
DoseResponseChart.propTypes = {
  analysis: PropTypes.object,
  unit: PropTypes.string,
};

const refOptions = (items) =>
  (items ?? [])
    .filter((it) => it?.id)
    .map((it) => ({ key: it.id, value: it.id, text: it.name || it.id }));

const Pick = ({ id, label, options, value, onChange, help }) => (
  <Form.Field required>
    <label htmlFor={id}>{label}</label>
    <Dropdown
      id={id}
      selection
      search
      fluid
      placeholder="Choose…"
      options={options}
      value={value ?? ""}
      onChange={(e, { value: v }) => onChange(v)}
      noResultsMessage="Add it in its own section first"
    />
    {help && <small>{help}</small>}
  </Form.Field>
);
Pick.propTypes = {
  id: PropTypes.string.isRequired,
  label: PropTypes.node.isRequired,
  options: PropTypes.array.isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  help: PropTypes.node,
};

const toChoiceOptions = (list) =>
  list.map((v) => ({ key: v, value: v, text: v }));

export const RawDataImport = () => {
  const { values, setFieldValue } = useFormikContext();
  const draftId = useSelector((state) => state.deposit?.record?.id);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [choices, setChoices] = useState({});
  const [replace, setReplace] = useState(true);
  const [applied, setApplied] = useState(null);

  const entities = getIn(values, ENTITIES_OF_INTEREST_PATH);
  const environments = getIn(values, CHEMICAL_ENVIRONMENTS_PATH);
  const results = getIn(values, RESULTS_PATH);
  const existing = {
    measurements: getIn(values, MEASUREMENTS_PATH),
    data_analysis: getIn(values, DATA_ANALYSIS_PATH),
  };
  const byId = (items, id) => (items ?? []).find((it) => it?.id === id);
  const set = (key) => (v) => setChoices((c) => ({ ...c, [key]: v }));

  const load = async () => {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const { data } = await httpApplicationJson.get(rawDataUrl(draftId));
      const leds = ledOptions(data.settings?.excitation_type);
      setProposal(data);
      setChoices((c) => ({
        unit: data.concentration_unit,
        container: containerDefault(data.settings?.capillary_type),
        ledColor: leds.length === 1 ? leds[0] : undefined,
        ...c,
      }));
    } catch (e) {
      setError(e?.response?.data?.message ?? "The files could not be read.");
    } finally {
      setLoading(false);
    }
  };

  const resolved = {
    ...choices,
    target: byId(entities, choices.target),
    ligand: byId(entities, choices.ligand),
    chemicalEnvironment: byId(environments, choices.chemicalEnvironment),
    results: Object.fromEntries(
      Object.entries(choices.results ?? {}).map(([k, id]) => [
        k,
        byId(results, id),
      ])
    ),
  };
  const missing = proposal ? missingChoices(resolved) : [];

  const apply = () => {
    const out = buildImport(proposal, resolved, randomUUID, existing, replace);
    Object.entries(out.settings).forEach(([k, v]) =>
      setFieldValue(`${METHOD_PATH}.${k}`, v)
    );
    setFieldValue(MEASUREMENTS_PATH, out.measurements);
    setFieldValue(
      DATA_ANALYSIS_PATH,
      out.data_analysis.length ? out.data_analysis : undefined
    );
    setApplied(out.measurements.length);
    setOpen(false);
  };

  const s = proposal?.settings ?? {};
  const count = proposal?.measurements?.length ?? 0;
  return (
    <>
      <Message info className="mbdb-raw-import">
        <Message.Header>Fill from instrument files</Message.Header>
        <p>
          Fill every capillary, replicate and data analysis from the uploaded
          NanoTemper exports (…MSTTraceRawData.xlsx, plus the
          …CompareResultsRawData.xlsx or the …FullReport.pdf).
        </p>
        <Button type="button" primary onClick={load} disabled={!draftId}>
          <Icon name="file excel outline" />
          Read uploaded files
        </Button>
        {!draftId && <small> Save the draft and upload files first.</small>}
        {applied != null && (
          <p role="status">
            Added {applied} measurements. Check them in Measurements and Data
            analysis, then save the draft.
          </p>
        )}
      </Message>
      <EditModal
        header="Fill measurements from instrument files"
        open={open}
        onCancel={() => setOpen(false)}
        // with choices missing the button only names them; the modal stays open
        onDone={
          proposal ? (missing.length ? () => {} : apply) : () => setOpen(false)
        }
        doneLabel={
          proposal
            ? missing.length
              ? `Choose the ${missing.join(", ")}`
              : `Add ${count} measurements`
            : "Close"
        }
      >
        {loading && <Message>Reading the files…</Message>}
        {error && <Message negative>{error}</Message>}
        {proposal && !loading && (
          <>
            <p>
              Read {proposal.files.length} files: {count} measurements in{" "}
              {proposal.analyses.length} data analyses. Excitation power{" "}
              {s.excitation_led_power ?? "?"} %, IR laser{" "}
              {s.ir_mst_laser_power ?? "?"} % ({s.mst_power_label ?? "?"}),
              temperature{" "}
              {s.temperature
                ? `${s.temperature.value} ${s.temperature.unit}`
                : "not in the files"}
              .
            </p>
            {proposal.warnings.length > 0 && (
              <Message warning>
                <Message.Header>Check before adding</Message.Header>
                <List bulleted items={proposal.warnings} />
              </Message>
            )}
            <div
              className="mbdb-raw-charts"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "1em",
                marginBottom: "1em",
              }}
            >
              <TracesChart traces={proposal.traces} />
              {proposal.analyses.map((a) => (
                <DoseResponseChart
                  key={a.key}
                  analysis={a}
                  unit={choices.unit}
                />
              ))}
            </div>
            <Form.Group widths="equal">
              <Pick
                id="raw-target"
                label={`“${proposal.labels.target.join(", ")}” in the files is`}
                options={refOptions(entities)}
                value={choices.target}
                onChange={set("target")}
              />
              <Pick
                id="raw-ligand"
                label={`“${proposal.labels.ligand.join(", ")}” in the files is`}
                options={refOptions(entities)}
                value={choices.ligand}
                onChange={set("ligand")}
              />
            </Form.Group>
            <Form.Group widths="equal">
              <Pick
                id="raw-environment"
                label="Chemical environment"
                options={refOptions(environments)}
                value={choices.chemicalEnvironment}
                onChange={set("chemicalEnvironment")}
              />
              <Pick
                id="raw-container"
                label="Measurement container"
                help={`Files say: ${s.capillary_type ?? "nothing"}`}
                options={toChoiceOptions(MEASUREMENT_CONTAINERS)}
                value={choices.container}
                onChange={set("container")}
              />
            </Form.Group>
            <Form.Group widths="equal">
              <Pick
                id="raw-led"
                label="Excitation LED color"
                help={`Files say: ${s.excitation_type ?? "nothing"}`}
                options={toChoiceOptions(ledOptions(s.excitation_type))}
                value={choices.ledColor}
                onChange={set("ledColor")}
              />
              <Pick
                id="raw-unit"
                label="Concentrations in the files are in"
                help="The exports do not say; MO.Control's default is nM."
                options={toChoiceOptions(CONCENTRATION_UNITS)}
                value={choices.unit}
                onChange={set("unit")}
              />
            </Form.Group>
            {proposal.analyses.map((a) => (
              <Form.Field key={a.key}>
                <label htmlFor={`raw-result-${a.key}`}>
                  Result of {a.key} (Kd {fmt(a.kd.value)} nM)
                </label>
                <Dropdown
                  id={`raw-result-${a.key}`}
                  selection
                  clearable
                  fluid
                  placeholder="Link later"
                  options={refOptions(results)}
                  value={choices.results?.[a.key] ?? ""}
                  onChange={(e, { value: v }) =>
                    setChoices((c) => ({
                      ...c,
                      results: { ...c.results, [a.key]: v || undefined },
                    }))
                  }
                />
              </Form.Field>
            ))}
            {(existing.measurements?.length ?? 0) > 0 && (
              <Form.Field>
                <Radio
                  label={`Replace the ${existing.measurements.length} existing measurements and their data analyses`}
                  checked={replace}
                  onChange={() => setReplace(true)}
                />
                <Radio
                  label="Add to them"
                  checked={!replace}
                  onChange={() => setReplace(false)}
                />
              </Form.Field>
            )}
          </>
        )}
      </EditModal>
    </>
  );
};
