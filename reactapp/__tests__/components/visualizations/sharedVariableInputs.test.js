import {
  collectVariableInputArgs,
  findConflictingName,
  publishedNames,
} from "components/visualizations/sharedVariableInputs";

const input = (args) => ({
  source: "Variable Input",
  args_string: JSON.stringify(args),
});
const mapWithPopup = (gridItems) => ({
  source: "Map",
  args_string: JSON.stringify({ layers: [{}, { popupConfig: { gridItems } }] }),
});
const text = (name) => ({
  variable_name: name,
  variable_options_source: "text",
});
const range = ({
  name = "Dates",
  start = "Start",
  end = "End",
  format = "MM/dd/yyyy",
} = {}) => ({
  variable_name: name,
  variable_options_source: "date-range",
  "variable_options_source.metadata": {
    format,
    startDateVariable: start,
    endDateVariable: end,
  },
});
const slider = (metadata) => ({
  variable_name: "Hour",
  variable_options_source: "slider",
  "variable_options_source.metadata": {
    dataType: "Number",
    outputFormat: "{{n}}",
    ...metadata,
  },
});

test("collectVariableInputArgs finds inputs in popup layouts at any depth", () => {
  const found = collectVariableInputArgs([
    input(text("A")),
    { source: "Text", args_string: "{}" },
    { source: "Map", args_string: "not json" },
    { source: "Map", args_string: "{}" },
    mapWithPopup([input(text("B")), mapWithPopup([input(text("C"))])]),
  ]);

  expect(found.map((args) => args.variable_name)).toEqual(["A", "B", "C"]);
  expect(collectVariableInputArgs(undefined)).toEqual([]);
});

test("publishedNames includes a date range's start and end", () => {
  expect([...publishedNames([text("A"), range()])]).toEqual([
    "A",
    "Dates",
    "Start",
    "End",
  ]);
});

describe("findConflictingName", () => {
  test.each([
    ["the same type", text("A"), text("A")],
    ["another name", text("A"), slider()],
    ["the same date range", range(), range()],
    [
      "a slider with another start",
      slider({ max: 5, initialValue: 1 }),
      slider({ max: 5, initialValue: 4, rangeMode: false }),
    ],
  ])("allows %s", (_, args, other) => {
    expect(findConflictingName(args, {}, [other])).toBeUndefined();
  });

  test.each([
    ["another type", text("Dates"), range(), "Dates"],
    ["another date format", range({ format: "yyyy" }), range(), "Dates"],
    ["other start and end names", range({ start: "From" }), range(), "Dates"],
    ["only the start name in common", text("Start"), range(), "Start"],
    [
      "two date ranges with only the ends in common",
      range({ name: "Other" }),
      range(),
      "Start",
    ],
    [
      "a slider with other steps",
      slider({ step: 5 }),
      slider({ step: 1 }),
      "Hour",
    ],
    [
      "a slider with another output",
      slider({ rangeMode: true }),
      slider(),
      "Hour",
    ],
  ])("refuses %s", (_, args, other, name) => {
    expect(findConflictingName(args, {}, [other])).toBe(name);
  });

  test("leaves alone a conflict the input was saved with", () => {
    const saved = { ...text("Dates"), initial_value: "old" };
    const edited = { ...text("Dates"), initial_value: "new" };

    expect(findConflictingName(edited, saved, [range()])).toBeUndefined();
  });

  test("renames a copied date range that keeps the original's start and end", () => {
    const copy = range({ name: "Dates_1" });

    expect(
      findConflictingName(range({ name: "Other" }), copy, [range()]),
    ).toBeUndefined();
  });

  test("refuses to change only one of two inputs that share a name", () => {
    expect(
      findConflictingName(range({ format: "yyyy" }), range(), [range()]),
    ).toBe("Dates");
  });
});
