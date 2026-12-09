import {
  fileUiModel,
  guessFileMetadata,
  pdfCreationDate,
  zipEntryDate,
  isComplete,
  toFormikErrors,
  toPayload,
} from "./fileMetadata";

it("needs every required field", () => {
  const metadata = {
    creation_date: "2026-01-01",
    originates_from: "User",
    context: "Raw measurement data",
    content_type: "Text",
    processing_steps: [{ name: "export", description: "to xlsx" }],
  };
  const required = [
    "creation_date",
    "originates_from",
    "context",
    "content_type",
  ];
  expect(isComplete(metadata, required)).toBe(true);
  expect(isComplete({ ...metadata, context: undefined }, required)).toBe(false);
  // processing steps are optional, but a step given needs name and description
  expect(isComplete({ ...metadata, processing_steps: [] }, required)).toBe(
    true
  );
  expect(isComplete({ ...metadata, processing_steps: [{}] }, required)).toBe(
    false
  );
  expect(isComplete({ context: "a" }, ["context"])).toBe(true);
  expect(isComplete(undefined, required)).toBe(false);
});

it("leaves out an empty list of steps", () => {
  expect(toPayload({ context: "a", processing_steps: [] })).toEqual({
    context: "a",
  });
  const steps = [{ name: "a", description: "b" }];
  expect(toPayload({ processing_steps: steps })).toEqual({
    processing_steps: steps,
  });
});

it("nests server errors", () => {
  expect(
    toFormikErrors([
      { field: "metadata.processing_steps.0.name", messages: ["a", "b"] },
    ])
  ).toEqual({ metadata: { processing_steps: [{ name: "a b" }] } });
  expect(toFormikErrors(undefined)).toEqual({});
});

it("takes processing step labels from data analysis", () => {
  const steps = { label: "Data processing", child: { children: { name: {} } } };
  const model = fileUiModel(
    {
      children: {
        metadata: {
          children: {
            method_specific_parameters: {
              children: {
                data_analysis: {
                  child: { children: { data_processing: steps } },
                },
              },
            },
          },
        },
      },
    },
    ["processing_steps"]
  );
  expect(model.children.metadata.children.processing_steps).toMatchObject({
    label: "Processing steps",
    required: true,
    child: steps.child,
  });
  expect(model.children.metadata.children.description.required).toBe(false);
});

// the first 14 bytes of a real MO.Affinity export (record 1, exported 2026-08-04)
const XLSX_HEAD = [
  0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0x75, 0x92, 0x04,
  0x5d,
];
const fileOf = (name, bytes) => {
  const f = new File([new Uint8Array(bytes)], name);
  // jsdom's File has no arrayBuffer/text
  f.slice = (a, b) => ({
    arrayBuffer: async () => new Uint8Array(bytes.slice(a, b)).buffer,
  });
  f.text = async () => String.fromCharCode(...bytes);
  return f;
};

describe("reading a file's creation date", () => {
  it("takes an xlsx's date from its zip header", () => {
    expect(zipEntryDate(new Uint8Array(XLSX_HEAD).buffer)).toBe("2026-08-04");
    expect(zipEntryDate(new Uint8Array([1, 2, 3]).buffer)).toBeUndefined();
  });
  it("takes a PDF's date from /CreationDate", () => {
    expect(
      pdfCreationDate("<< /CreationDate (D:20260804182830+02'00') >>")
    ).toBe("2026-08-04");
    expect(pdfCreationDate("%PDF-1.4")).toBeUndefined();
  });
});

describe("guessFileMetadata", () => {
  it("fills a NanoTemper export's required details", async () => {
    const guess = await guessFileMetadata(
      fileOf("Lys max_MSTTraceRawData.xlsx", XLSX_HEAD)
    );
    expect(guess).toEqual({
      content_type: "Binary",
      creation_date: "2026-08-04",
      context: "Raw measurement data",
      originates_from: "Instrument software",
      recommended_software: "MO.Affinity Analysis",
      description: "MST traces, exported from MO.Affinity Analysis",
    });
  });
  it("tells a fit result from raw data", async () => {
    const guess = await guessFileMetadata(
      fileOf("x_CompareResultsRawData.xlsx", XLSX_HEAD)
    );
    expect(guess.context).toBe("Derived measurement data");
  });
  it("fills an MO.Control project's details, all but its date", async () => {
    expect(
      await guessFileMetadata(fileOf("RNAP_EfTu2026.ntp", [0xbc]))
    ).toEqual({
      content_type: "Binary",
      context: "Raw measurement data",
      originates_from: "Instrument software",
      recommended_software: "MO.Control",
      description:
        "MST project (all runs and capillaries), saved by MO.Control",
    });
  });
  it("only guesses what it can tell about any other file", async () => {
    expect(await guessFileMetadata(fileOf("notes.csv", [65]))).toEqual({
      content_type: "Text",
    });
  });
});
