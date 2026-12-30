/**
 * Variable Inputs that share a name.
 *
 * Several Variable Inputs may publish the same variable: one on each of two
 * tabs, or one in each layer's popup. They share its value, so they must agree
 * on what that value is -- see `settingsKey`.
 */
import { parseGridItemArgs } from "components/map/viewGroup";

/** Every variable a Variable Input publishes: its own, and a date range's ends. */
export function getAllVariableInputNames(args) {
  let variableInputs = {};
  variableInputs.default = args.variable_name;

  const variableMetadata = args["variable_options_source.metadata"];
  if (variableMetadata) {
    const metadataVariables = Object.entries(variableMetadata).filter(
      ([key, _]) => key.toLowerCase().includes("variable"),
    );
    for (const [key, value] of metadataVariables) {
      variableInputs[key] = value;
    }
  }

  return variableInputs;
}

/**
 * The args of every built-in Variable Input among grid items, those in map
 * layers' popup layouts included, at any depth.
 */
export function collectVariableInputArgs(gridItems, found = []) {
  for (const gridItem of gridItems ?? []) {
    const args = parseGridItemArgs(gridItem.args_string) ?? {};
    if (gridItem.source === "Variable Input") {
      found.push(args);
    } else if (gridItem.source === "Map" && Array.isArray(args.layers)) {
      for (const layer of args.layers) {
        collectVariableInputArgs(layer?.popupConfig?.gridItems, found);
      }
    }
  }
  return found;
}

/** The names a list of Variable Inputs' args publish. */
export function publishedNames(argsList) {
  return new Set(
    argsList.flatMap((args) => Object.values(getAllVariableInputNames(args))),
  );
}

// The metadata inputs that share a name must agree on, by input type: how a
// date is written, and a slider's steps, of which the dashboard keeps one list
// per variable (an image sequence loads its images from it). The rest, such as
// a dropdown's choices or a slider's starting step, may differ.
const VALUE_METADATA = {
  date: ["format"],
  "date-range": ["format"],
  slider: [
    "dataType",
    "rangeMode",
    "outputFormat",
    "min",
    "max",
    "step",
    "dateTimeDelta",
    "values",
    "alignSteps",
    "alignOffset",
  ],
};

/**
 * What Variable Inputs must have in common to share a name: their type, the
 * metadata above, and every name they publish.
 */
function settingsKey(args) {
  const source = args.variable_options_source;
  const metadata = args["variable_options_source.metadata"] ?? {};
  return JSON.stringify([
    source,
    Object.entries(getAllVariableInputNames(args)).sort(),
    (VALUE_METADATA[source] ?? []).map((key) => String(metadata[key] || "")),
  ]);
}

/**
 * The first name `args` would publish that one of `others` publishes with
 * different settings, or undefined. A conflict the input already had in
 * `savedArgs` is let stand -- an import, an older dashboard, or a copied date
 * range, which keeps the original's start and end names -- so its other
 * settings can still be edited.
 */
export function findConflictingName(args, savedArgs, others) {
  const key = settingsKey(args);
  const savedKey = settingsKey(savedArgs);
  const savedNames = publishedNames([savedArgs]);
  return Object.values(getAllVariableInputNames(args)).find((name) =>
    others.some((other) => {
      const otherKey = settingsKey(other);
      const alreadyConflicts = savedNames.has(name) && savedKey !== otherKey;
      return (
        otherKey !== key &&
        !alreadyConflicts &&
        publishedNames([other]).has(name)
      );
    }),
  );
}
