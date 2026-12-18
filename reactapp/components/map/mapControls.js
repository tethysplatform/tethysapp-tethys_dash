import PropTypes from "prop-types";

// Where a map control can sit: one of the map's four corners, or nowhere.
export const MAP_CONTROL_CORNERS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];
export const MAP_CONTROL_HIDDEN = "hidden";
export const MAP_CONTROL_PLACEMENTS = [
  ...MAP_CONTROL_CORNERS,
  MAP_CONTROL_HIDDEN,
];

// What the editor calls each placement.
export const MAP_CONTROL_PLACEMENT_LABELS = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  hidden: "Hidden",
};

/**
 * The controls a map can place, in stacking order: controls sharing a corner
 * are drawn in this order, the first one nearest the corner. A new control
 * whose default is a fixed corner is one entry here; one whose default depends
 * on the map, as the layers list's does on `layerControl`, also needs that
 * input passed to resolveMapControls by its callers.
 *
 * `defaultPlacement` is where a control sits when neither the dashboard nor
 * the plugin says, and reproduces where it sat before placement could be
 * chosen: the layers list bottom right when the map's legacy `layerControl`
 * asked for one, the legend bottom left.
 */
export const MAP_CONTROLS = [
  {
    key: "layers",
    label: "Layers",
    defaultPlacement: ({ layerControl }) =>
      layerControl ? "bottom-right" : MAP_CONTROL_HIDDEN,
  },
  {
    key: "legend",
    label: "Legend",
    defaultPlacement: () => "bottom-left",
  },
];

export const MAP_CONTROL_KEYS = MAP_CONTROLS.map((control) => control.key);

/**
 * A built-in map's legacy `layerControl`, from its args. Every map saved while
 * the editor had a Layer Control checkbox carries it, true unless unticked;
 * one made since has none, and gets what the checkbox defaulted to: the layers
 * list shown. The map and the editor's Map Controls section both read it here,
 * so a choice is always measured against what the map draws.
 */
export function builtInMapLayerControl(args) {
  return args?.layerControl ?? true;
}

/** Whether `value` is a placement this version knows. */
export function isMapControlPlacement(value) {
  return MAP_CONTROL_PLACEMENTS.includes(value);
}

/** `value` when it is a plain object, else an empty one. */
export function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

/**
 * Resolve where each map control sits: `{ layers: "bottom-right", legend:
 * "hidden", ... }`, one entry per control in `MAP_CONTROLS`.
 *
 * Each control takes the first placement it finds in the grid item's
 * dashboard-authored `mapControls` metadata, then the plugin's returned
 * `mapControls`, then its default -- so a plugin's value is a default the
 * dashboard can override, the same rule plotly's `toggle_subplots` follows.
 * A value this version does not know (a typo in hand-edited JSON, or a
 * placement from a newer version) is skipped rather than trusted, so it falls
 * through to the next source instead of hiding the control.
 *
 * @param {object} options
 * @param {object} [options.metadata] the grid item's `mapControls` metadata.
 * @param {object} [options.pluginDefaults] the plugin's returned `mapControls`.
 * @param {*} [options.layerControl] the map's legacy `layerControl` value.
 * @returns {object} a placement for every control.
 */
export function resolveMapControls({
  metadata,
  pluginDefaults,
  layerControl,
} = {}) {
  const sources = [asObject(metadata), asObject(pluginDefaults)];
  return Object.fromEntries(
    MAP_CONTROLS.map(({ key, defaultPlacement }) => {
      const found = sources
        .map((source) => source[key])
        .find(isMapControlPlacement);
      return [key, found ?? defaultPlacement({ layerControl })];
    }),
  );
}

/**
 * The controls in each corner, in stacking order:
 * `{ "top-left": [], "top-right": ["legend"], ... }`. Every corner is present;
 * hidden controls appear in none.
 *
 * @param {object} placements a `resolveMapControls` result.
 */
export function groupMapControlsByCorner(placements) {
  const groups = Object.fromEntries(
    MAP_CONTROL_CORNERS.map((corner) => [corner, []]),
  );
  MAP_CONTROL_KEYS.forEach((key) => {
    const placement = placements?.[key];
    if (MAP_CONTROL_CORNERS.includes(placement)) groups[placement].push(key);
  });
  return groups;
}

export const mapControlsPropType = PropTypes.objectOf(
  PropTypes.oneOf(MAP_CONTROL_PLACEMENTS),
);
