import get from "lodash/get";
import set from "lodash/set";
import { DATA_ANALYSIS_PATH } from "./constants";

const filled = (value) =>
  Array.isArray(value) ? value.length > 0 : Boolean(value);

// `required`: the required fields, from the server's file schema
// (form config file_required_fields)
export const isComplete = (metadata, required) =>
  required.every((f) => filled(metadata?.[f])) &&
  (metadata?.processing_steps ?? []).every(
    (step) => step?.name?.trim() && step?.description?.trim()
  );

// what is sent to the server: it rejects an empty list of steps
export const toPayload = ({ processing_steps: steps, ...metadata }) =>
  steps?.length > 0 ? { ...metadata, processing_steps: steps } : metadata;

// marshmallow's [{ field, messages }] as a Formik errors object
export const toFormikErrors = (errors) =>
  (errors ?? []).reduce(
    (acc, { field, messages }) => set(acc, field, messages.join(" ")),
    {}
  );

const field = (label, help) => ({ label, help });

// File metadata is not part of the record, so the record's ui_model has no
// labels for it. Processing steps are the same type as in data analysis.
// `required` (the server's required fields) marks the fields with a star.
export const fileUiModel = (recordUiModel, required) => {
  const fields = {
    creation_date: field(
      "Creation date",
      "The date when the file was created (e.g. the measurement date)"
    ),
    originates_from: field("Originates from", "What is the source of the file"),
    context: field(
      "Context",
      "The context the file should be understood within (e.g. raw measurement data)"
    ),
    content_type: field(
      "Content type",
      "Type of the file content in terms of how it can be read (text, binary, etc.)"
    ),
    description: field(
      "Description",
      "Short description of what the file contains"
    ),
    recommended_software: field(
      "Recommended software",
      "The name of the software recommended for opening and working with the file"
    ),
    processing_steps: {
      // spread first: this list has its own label and help
      ...get(
        recordUiModel,
        `children.${DATA_ANALYSIS_PATH.replace(
          /\./g,
          ".children."
        )}.child.children.data_processing`
      ),
      ...field(
        "Processing steps",
        "List of the processing steps performed on the file before it was deposited (e.g. exported to xlsx)"
      ),
    },
  };
  for (const [name, node] of Object.entries(fields))
    node.required = required.includes(name);
  return { children: { metadata: { children: fields } } };
};

// What the add-file form can fill in itself from a chosen file, so the depositor
// only checks it: NanoTemper (MO.Control / MO.Affinity) exports by their names,
// text or binary by the extension, the creation date from the file's own
// content (an xlsx is a zip whose entries carry their write time; a PDF has
// /CreationDate). Fields it cannot tell stay empty.
const NANOTEMPER = [
  [/MSTTraces?RawData\.xlsx$/i, "Raw measurement data", "MST traces"],
  [/CapillaryScanRawData\.xlsx$/i, "Raw measurement data", "Capillary scan"],
  [/CapillaryShapeRawData\.xlsx$/i, "Raw measurement data", "Capillary shape"],
  [
    /CompareResultsRawData\.xlsx$/i,
    "Derived measurement data",
    "Dose-response and Kd fit",
  ],
  [/Report\.pdf$/i, "Derived measurement data", "Analysis report"],
];
// the instrument's own project file, as MO.Control saves it
const MO_CONTROL_PROJECT = /\.ntp$/i;
const TEXT_FILE = /\.(csv|tsv|txt|dat|json|xml|md)$/i;
const MAX_PDF_BYTES = 50 * 1024 * 1024;

const isoDate = (y, m, d) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// the DOS date of a zip's first entry (local file header bytes 12-13)
export const zipEntryDate = (bytes) => {
  const v = new DataView(bytes);
  if (v.byteLength < 14 || v.getUint32(0, true) !== 0x04034b50)
    return undefined;
  const dos = v.getUint16(12, true);
  const [y, m, d] = [1980 + (dos >> 9), (dos >> 5) & 15, dos & 31];
  return m >= 1 && m <= 12 && d >= 1 ? isoDate(y, m, d) : undefined;
};

export const pdfCreationDate = (text) => {
  const m = /\/CreationDate\s*\(D:(\d{4})(\d{2})(\d{2})/.exec(text);
  return m ? isoDate(m[1], m[2], m[3]) : undefined;
};

const readCreationDate = async (file) => {
  try {
    if (/\.xlsx$/i.test(file.name))
      return zipEntryDate(await file.slice(0, 30).arrayBuffer());
    if (/\.pdf$/i.test(file.name) && file.size <= MAX_PDF_BYTES)
      return pdfCreationDate(await file.text());
  } catch {
    // an unreadable file just leaves the date to the depositor
  }
  return undefined;
};

export const guessFileMetadata = async (file) => {
  const [, context, description] =
    NANOTEMPER.find(([pattern]) => pattern.test(file.name)) ?? [];
  const guess = {
    content_type: TEXT_FILE.test(file.name) ? "Text" : "Binary",
    creation_date: await readCreationDate(file),
    ...(context && {
      context,
      originates_from: "Instrument software",
      recommended_software: "MO.Affinity Analysis",
      description: `${description}, exported from MO.Affinity Analysis`,
    }),
    ...(MO_CONTROL_PROJECT.test(file.name) && {
      context: "Raw measurement data",
      originates_from: "Instrument software",
      recommended_software: "MO.Control",
      description:
        "MST project (all runs and capillaries), saved by MO.Control",
    }),
  };
  return Object.fromEntries(
    Object.entries(guess).filter(([, value]) => value !== undefined)
  );
};
