import PropTypes from "prop-types";
import {
  MAP_CONTROL_KEYS,
  MAP_CONTROL_PLACEMENTS,
  MAP_CONTROL_PLACEMENT_LABELS,
  builtInMapLayerControl,
  groupMapControlsByCorner,
  isMapControlPlacement,
  mapControlsPropType,
  resolveMapControls,
} from "components/map/mapControls";

describe("builtInMapLayerControl", () => {
  test.each([
    ["ticked", { layerControl: true }, true],
    ["unticked", { layerControl: false }, false],
    ["saved without the checkbox", { baseMap: "x" }, true],
    ["with no args at all", undefined, true],
  ])("a built-in map %s shows its layers list: %s", (_, args, expected) => {
    expect(builtInMapLayerControl(args)).toBe(expected);
  });
});

describe("resolveMapControls", () => {
  test.each([
    ["true", true, "bottom-right"],
    ["false", false, "hidden"],
    ["undefined", undefined, "hidden"],
  ])(
    "with nothing saved, layerControl %s places the layers list as it always was",
    (_, layerControl, layers) => {
      expect(resolveMapControls({ layerControl })).toStrictEqual({
        layers,
        legend: "bottom-left",
      });
    },
  );

  test("called with no arguments resolves to the defaults", () => {
    expect(resolveMapControls()).toStrictEqual({
      layers: "hidden",
      legend: "bottom-left",
    });
  });

  test("the plugin's mapControls overrides the defaults", () => {
    expect(
      resolveMapControls({
        pluginDefaults: { legend: "top-right", layers: "top-left" },
        layerControl: false,
      }),
    ).toStrictEqual({ layers: "top-left", legend: "top-right" });
  });

  test("dashboard metadata overrides the plugin and the defaults", () => {
    expect(
      resolveMapControls({
        metadata: { legend: "hidden", layers: "bottom-left" },
        pluginDefaults: { legend: "top-right", layers: "top-left" },
        layerControl: true,
      }),
    ).toStrictEqual({ layers: "bottom-left", legend: "hidden" });
  });

  test("each control resolves on its own", () => {
    expect(
      resolveMapControls({
        metadata: { legend: "top-left" },
        pluginDefaults: { layers: "top-right" },
      }),
    ).toStrictEqual({ layers: "top-right", legend: "top-left" });
  });

  test("Hidden in the metadata hides a control the plugin would show", () => {
    expect(
      resolveMapControls({
        metadata: { layers: "hidden" },
        layerControl: true,
      }).layers,
    ).toBe("hidden");
  });

  test("an unknown value falls through to the next source", () => {
    expect(
      resolveMapControls({
        metadata: { legend: "top-center", layers: "Top Right" },
        pluginDefaults: { legend: "top-right", layers: 3 },
        layerControl: true,
      }),
    ).toStrictEqual({ layers: "bottom-right", legend: "top-right" });
  });

  test.each([
    ["null", null],
    ["a string", "top-left"],
    ["an array", ["top-left"]],
  ])("malformed mapControls (%s) is ignored", (_, value) => {
    expect(
      resolveMapControls({
        metadata: value,
        pluginDefaults: value,
        layerControl: true,
      }),
    ).toStrictEqual({ layers: "bottom-right", legend: "bottom-left" });
  });

  test("keys for controls this version does not have are left out", () => {
    expect(
      resolveMapControls({ metadata: { compass: "top-left" } }),
    ).toStrictEqual({ layers: "hidden", legend: "bottom-left" });
  });
});

describe("groupMapControlsByCorner", () => {
  test("every corner is present, hidden controls in none", () => {
    expect(
      groupMapControlsByCorner({ layers: "hidden", legend: "top-right" }),
    ).toStrictEqual({
      "top-left": [],
      "top-right": ["legend"],
      "bottom-left": [],
      "bottom-right": [],
    });
  });

  test("controls sharing a corner keep the registry's stacking order", () => {
    // Given in the reverse of the registry order, to show the order is not
    // the object's.
    expect(
      groupMapControlsByCorner({ legend: "top-left", layers: "top-left" })[
        "top-left"
      ],
    ).toStrictEqual(MAP_CONTROL_KEYS);
  });

  test("unknown placements and missing input place nothing", () => {
    const empty = {
      "top-left": [],
      "top-right": [],
      "bottom-left": [],
      "bottom-right": [],
    };
    expect(groupMapControlsByCorner({ legend: "middle" })).toStrictEqual(empty);
    expect(groupMapControlsByCorner(undefined)).toStrictEqual(empty);
  });
});

describe("placements", () => {
  test("every placement has an editor label", () => {
    expect(Object.keys(MAP_CONTROL_PLACEMENT_LABELS).sort()).toStrictEqual(
      [...MAP_CONTROL_PLACEMENTS].sort(),
    );
  });

  test.each([
    ["top-left", true],
    ["hidden", true],
    ["center", false],
    [undefined, false],
  ])("isMapControlPlacement(%s) is %s", (value, expected) => {
    expect(isMapControlPlacement(value)).toBe(expected);
  });

  test("the prop type accepts placements and rejects anything else", () => {
    const check = (value) => {
      const spy = jest.spyOn(console, "error").mockImplementation(() => {});
      PropTypes.resetWarningCache();
      PropTypes.checkPropTypes(
        { mapControls: mapControlsPropType },
        { mapControls: value },
        "prop",
        "Test",
      );
      const warned = spy.mock.calls.length > 0;
      spy.mockRestore();
      return warned;
    };
    expect(check({ legend: "top-left", layers: "hidden" })).toBe(false);
    expect(check({ legend: "middle" })).toBe(true);
  });
});
