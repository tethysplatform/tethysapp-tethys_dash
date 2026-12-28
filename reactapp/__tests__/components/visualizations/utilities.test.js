/* eslint-disable no-template-curly-in-string */
// This file tests ${variable} substitution (including the feature.* scope);
// literal `${...}` strings appear throughout test names and assertions on
// purpose, so disable the missing-backtick lint at the file level.
import {
  dataRequestArgs,
  isDateArgType,
  getVisualization,
  getGridItem,
  updateObjectWithVariableInputs,
  getBaseMapLayer,
  findSelectOptionByValue,
  baseMapLayers,
  downloadJSONFile,
  checkForEmptyVariableInputs,
  findGatingVariableInputNames,
  findUnresolvedFeatureTokens,
  findUnresolvedVariableInputTokens,
  clearImageVizCache,
  getCachedImageViz,
  setCachedImageViz,
  buildImageVizCacheKey,
  argsContainPreset,
  IMAGE_VIZ_CACHE_LIMIT,
  toNumberOrEmpty,
  normalizeVariableInputValue,
  getPublishedVariableInputValues,
  getVariableInputDateFormat,
  buildPreloadedRequestKey,
  SECRET_ARG_TYPE,
  secretArgNames,
  secretArgsBySource,
  secretPlaceKey,
  pendingSecretArgs,
  storedSecretArgs,
  secretArgStatus,
  findReferencedVariableInputNames,
} from "components/visualizations/utilities";
import appAPI from "services/api/app";
import {
  buildPreloadedVisualizationKey,
  clearPreloadedVisualizations,
  setPreloadedVisualization,
  takePreloadedVisualization,
} from "components/visualizations/preloadedVisualizationCache";
import { server } from "__tests__/utilities/server";
import { rest } from "msw";
import { format } from "date-fns";
import { convertDatesToLocalISO, parseDate } from "components/inputs/dateUtils";

jest.mock("components/visualizations/Map", () => {
  const MockMapVisualization = () => <div>Map Mock</div>;
  MockMapVisualization.displayName = "MapVisualization"; // Set the display name to resolve the linting warning
  return MockMapVisualization;
});

// The image-viz cache is module-level state; reset it between tests so cached
// results from one test don't short-circuit the backend call another expects.
beforeEach(() => {
  clearImageVizCache();
});

test("getVisualization bad response", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: false,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("vizError");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    error: "Failed to retrieve data",
  });
});

test("getVisualization bad response with custom messaging", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: false,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "",
    itemData: {},
    visualizationRef,
    metadataString: JSON.stringify({
      customMessaging: {
        error: "custom error message",
      },
    }),
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("vizError");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    error: "custom error message",
  });
});

test("getVisualization bad type", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: {},
            viz_type: "some random type",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "sdfsd",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("vizWarning");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    warnings: ["some random type visualizations still need to be configured"],
  });
});

test("getVisualization plotly", async () => {
  const plotData = { data: {}, layout: {} };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "plotly",
            data: plotData,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "plotly",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("plotly");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    data: {},
    layout: {},
    config: undefined,
    toggle_subplots: undefined,
    subplot_toggle: undefined,
    min_plot_height: undefined,
    min_plot_width: undefined,
  });
});

test("getVisualization plotly passes through subplot toggle opt-in keys", async () => {
  // Regression: the plotly branch must forward the plugin-returned
  // top-level `toggle_subplots`, `subplot_toggle`, `min_plot_height` and
  // `min_plot_width` keys, not strip the response to data/layout/config.
  const plotData = {
    data: [],
    layout: {},
    toggle_subplots: true,
    subplot_toggle: { reflow: "vertical" },
    min_plot_height: 800,
    min_plot_width: 1200,
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({ success: true, viz_type: "plotly", data: plotData }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "plotly",
    itemData: {},
    visualizationRef: jest.fn(),
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    data: [],
    layout: {},
    config: undefined,
    toggle_subplots: true,
    subplot_toggle: { reflow: "vertical" },
    min_plot_height: 800,
    min_plot_width: 1200,
  });
});

test("getVisualization image", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "image",
            data: "some_path",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: { source: "some_source" },
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("image");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    source: "some_path",
    alt: "some_source",
    imageError: undefined,
  });
});

test("getVisualization image caches result, skips repeat request, refresh bypasses", async () => {
  let requestCount = 0;
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        requestCount += 1;
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "image",
            data: "cached_path",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const baseParams = (setVizType, setVizData) => ({
    setVizType,
    setVizData,
    sourceType: "image",
    itemData: { source: "img_source" },
    metadataString: "{}",
    argsString: JSON.stringify({ station: "ABC", hour: "05" }),
    variableInputValues: {},
  });

  // First call: hits the backend and populates the cache.
  const type1 = jest.fn();
  const data1 = jest.fn();
  await getVisualization(baseParams(type1, data1));
  expect(requestCount).toBe(1);
  expect(type1.mock.calls.map((c) => c[0])).toEqual(["loader", "image"]);
  expect(data1.mock.calls[0][0]).toStrictEqual({
    source: "cached_path",
    alt: "img_source",
    imageError: undefined,
  });

  // Second identical call: served from cache — no backend request, no loader.
  const type2 = jest.fn();
  const data2 = jest.fn();
  await getVisualization(baseParams(type2, data2));
  expect(requestCount).toBe(1);
  expect(type2.mock.calls.map((c) => c[0])).toEqual(["image"]);
  expect(data2.mock.calls[0][0]).toStrictEqual({
    source: "cached_path",
    alt: "img_source",
    imageError: undefined,
  });

  // refresh: true bypasses the cache and re-fetches.
  const type3 = jest.fn();
  const data3 = jest.fn();
  await getVisualization({ ...baseParams(type3, data3), refresh: true });
  expect(requestCount).toBe(2);
  expect(type3.mock.calls[0][0]).toBe("loader");

  // Different args do not collide with the cached entry.
  const type4 = jest.fn();
  const data4 = jest.fn();
  await getVisualization({
    ...baseParams(type4, data4),
    argsString: JSON.stringify({ station: "ABC", hour: "06" }),
  });
  expect(requestCount).toBe(3);
  expect(type4.mock.calls[0][0]).toBe("loader");
});

test("getVisualization does not cache an image whose date arg is the 'latest' preset", async () => {
  let requestCount = 0;
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        requestCount += 1;
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "image",
            data: "latest_path",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const baseParams = (setVizType, setVizData) => ({
    setVizType,
    setVizData,
    sourceType: "image",
    sourceArgs: { DATETIME: "date" },
    itemData: { source: "img_source" },
    metadataString: "{}",
    argsString: JSON.stringify({ DATETIME: "latest" }),
    variableInputValues: {},
  });

  // First call hits the backend.
  const type1 = jest.fn();
  const data1 = jest.fn();
  await getVisualization(baseParams(type1, data1));
  expect(requestCount).toBe(1);

  // Second identical call must NOT be served from cache — "latest" re-resolves,
  // so the cache is neither read nor written for a sentinel-bearing date arg.
  const type2 = jest.fn();
  const data2 = jest.fn();
  await getVisualization(baseParams(type2, data2));
  expect(requestCount).toBe(2);
  expect(type2.mock.calls.map((c) => c[0])).toEqual(["loader", "image"]);
});

test("buildImageVizCacheKey falls back to null for missing source/args", () => {
  // Both ?? null branches: nullish source and nullish args.
  expect(buildImageVizCacheKey({})).toBe(JSON.stringify({ s: null, a: null }));
  // Truthy branches: both provided.
  expect(buildImageVizCacheKey({ source: "img", args: { hour: "05" } })).toBe(
    JSON.stringify({ s: "img", a: { hour: "05" } }),
  );
});

test("argsContainPreset detects a preset only in date-typed args", () => {
  // Sentinel in a date-typed arg -> true.
  expect(argsContainPreset({ DATETIME: "latest" }, { DATETIME: "date" })).toBe(
    true,
  );
  // Sentinel in a NON-date arg -> false (no spurious cache-disable collision).
  expect(argsContainPreset({ region: "latest" }, { region: "text" })).toBe(
    false,
  );
  // Concrete date -> false.
  expect(
    argsContainPreset(
      { DATETIME: "2026-06-29T00:00:00" },
      { DATETIME: "date" },
    ),
  ).toBe(false);
  // Nested date-range endpoint sentinel -> true; array values handled too.
  expect(
    argsContainPreset(
      { range: { "Start Date": "latest", "End Date": "x" } },
      { range: "date-range" },
    ),
  ).toBe(true);
  expect(argsContainPreset({ d: ["latest"] }, { d: "date" })).toBe(true);
  // Without sourceArgs nothing is known to be date-typed -> false.
  expect(argsContainPreset({ DATETIME: "latest" })).toBe(false);
  expect(argsContainPreset({})).toBe(false);
  expect(argsContainPreset(null)).toBe(false);
});

test("image cache evicts the least-recently-used entry past the limit", () => {
  // LRU mechanics are pure, so exercise the eviction branch directly rather
  // than driving thousands of slow getVisualization round-trips.
  for (let i = 0; i < IMAGE_VIZ_CACHE_LIMIT; i += 1) {
    setCachedImageViz(`k${i}`, `v${i}`);
  }
  // A read promotes k0 to most-recently-used, so the next eviction must drop
  // k1 (now the oldest) instead.
  expect(getCachedImageViz("k0")).toBe("v0");

  // One more distinct entry overflows the cache and evicts the LRU entry.
  setCachedImageViz("kOverflow", "vOverflow");

  expect(getCachedImageViz("k1")).toBeUndefined(); // evicted
  expect(getCachedImageViz("k0")).toBe("v0"); // promoted, survived
  expect(getCachedImageViz("kOverflow")).toBe("vOverflow");
});

test("getVisualization, empty variable and no custom messaging", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "image",
            data: "some_path",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: { source: "some_source" },
    visualizationRef,
    metadataString: JSON.stringify({}),
    // eslint-disable-next-line
    argsString: JSON.stringify({ gauge_location: "${Location} ${Time}" }),
    variableInputValues: {},
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("vizWarning");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    warnings: ["Location variable is empty", "Time variable is empty"],
  });
});

test("getVisualization, empty variable and custom messaging", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "image",
            data: "some_path",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: { source: "some_source" },
    visualizationRef,
    metadataString: JSON.stringify({
      customMessaging: {
        Location: "custom location message",
      },
    }),
    // eslint-disable-next-line
    argsString: JSON.stringify({ gauge_location: "${Location} ${Time}" }),
    variableInputValues: { Time: "some value" },
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("vizWarning");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    warnings: ["custom location message"],
  });
});

test("getVisualization table", async () => {
  const tableData = {
    data: [],
    title: "Some Title",
    subtitle: "Some Subtitle",
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "table",
            data: tableData,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "table",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("table");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    data: [],
    title: "Some Title",
    subtitle: "Some Subtitle",
  });
});

test("getVisualization card", async () => {
  const cardData = {
    data: [],
    title: "Some Title",
    description: "Some Description",
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "card",
            data: cardData,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "card",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("card");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    data: [],
    title: "Some Title",
    description: "Some Description",
  });
});

test("getVisualization map", async () => {
  const mapData = {
    map_extent: "",
    layers: [],
    mapConfig: {},
    legend: [],
    mapControls: { legend: "top-right" },
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "map",
            data: mapData,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "map",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("map");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    baseMap: undefined,
    layerControl: undefined,
    layers: [],
    mapConfig: {},
    map_extent: "",
    // The plugin's placements, carried as defaults the grid item overrides.
    mapControls: { legend: "top-right" },
  });
});

// `layers` is optional for a map plugin. The map draws its annotation groups
// above the list it is given, so it needs one, if only an empty one.
test.each([
  ["leaves out layers", {}],
  ["returns None for layers", { layers: null }],
])(
  "getVisualization gives a plugin map that %s an empty list",
  async (_, extra) => {
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({
              success: true,
              viz_type: "map",
              data: { baseMap: "some_base_map", ...extra },
            }),
          ),
      ),
    );
    const setVizData = jest.fn();
    await getVisualization({
      setVizType: jest.fn(),
      setVizData,
      sourceType: "map",
      itemData: {},
      visualizationRef: jest.fn(),
      metadataString: "{}",
      argsString: "{}",
      variableInputValues: [],
    });

    expect(setVizData.mock.calls[0][0]).toMatchObject({
      baseMap: "some_base_map",
      layers: [],
    });
  },
);

// Lines 126-130: source === "Map" short-circuit with popupConfig restoration.
// These tests do NOT need a server mock — the Map branch returns before any API call.

describe("getVisualization source=Map (popupConfig restoration, lines 126-130)", () => {
  const baseCall = (overrides) =>
    getVisualization({
      setVizType: jest.fn(),
      setVizData: jest.fn(),
      sourceType: "Map",
      metadataString: "{}",
      variableInputValues: [],
      ...overrides,
    });

  test("restores raw popupConfig onto each layer when argsString has one (line 130 truthy branch)", async () => {
    // The resolved layer would lose ${variable} tokens in popupConfig;
    // the raw argsString version must win.
    const rawPopupConfig = { titleTemplate: "${feature.name}", mode: "modal" };
    const resolvedLayer = {
      name: "Layer A",
      popupConfig: { titleTemplate: "resolved name", mode: "modal" },
    };

    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          layers: [resolvedLayer],
          baseMap: "base",
          layerControl: true,
          map_extent: [0, 0, 1, 1],
          mapConfig: {},
          mapDrawing: null,
          mapSelection: null,
        },
      },
      argsString: JSON.stringify({
        layers: [{ name: "Layer A", popupConfig: rawPopupConfig }],
      }),
    });

    const { layers } = mockSetVizData.mock.calls[0][0];
    expect(layers).toHaveLength(1);
    // popupConfig must come from the raw argsString, not the resolved layer
    expect(layers[0].popupConfig).toEqual(rawPopupConfig);
    // other layer props are preserved from itemData.args
    expect(layers[0].name).toBe("Layer A");
  });

  test("returns layer unchanged when argsString layer has no popupConfig (line 130 falsy branch)", async () => {
    const layer = { name: "Layer B", fill: "#ff0000" };

    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          layers: [layer],
          baseMap: null,
          layerControl: false,
          map_extent: null,
          mapConfig: null,
          mapDrawing: null,
          mapSelection: null,
        },
      },
      // argsString has a layer but no popupConfig on it
      argsString: JSON.stringify({ layers: [{ name: "Layer B" }] }),
    });

    const { layers } = mockSetVizData.mock.calls[0][0];
    expect(layers[0]).toEqual(layer);
  });

  test("falls back to empty rawLayers when argsString has no layers key (line 127 ?? branch)", async () => {
    // argsString has no `layers` property → rawLayers = []
    // rawLayers[i] is undefined → popupConfig treated as absent → layer unchanged
    const layer = { name: "Layer C", popupConfig: { mode: "table" } };

    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          layers: [layer],
          baseMap: null,
          layerControl: false,
          map_extent: null,
          mapConfig: null,
          mapDrawing: null,
          mapSelection: null,
        },
      },
      argsString: JSON.stringify({}), // no "layers" key at all
    });

    const { layers } = mockSetVizData.mock.calls[0][0];
    // layer returned as-is because there was no raw entry to restore from
    expect(layers[0]).toEqual(layer);
  });

  test("restores a dynamic layer's raw plugin args, leaving static layers substituted", async () => {
    // As Base.js calls it: the args substituted, the argsString raw. The
    // runtime layer fetcher resolves a dynamic layer's plugin args itself, so
    // they must reach it with their tokens, or the map's own extent variable
    // could not be masked out of its zoom key.
    const rawPopupConfig = { titleTemplate: "${feature.name}", mode: "modal" };
    const rawPluginArgs = { network: "${Network}", bbox: "${Map Extent}" };
    const rawArgs = {
      layers: [
        {
          configuration: {
            type: "VectorLayer",
            props: {
              name: "Gauges in ${Network}",
              layerId: "dyn-1",
              pluginSource: { source: "teacup", args: rawPluginArgs },
            },
          },
          popupConfig: rawPopupConfig,
        },
        {
          configuration: {
            type: "VectorLayer",
            props: {
              name: "Basins",
              source: {
                type: "GeoJSON",
                props: { url: "https://h/${Network}.geojson" },
              },
            },
          },
        },
      ],
      baseMap: "base",
      map_extent: { extent: "0,0,1", variable: "Map Extent" },
    };
    const variableInputValues = {
      Network: "McKenzie",
      "Map Extent": "1,2,3,4",
    };
    const substituted = updateObjectWithVariableInputs({
      args: rawArgs,
      variableInputs: variableInputValues,
    });

    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: { source: "Map", args: substituted },
      argsString: JSON.stringify(rawArgs),
      variableInputValues,
    });

    const { layers } = mockSetVizData.mock.calls[0][0];
    const dynamicProps = layers[0].configuration.props;
    expect(dynamicProps.pluginSource).toEqual({
      source: "teacup",
      args: rawPluginArgs,
    });
    // Only the plugin args are put back: the rest of the layer is resolved.
    expect(dynamicProps.name).toBe("Gauges in McKenzie");
    expect(dynamicProps.layerId).toBe("dyn-1");
    expect(layers[0].popupConfig).toEqual(rawPopupConfig);
    expect(layers[0]).not.toHaveProperty("rawSource");
    // A static layer has no fetcher to resolve it, so it stays substituted,
    // with its raw source alongside for the zoom stamp.
    expect(layers[1]).toEqual({
      ...substituted.layers[1],
      rawSource: rawArgs.layers[1].configuration.props.source,
    });
    expect(layers[1].configuration.props.source.props.url).toBe(
      "https://h/McKenzie.geojson",
    );
    expect(layers[1].rawSource.props.url).toBe("https://h/${Network}.geojson");
    // The substituted args handed in are not modified.
    expect(substituted.layers[0].configuration.props.pluginSource.args).toEqual(
      { network: "McKenzie", bbox: "1,2,3,4" },
    );
  });

  test("carries the map-level args the Map visualization reads", async () => {
    const mockSetVizData = jest.fn();
    const mapDrawing = { options: ["Point"], limit: 1 };
    const mapSelection = {
      clickedLocation: { map: false },
      selectedFeature: { legend: true },
    };
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          layers: [],
          baseMap: "base",
          layerControl: true,
          map_extent: { extent: "0,0,1" },
          mapConfig: {},
          mapDrawing,
          mapSelection,
        },
      },
      argsString: JSON.stringify({ layers: [] }),
    });

    expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
      baseMap: "base",
      layers: [],
      layerControl: true,
      map_extent: { extent: "0,0,1" },
      mapConfig: {},
      mapDrawing,
      mapSelection,
    });
  });

  test.each([
    ["missing, as on a map made since the checkbox went", undefined, true],
    ["saved unticked", false, false],
    ["saved ticked", true, true],
  ])("layerControl %s resolves to %s", async (_, saved, expected) => {
    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          layers: [],
          baseMap: "base",
          ...(saved === undefined ? {} : { layerControl: saved }),
        },
      },
      argsString: JSON.stringify({ layers: [] }),
    });
    expect(mockSetVizData.mock.calls[0][0].layerControl).toBe(expected);
  });

  test("produces empty layers when itemData.args.layers is undefined (line 128 ?? branch)", async () => {
    const mockSetVizData = jest.fn();
    await baseCall({
      setVizData: mockSetVizData,
      itemData: {
        source: "Map",
        args: {
          // layers deliberately omitted
          baseMap: "base",
          layerControl: true,
          map_extent: null,
          mapConfig: {},
          mapDrawing: null,
          mapSelection: null,
        },
      },
      argsString: JSON.stringify({
        layers: [{ name: "Layer D", popupConfig: { mode: "modal" } }],
      }),
    });

    const { layers, baseMap } = mockSetVizData.mock.calls[0][0];
    expect(layers).toEqual([]);
    expect(baseMap).toBe("base");
  });
});

test("getVisualization custom", async () => {
  const customData = {
    url: "url",
    scope: "scope",
    module: "module",
    props: {},
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: customData,
            viz_type: "custom",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "custom",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("custom");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    url: "url",
    scope: "scope",
    module: "module",
    remoteType: "webpack",
    props: {},
  });
});

test("getVisualization text", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: { text: "some text" },
            viz_type: "text",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "text",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("text");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    text: "some text",
  });
});

test("getVisualization variable input", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: {
              variable_name: "some variable_name",
              initial_value: "some initial_value",
              variable_options_source: "some variable_options_source",
              show_label: true,
            },
            viz_type: "variable_input",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "variableInput",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("variableInput");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    variable_name: "some variable_name",
    initial_value: "some initial_value",
    variable_options_source: "some variable_options_source",
    show_label: true,
    metadata: undefined,
  });
});

test("getVisualization Live Chat", async () => {
  const date = Date.now();
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: {
              chatHistory: [
                {
                  message: "Hello world!",
                  author: "alice",
                  sender: "Alice",
                  timestamp: date,
                  messageId: "msg-1",
                  edited: false,
                },
              ],
              requestId: "some-request-id",
            },
            viz_type: "Live Chat",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "Live Chat",
    itemData: { requestId: "some-request-id" },
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("liveChat");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    chatHistory: [
      {
        message: "Hello world!",
        author: "alice",
        sender: "Alice",
        timestamp: date,
        messageId: "msg-1",
        edited: false,
      },
    ],
    requestId: "some-request-id",
  });
});

test("getVisualization imageCollection", async () => {
  const imageCollectionData = {
    title: "Image Collection",
    urls: ["https://example.com/image1.png", "https://example.com/image2.png"],
    columns: 2,
  };
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            viz_type: "imageCollection",
            data: imageCollectionData,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();
  const visualizationRef = jest.fn();
  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "imageCollection",
    itemData: {},
    visualizationRef,
    metadataString: "{}",
    argsString: "{}",
    variableInputValues: [],
  });

  expect(mockSetVizType.mock.calls[0][0]).toBe("loader");
  expect(mockSetVizType.mock.calls[1][0]).toBe("imageCollection");
  expect(mockSetVizData.mock.calls[0][0]).toStrictEqual({
    title: "Image Collection",
    urls: ["https://example.com/image1.png", "https://example.com/image2.png"],
    columns: 2,
    imageError: undefined,
  });
});

test("getGridItem", async () => {
  const gridItems = [
    { i: 1, data: "1" },
    { i: 2, data: "2" },
    { i: 3, data: "3" },
  ];
  const result = getGridItem(gridItems, 2);

  expect(result).toStrictEqual({ i: 2, data: "2" });
});

test("updateObjectWithVariableInputs", async () => {
  const args = {
    // eslint-disable-next-line
    location: "${Some Variable}",
    // eslint-disable-next-line
    text: "Here is some text with the a variable ${Some Variable}",
  };
  const variableInputs = { "Some Variable": "Test" };

  let result = updateObjectWithVariableInputs({
    args: JSON.parse(JSON.stringify(args)),
    variableInputs,
  });
  expect(result).toStrictEqual({
    location: "Test",
    text: "Here is some text with the a variable Test",
  });

  const newResult = updateObjectWithVariableInputs({
    args: JSON.parse(JSON.stringify(args)),
    variableInputs: {},
  });
  expect(newResult).toStrictEqual({
    location: "",
    text: "Here is some text with the a variable ",
  });

  const jsonResult = updateObjectWithVariableInputs({
    args: JSON.parse(JSON.stringify(args)),
    variableInputs: { "Some Variable": { some: "value" } },
  });
  expect(jsonResult).toStrictEqual({
    location: { some: "value" },
    text: 'Here is some text with the a variable {"some":"value"}',
  });

  const date_args = {
    // eslint-disable-next-line
    a_date: "${Some Variable}",
    text_arg: "now",
  };
  const dateVariableInputs = {
    "Some Variable": "now",
  };
  const variableInputDateFormats = {
    "Some Variable": "yyyy-MM-dd'T'HH:mm:ss'Z'",
  };

  // Mock Date to ensure consistent timing
  const fixedDate = new Date("2023-01-01T12:00:00Z");
  const originalDate = global.Date;
  global.Date = jest.fn(() => fixedDate);
  global.Date.now = jest.fn(() => fixedDate.getTime());

  try {
    const dateResult = updateObjectWithVariableInputs({
      args: JSON.parse(JSON.stringify(date_args)),
      variableInputs: dateVariableInputs,
      variableInputDateFormats,
    });
    const expectedADate = format(
      fixedDate,
      variableInputDateFormats["Some Variable"],
    );
    expect(dateResult).toStrictEqual({
      a_date: expectedADate,
      text_arg: "now",
    });
  } finally {
    // Restore original Date
    global.Date = originalDate;
  }
});

describe("updateObjectWithVariableInputs inside an object or list arg", () => {
  const drawnArea = {
    projection: "EPSG:3857",
    geometries: [
      {
        type: "Polygon",
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
          ],
        ],
      },
    ],
  };

  test("a drawn area named in a popup tile's args_string leaves the map's layers intact", () => {
    const popupTile = {
      i: "1",
      source: "usace_nwd_network_chart",
      args_string: JSON.stringify({ network: "${Network}", area: "${area}" }),
    };
    const args = {
      layers: [{ name: "Gauges", popupConfig: { gridItems: [popupTile] } }],
    };

    const result = updateObjectWithVariableInputs({
      args,
      variableInputs: { area: drawnArea, Network: "willamette" },
    });

    // Each token is replaced as text, as before. The map restores its popup
    // configs from the raw args (getVisualization), so this text is never
    // read; it only must not break the layers around it.
    expect(result).toStrictEqual({
      layers: [
        {
          name: "Gauges",
          popupConfig: {
            gridItems: [
              {
                ...popupTile,
                args_string: `{"network":"willamette","area":"${JSON.stringify(drawnArea)}"}`,
              },
            ],
          },
        },
      ],
    });
  });

  test("an object value deep in an arg arrives as its JSON text", () => {
    const result = updateObjectWithVariableInputs({
      args: { layers: [{ source: { props: { area: "${area}" } } }] },
      variableInputs: { area: drawnArea },
    });

    expect(result.layers[0].source.props.area).toBe(JSON.stringify(drawnArea));
  });

  test("a quote or backslash in a value stays part of the value", () => {
    const value = 'Say "hi" \\ bye';
    const result = updateObjectWithVariableInputs({
      args: { layers: [{ title: "${Name} layer" }] },
      variableInputs: { Name: value },
    });

    expect(result.layers[0].title).toBe(`${value} layer`);
  });

  test("keys, numbers and feature tokens are replaced as before", () => {
    const result = updateObjectWithVariableInputs({
      args: {
        mapping: { "${Field}": "${Count}", label: "${feature.name}" },
        list: ["${Missing}", 3, null, true],
      },
      variableInputs: { Field: "flow", Count: 5 },
    });

    expect(result).toStrictEqual({
      mapping: { flow: "5", label: "${feature.name}" },
      list: ["", 3, null, true],
    });
  });

  test("a slice is taken one string at a time too, quotes and keys included", () => {
    const quote = 'He said "hi" \\ "bye"';
    const result = updateObjectWithVariableInputs({
      args: {
        mapping: {
          "${Field:0:4}": "say ${Quote: -5}",
          title: "${feature.name:0:4}",
        },
        list: ["${Quote:8:4}"],
      },
      variableInputs: { Field: "flowrate", Quote: quote },
    });

    expect(result).toStrictEqual({
      mapping: { flow: 'say "bye"', title: "${feature.name:0:4}" },
      list: ['"hi"'],
    });
  });
});

describe("updateObjectWithVariableInputs date arg resolution", () => {
  // Mock Date so "now" math is deterministic and timezone-independent
  // assertions can be derived from the same parseDate/convertDatesToLocalISO
  // helpers the implementation uses.
  const fixedDate = new Date("2023-06-15T12:30:00Z");
  let originalDate;

  beforeEach(() => {
    originalDate = global.Date;
    const MockedDate = class extends originalDate {
      constructor(...dateArgs) {
        if (dateArgs.length === 0) {
          super(fixedDate.getTime());
          return;
        }
        super(...dateArgs);
      }
      static now = () => fixedDate.getTime();
      static UTC = originalDate.UTC;
      static parse = originalDate.parse;
    };
    global.Date = MockedDate;
  });

  afterEach(() => {
    global.Date = originalDate;
  });

  it("resolves a relative date for an exactly-'date' arg", () => {
    const result = updateObjectWithVariableInputs({
      args: { d: "now-1D" },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { d: "date" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe(convertDatesToLocalISO(parseDate("now-1D")));
    expect(result.d).not.toBe("now-1D");
  });

  it("resolves a relative date for a 'date-hour' arg (regression guard)", () => {
    const result = updateObjectWithVariableInputs({
      args: { d: "now-1D" },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { d: "date-hour" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe(convertDatesToLocalISO(parseDate("now-1D")));
    expect(result.d).not.toBe("now-1D");
  });

  it("passes a 'latest' preset sentinel through a date arg verbatim", () => {
    const result = updateObjectWithVariableInputs({
      args: { d: "latest" },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { d: "date" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe("latest");
  });

  it("passes a 'latest' preset through a shared date variable input", () => {
    // AE3: a date-typed variable input set to 'latest' substitutes the literal
    // string into the connected arg rather than formatting it to null.
    const result = updateObjectWithVariableInputs({
      args: { d: "${Forecast Date}" },
      variableInputs: { "Forecast Date": "latest" },
      variableInputDateFormats: { "Forecast Date": "MM/dd/yyyy h:mm aa" },
      sourceArgs: { d: "date" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe("latest");
  });

  it("passes a 'latest' sentinel through a date-range endpoint verbatim", () => {
    const result = updateObjectWithVariableInputs({
      args: { range: { "Start Date": "latest", "End Date": "now" } },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    expect(result.range["Start Date"]).toBe("latest");
    expect(result.range["End Date"]).toBe(
      convertDatesToLocalISO(parseDate("now")),
    );
  });

  it("resolves both endpoints of a 'date-range' arg with relative values", () => {
    const result = updateObjectWithVariableInputs({
      args: { range: { "Start Date": "now-7D", "End Date": "now" } },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    expect(result.range).toStrictEqual({
      "Start Date": convertDatesToLocalISO(parseDate("now-7D")),
      "End Date": convertDatesToLocalISO(parseDate("now")),
    });
    expect(typeof result.range).toBe("object");
  });

  it("resolves a 'date-range' arg with mixed relative + absolute values using the arg format", () => {
    const fmt = "MM/dd/yyyy h:mm aa";
    const result = updateObjectWithVariableInputs({
      args: {
        range: { "Start Date": "now-7D", "End Date": "01/05/2024 3:00 PM" },
      },
      variableInputs: {},
      variableInputDateFormats: { range: fmt },
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    expect(result.range).toStrictEqual({
      "Start Date": convertDatesToLocalISO(parseDate("now-7D", fmt)),
      "End Date": convertDatesToLocalISO(parseDate("01/05/2024 3:00 PM", fmt)),
    });
  });

  it("resolves a 'date-range' arg with custom endpoint key names", () => {
    const result = updateObjectWithVariableInputs({
      args: { range: { From: "now-1D", To: "now" } },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    expect(result.range).toStrictEqual({
      From: convertDatesToLocalISO(parseDate("now-1D")),
      To: convertDatesToLocalISO(parseDate("now")),
    });
  });

  it("resolves an absolute single date", () => {
    const fmt = "MM/dd/yyyy h:mm aa";
    const result = updateObjectWithVariableInputs({
      args: { d: "01/05/2024 3:00 PM" },
      variableInputs: {},
      variableInputDateFormats: { d: fmt },
      sourceArgs: { d: "date" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe(
      convertDatesToLocalISO(parseDate("01/05/2024 3:00 PM", fmt)),
    );
  });

  it("resolves a date arg fed by a variable input holding a relative date", () => {
    // eslint-disable-next-line no-template-curly-in-string
    const result = updateObjectWithVariableInputs({
      // eslint-disable-next-line no-template-curly-in-string
      args: { d: "${StartVar}" },
      variableInputs: { StartVar: "now-1D" },
      variableInputDateFormats: {},
      sourceArgs: { d: "date" },
      returnDatesAsLocalISO: true,
    });
    expect(result.d).toBe(convertDatesToLocalISO(parseDate("now-1D")));
  });

  it("resolves only the concrete endpoint when a date-range endpoint is an unresolved variable", () => {
    const result = updateObjectWithVariableInputs({
      // eslint-disable-next-line no-template-curly-in-string
      args: { range: { "Start Date": "${StartVar}", "End Date": "now" } },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    // Unresolved ${StartVar} substitutes to "" (missing variable); parseDate("")
    // is null, so the empty endpoint becomes null. "End Date" resolves normally.
    expect(result.range["End Date"]).toBe(
      convertDatesToLocalISO(parseDate("now")),
    );
    expect(result.range["Start Date"]).toBeNull();
  });

  it("leaves a non-date arg with a relative-looking value untouched", () => {
    const result = updateObjectWithVariableInputs({
      args: { label: "now-1D" },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { label: "text" },
      returnDatesAsLocalISO: true,
    });
    expect(result.label).toBe("now-1D");
  });

  it("keeps relative dates symbolic when no sourceArgs are passed (snapshot comparison)", () => {
    const result = updateObjectWithVariableInputs({
      args: { d: "now-1D" },
      variableInputs: {},
      variableInputDateFormats: {},
    });
    expect(result.d).toBe("now-1D");
  });

  it("leaves non-string endpoints in a date-range arg untouched", () => {
    // Covers the `if (typeof endpointValue === "string")` guard inside
    // the date-range endpoint loop. If a host supplies a number, null,
    // or other non-string value for a range endpoint (legitimately as a
    // Date-as-number or accidentally), we skip the parseDate /
    // convertDatesToLocalISO conversion and pass the value through
    // verbatim — converting a number with the wrong format would corrupt
    // it. After the loop, the object is re-serialized so the result
    // round-trips through the JSON.parse reassembly below.
    const result = updateObjectWithVariableInputs({
      args: {
        range: {
          "Start Date": 1735689600000, // numeric epoch ms
          "End Date": "now",
        },
      },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    // The numeric endpoint passed through untouched.
    expect(result.range["Start Date"]).toBe(1735689600000);
    // The string endpoint was still resolved as before.
    expect(result.range["End Date"]).toBe(
      convertDatesToLocalISO(parseDate("now")),
    );
  });

  it("safely passes through a date-range arg whose value is not valid JSON", () => {
    // Covers the catch branch in the date-range resolution path
    // (`rangeObj = null` after JSON.parse throws). A date-range arg is
    // shaped as a `{Start, End}` object, but a malformed configuration
    // (or a bad host substitution) could deliver a plain string. The
    // helper must not crash — it falls through, leaves the value as-is,
    // and lets downstream code handle the type mismatch.
    const result = updateObjectWithVariableInputs({
      args: { range: "not-valid-json" },
      variableInputs: {},
      variableInputDateFormats: {},
      sourceArgs: { range: "date-range" },
      returnDatesAsLocalISO: true,
    });
    expect(result.range).toBe("not-valid-json");
  });
});

test("updateObjectWithVariableInputs preserves unresolved ${feature.<key>} tokens", () => {
  // The feature.* namespace is owned by FeatureScopedVariableInputs (the
  // popup scope). At the host pass, those tokens must be preserved rather
  // than stripped to "" — otherwise titleTemplate "River: ${feature.comid}"
  // surfaces as "River: " by the time the popup chrome reads it.
  const args = {
    // eslint-disable-next-line no-template-curly-in-string
    inline: "River: ${feature.comid}",
    // eslint-disable-next-line no-template-curly-in-string
    exact: "${feature.station_id}",
    // eslint-disable-next-line no-template-curly-in-string
    mixed: "Site ${Site Name} flow ${feature.flow}",
  };

  const result = updateObjectWithVariableInputs({
    args: JSON.parse(JSON.stringify(args)),
    variableInputs: { "Site Name": "Boulder" },
  });

  // Both branches (inline and exact-match) preserve feature.* tokens.
  expect(result.inline).toBe("River: ${feature.comid}");
  expect(result.exact).toBe("${feature.station_id}");
  // Mixed: host-resolved variable substituted, feature.* preserved.
  expect(result.mixed).toBe("Site Boulder flow ${feature.flow}");
});

test("updateObjectWithVariableInputs still resolves ${feature.<key>} when the value IS in scope", () => {
  // Inside the FeatureScopedVariableInputs scope, feature.* keys are present
  // in the merged variableInputs and should resolve normally.
  const args = {
    // eslint-disable-next-line no-template-curly-in-string
    title: "River: ${feature.comid}",
  };
  const result = updateObjectWithVariableInputs({
    args,
    variableInputs: { "feature.comid": "12345" },
  });
  expect(result.title).toBe("River: 12345");
});

test("updateObjectWithVariableInputs resolves missing ${feature.<key>} to empty inside the popup scope", () => {
  // FEATURE_SCOPE_MARKER signals that we are inside the popup scope and
  // there is no further resolution layer below — unresolved feature.*
  // tokens must fall back to "" like any other missing variable.
  const args = {
    // eslint-disable-next-line no-template-curly-in-string
    title: "River: ${feature.unknown}",
    // eslint-disable-next-line no-template-curly-in-string
    exact: "${feature.also_missing}",
  };
  const result = updateObjectWithVariableInputs({
    args,
    variableInputs: {
      __tethysdash_feature_scope__: true,
      "feature.comid": "12345",
    },
  });
  expect(result.title).toBe("River: ");
  expect(result.exact).toBe("");
});

test("getBaseMapLayer", async () => {
  const result = getBaseMapLayer(
    "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Base/MapServer",
  );

  expect(result).toStrictEqual({
    props: {
      name: "World Ocean Base",
      source: {
        props: {
          attributions:
            'Tiles © <a href="https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Base/MapServer">ArcGIS</a>',
          url: "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}",
        },
        type: "Image Tile",
      },
    },
    type: "WebGLTile",
  });

  const newResult = getBaseMapLayer("some bad path");

  expect(newResult).toStrictEqual(null);
});

test("findSelectOptionByValue", async () => {
  let result;
  result = findSelectOptionByValue(
    baseMapLayers,
    "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Reference/MapServer",
  );
  expect(result).toStrictEqual({
    label: "World Ocean Reference",
    value:
      "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Reference/MapServer",
  });

  result = findSelectOptionByValue(baseMapLayers, "some bad value");
  expect(result).toStrictEqual(null);

  const options = [
    {
      label: "World Ocean Reference",
      value:
        "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Reference/MapServer",
    },
  ];
  result = findSelectOptionByValue(
    options,
    "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Reference/MapServer",
  );
  expect(result).toStrictEqual({
    label: "World Ocean Reference",
    value:
      "https://server.arcgisonline.com/arcgis/rest/services/Ocean/World_Ocean_Reference/MapServer",
  });

  result = findSelectOptionByValue(options, "some bad value");
  expect(result).toStrictEqual(null);
});

describe("downloadJSONFile", () => {
  let createObjectURLMock, revokeObjectURLMock;

  beforeEach(() => {
    // Ensure URL.createObjectURL and URL.revokeObjectURL are defined before spying
    global.URL.createObjectURL = jest.fn(() => "mock-url");
    global.URL.revokeObjectURL = jest.fn();

    createObjectURLMock = jest
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("mock-url");
    revokeObjectURLMock = jest.spyOn(URL, "revokeObjectURL");
  });

  afterEach(() => {
    createObjectURLMock.mockRestore();
    revokeObjectURLMock.mockRestore();
  });

  it("should create and click a download link with correct attributes", () => {
    document.body.innerHTML = ""; // Reset the DOM

    const appendChildSpy = jest.spyOn(document.body, "appendChild");
    const removeChildSpy = jest.spyOn(document.body, "removeChild");
    const createElementSpy = jest.spyOn(document, "createElement");

    // Create a real <a> element instead of a plain object
    const mockAnchor = document.createElement("a");
    mockAnchor.click = jest.fn(); // Mock the click method

    createElementSpy.mockReturnValue(mockAnchor);

    const data = { key: "value" };
    const filename = "test.json";

    downloadJSONFile(data, filename);

    // Validate URL.createObjectURL was called
    expect(createObjectURLMock).toHaveBeenCalledTimes(1);

    // Validate that the mock URL was applied correctly
    expect(mockAnchor.href).toBe("http://localhost/mock-url");
    expect(mockAnchor.download).toBe(filename);
    expect(mockAnchor.click).toHaveBeenCalled();

    expect(appendChildSpy).toHaveBeenCalledWith(mockAnchor);
    expect(removeChildSpy).toHaveBeenCalledWith(mockAnchor);
    expect(revokeObjectURLMock).toHaveBeenCalledWith("mock-url");

    // Cleanup
    createElementSpy.mockRestore();
    appendChildSpy.mockRestore();
    removeChildSpy.mockRestore();
  });
});

test("checkForEmptyVariableInputs", async () => {
  let argsString = JSON.stringify({ source: "some value" });
  let metadataString = JSON.stringify({});
  let variableInputValues = {};

  let emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(null);

  // eslint-disable-next-line
  argsString = JSON.stringify({ source: "${variable}" });
  metadataString = JSON.stringify({});
  variableInputValues = {};
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(["variable variable is empty"]);

  argsString = JSON.stringify({
    // eslint-disable-next-line
    source: "${variable}",
    // eslint-disable-next-line
    another_source: "${variable2}",
  });
  metadataString = JSON.stringify({
    customMessaging: { variable: "some custom variable message" },
  });
  variableInputValues = {};
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual([
    "some custom variable message",
    "variable2 variable is empty",
  ]);

  argsString = JSON.stringify({
    // eslint-disable-next-line
    source: "${variable}",
    // eslint-disable-next-line
    another_source: "${variable2}",
  });
  metadataString = JSON.stringify({
    customMessaging: { anyEmptyVariable: "general message" },
  });
  variableInputValues = {};
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(["general message"]);

  argsString = JSON.stringify({
    // eslint-disable-next-line
    source: "${variable}",
    // eslint-disable-next-line
    another_source: "${variable2}",
  });
  metadataString = JSON.stringify({
    customMessaging: { anyEmptyVariable: "general message" },
  });
  variableInputValues = { variable: "test" };
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(["general message"]);

  argsString = JSON.stringify({
    // eslint-disable-next-line
    source: "${variable}",
    // eslint-disable-next-line
    another_source: "${variable2}",
  });
  metadataString = JSON.stringify({
    customMessaging: { anyEmptyVariable: "general message" },
  });
  variableInputValues = { variable: "test", variable2: "test2" };
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(null);
});

describe("optional args and the empty-variable gate", () => {
  describe("findGatingVariableInputNames", () => {
    test("a variable used only as an optional arg's whole value does not gate", () => {
      const args = { network: "${Network}", area: "${Area}" };

      expect(findGatingVariableInputNames(args, ["area"])).toEqual(["Network"]);
    });

    test("the same variable in a required arg still gates", () => {
      const args = { area: "${Area}", title: "Stations in ${Area}" };

      expect(findGatingVariableInputNames(args, ["area"])).toEqual(["Area"]);
    });

    test.each([
      ["a template", "inside ${Area}"],
      ["an object holding the token", { shape: "${Area}" }],
      ["a list holding the token", ["${Area}"]],
    ])("an optional arg holding %s still gates", (_label, value) => {
      expect(findGatingVariableInputNames({ area: value }, ["area"])).toEqual([
        "Area",
      ]);
    });

    test("an optional ${feature.*} token is never exempt", () => {
      expect(
        findGatingVariableInputNames({ area: "${feature.huc}" }, ["area"]),
      ).toEqual(["feature.huc"]);
    });

    test("an optional arg holding no token contributes nothing", () => {
      expect(
        findGatingVariableInputNames({ area: "", network: "x" }, ["area"]),
      ).toEqual([]);
    });

    test("a slice gates by its variable's name, and is exempt as an optional arg's whole value", () => {
      const args = {
        area: "${Area:0:3}",
        title: "${Site: -2} at ${Site}",
        network: "${Network:1}",
      };

      expect(findGatingVariableInputNames(args, ["area"])).toEqual([
        "Site",
        "Network",
      ]);
    });

    test("a token that is a variable's own name is not read as a slice", () => {
      expect(
        findGatingVariableInputNames({ ratio: "${Ratio:4}" }, ["area"], {
          "Ratio:4": "x",
        }),
      ).toEqual(["Ratio:4"]);
    });

    test.each([[[]], [undefined]])(
      "with no optional args (%p) it matches the plain scan",
      (optionalArgs) => {
        const args = {
          area: "${Area}",
          layers: [{ popupConfig: { title: "${Popup Only}" } }],
        };

        expect(findGatingVariableInputNames(args, optionalArgs)).toEqual(
          findUnresolvedVariableInputTokens(args),
        );
      },
    );
  });

  describe("checkForEmptyVariableInputs", () => {
    const check = ({ args, metadata = {}, values = {}, optionalArgs }) =>
      checkForEmptyVariableInputs({
        metadataString: JSON.stringify(metadata),
        argsString: JSON.stringify(args),
        variableInputValues: values,
        optionalArgs,
      });

    test("an empty optional-only variable gives no warning and no custom message", () => {
      expect(
        check({
          args: { network: "${Network}", area: "${Area}" },
          metadata: { customMessaging: { Area: "Draw an area" } },
          values: { Network: "Willamette" },
          optionalArgs: ["area"],
        }),
      ).toBeNull();
    });

    test("On Any Empty Variable shows only when a gating variable is empty", () => {
      const metadata = { customMessaging: { anyEmptyVariable: "Pick both" } };
      const args = { network: "${Network}", area: "${Area}" };

      expect(
        check({
          args,
          metadata,
          values: { Network: "Willamette" },
          optionalArgs: ["area"],
        }),
      ).toBeNull();
      expect(check({ args, metadata, optionalArgs: ["area"] })).toEqual([
        "Pick both",
      ]);
    });

    test("a variable in both an optional and a required arg still warns", () => {
      expect(
        check({
          args: { area: "${Area}", title: "Stations in ${Area}" },
          optionalArgs: ["area"],
        }),
      ).toEqual(["Area variable is empty"]);
    });

    test("a plugin without optional args warns as before", () => {
      expect(check({ args: { area: "${Area}" } })).toEqual([
        "Area variable is empty",
      ]);
    });
  });

  describe("getVisualization", () => {
    const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";

    const run = async ({ allArgs, optionalArgs }) => {
      const bodies = [];
      server.use(
        rest.post(DATA_URL, async (req, res, ctx) => {
          bodies.push(await req.json());
          return res(
            ctx.status(200),
            ctx.json({ success: true, viz_type: "text", data: { text: "t" } }),
          );
        }),
      );
      const setVizType = jest.fn();
      await getVisualization({
        setVizType,
        setVizData: jest.fn(),
        sourceType: "text",
        sourceArgs: { network: "text", area: "text" },
        itemData: {
          source: "network_chart",
          args: { network: "Willamette", area: "" },
          requestId: "request-id",
        },
        dashboardUUID: "dash-uuid",
        tileUUID: "tile-uuid",
        metadataString: "{}",
        argsString: JSON.stringify({
          network: "${Network}",
          area: "${Area}",
        }),
        variableInputValues: { Network: "Willamette" },
        allArgs,
        optionalArgs,
      });
      return { bodies, setVizType };
    };

    test.each([
      ["an editor", true],
      ["a viewer", false],
    ])(
      "%s's request goes out with the empty optional arg blank",
      async (_label, allArgs) => {
        const { bodies, setVizType } = await run({
          allArgs,
          optionalArgs: ["area"],
        });

        expect(bodies).toHaveLength(1);
        expect(bodies[0].args).toEqual({ network: "Willamette", area: "" });
        expect(setVizType).not.toHaveBeenCalledWith("vizWarning");
      },
    );

    test("without the optional list the tile warns and sends nothing", async () => {
      const { bodies, setVizType } = await run({ allArgs: true });

      expect(bodies).toEqual([]);
      expect(setVizType).toHaveBeenCalledWith("vizWarning");
    });
  });
});

describe("checkForEmptyVariableInputs treats 0 and false as set", () => {
  // A truthiness test used to report a numeric 0 or an unchecked checkbox as
  // "empty", which made every fractional threshold unusable once parseFloat
  // started preserving them.
  // eslint-disable-next-line no-template-curly-in-string
  const argsString = JSON.stringify({ threshold: "${Threshold}" });
  const metadataString = JSON.stringify({});
  const check = (variableInputValues) =>
    checkForEmptyVariableInputs({
      metadataString,
      argsString,
      variableInputValues,
    });

  test.each([
    ["numeric zero", 0],
    ["a fraction", 0.15],
    ["boolean false", false],
    ["the string zero", "0"],
  ])("%s is not empty", (_label, value) => {
    expect(check({ Threshold: value })).toStrictEqual(null);
  });

  test.each([
    ["undefined", undefined],
    ["null", null],
    ["an empty string", ""],
  ])("%s is empty", (_label, value) => {
    expect(check({ Threshold: value })).toStrictEqual([
      "Threshold variable is empty",
    ]);
  });

  test("a missing key is still empty", () => {
    expect(check({})).toStrictEqual(["Threshold variable is empty"]);
  });
});

test("updateObjectWithVariableInputs preserves 0 and false", () => {
  // The exact-match branch used `|| ""`, so a zero threshold reached the plugin
  // as an empty string and silently fell back to the plugin's own default.
  const result = updateObjectWithVariableInputs({
    args: {
      // eslint-disable-next-line no-template-curly-in-string
      zero: "${Zero}",
      // eslint-disable-next-line no-template-curly-in-string
      fraction: "${Fraction}",
      // eslint-disable-next-line no-template-curly-in-string
      off: "${Off}",
      // eslint-disable-next-line no-template-curly-in-string
      missing: "${Missing}",
    },
    variableInputs: { Zero: 0, Fraction: 0.15, Off: false },
  });

  expect(result).toStrictEqual({
    zero: 0,
    fraction: 0.15,
    off: false,
    missing: "",
  });
});

test("checkForEmptyVariableInputs skips feature.* keys", () => {
  // feature.* keys are scoped/unbinding-by-design; they should never
  // produce a warning regardless of whether the value is set.
  // eslint-disable-next-line
  let argsString = JSON.stringify({ source: "${feature.station_id}" });
  let metadataString = JSON.stringify({});
  let variableInputValues = {};

  let emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(null);

  // feature.* keys with spaces and dots in the suffix also skipped.
  // eslint-disable-next-line
  argsString = JSON.stringify({ source: "${feature.Site Name}" });
  emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });
  expect(emptyVariableWarnings).toStrictEqual(null);
});

test("checkForEmptyVariableInputs warns for non-feature.* keys when feature.* is also present", () => {
  // Regression: filtering out feature.* must not suppress warnings for
  // sibling host variable keys.
  const argsString = JSON.stringify({
    // eslint-disable-next-line
    a: "${feature.station_id}",
    // eslint-disable-next-line
    b: "${some_host_var}",
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = {};

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual([
    "some_host_var variable is empty",
  ]);
});

test("checkForEmptyVariableInputs skips popupConfig subtree (popup-scoped vars do not gate host)", () => {
  // Regression: a Map layer whose popupConfig defines its own variable inputs
  // (e.g. "Start Time" supplied by a Variable Input grid item INSIDE the popup)
  // must not gate the host map render. Those names live in the popup's
  // nested FeatureScopedVariableInputs provider — not in the host context —
  // so the host must NOT warn that they're "empty" before the popup even opens.
  const argsString = JSON.stringify({
    baseMap: "https://example.com/basemap",
    layers: [
      {
        configuration: { type: "ImageLayer", props: { name: "Stations" } },
        popupConfig: {
          mode: "modal",
          titleTemplate: "Site: ${feature.station_name}",
          gridItems: [
            {
              source: "some_plot",
              args_string:
                '{"location":"${feature.cw3e_id}","start_time":"${Start Time}","end_time":"${End Time}"}',
            },
            {
              source: "Variable Input",
              args_string:
                '{"variable_name":"Start Time","initial_value":"now-48H"}',
            },
          ],
        },
      },
    ],
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = {};

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(null);
});

test("checkForEmptyVariableInputs still warns for host-level vars when popupConfig also present", () => {
  // Positive control for the popupConfig skip: we're skipping ONLY the
  // popupConfig subtree, not silencing host-level references on the same
  // visualization. A genuinely-missing host variable referenced outside
  // popupConfig must still warn.
  const argsString = JSON.stringify({
    baseMap: "${Host Var}",
    layers: [
      {
        configuration: { type: "ImageLayer", props: { name: "Stations" } },
        popupConfig: {
          mode: "modal",
          gridItems: [
            {
              source: "some_plot",
              args_string: '{"start_time":"${Start Time}"}',
            },
          ],
        },
      },
    ],
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = {};

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(["Host Var variable is empty"]);
});

test("checkForEmptyVariableInputs ignores variable inputs referenced only by a label template", () => {
  // Regression guard, direction 1: the empty-input check replaces the whole
  // widget with a warning panel. `hasVariableInputValue` counts "" as empty,
  // so a viewer clearing a text box referenced by a label would otherwise
  // wipe out the map. The accepted trade is that a label-only reference
  // never raises the unset-input warning.
  const argsString = JSON.stringify({
    baseMap: "https://example.com/basemap",
    layers: [
      {
        configuration: {
          type: "VectorLayer",
          props: { name: "Stations" },
          labels: {
            template: "${Station Filter} — ${feature.station}",
            anchor: "top-center",
          },
        },
      },
    ],
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = { "Station Filter": "" };

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual(null);
});

test("checkForEmptyVariableInputs still warns for an unset input referenced outside a label template", () => {
  // Regression guard, direction 2: the label skip must not silence the
  // check for the rest of the widget. Same empty input, referenced both in a
  // label and in a real arg — the real arg still warns.
  const argsString = JSON.stringify({
    baseMap: "${Station Filter}",
    layers: [
      {
        configuration: {
          type: "VectorLayer",
          props: { name: "Stations" },
          labels: { template: "${Station Filter}" },
        },
      },
    ],
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = { "Station Filter": "" };

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual([
    "Station Filter variable is empty",
  ]);
});

test("checkForEmptyVariableInputs warns for an unset input under a non-map `labels` key", () => {
  // The exemption is scoped to a map layer's `configuration.labels`. `labels`
  // is an ordinary word other visualizations use, so a plugin argument that
  // merely shares the name is ordinary args: clearing an input it references
  // must still raise the warning rather than be swallowed.
  const argsString = JSON.stringify({
    chart_title: "Timeseries",
    subplot_toggle: { labels: { 1: "${Station Filter}" } },
  });
  const metadataString = JSON.stringify({});
  const variableInputValues = { "Station Filter": "" };

  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString,
    argsString,
    variableInputValues,
  });

  expect(emptyVariableWarnings).toStrictEqual([
    "Station Filter variable is empty",
  ]);
});

test("updateObjectWithVariableInputs still substitutes inside a label template", () => {
  // Substitution consults no skip set, so exempting a layer's labels from the
  // scanners must not stop a label picking up variable input changes.
  const args = {
    baseMap: "https://example.com/basemap",
    layers: [
      {
        configuration: {
          type: "VectorLayer",
          props: { name: "Stations" },
          labels: {
            template: "${Station Filter} — ${feature.station}",
            anchor: "top-center",
          },
        },
      },
    ],
  };

  const result = updateObjectWithVariableInputs({
    args,
    variableInputs: { "Station Filter": "Snow" },
    variableInputDateFormats: {},
  });

  // The variable input resolves; the per-feature token is preserved for the
  // style function to resolve at draw time.
  expect(result.layers[0].configuration.labels.template).toBe(
    "Snow — ${feature.station}",
  );

  // And a later change to the same input flows through.
  const updated = updateObjectWithVariableInputs({
    args,
    variableInputs: { "Station Filter": "Rain" },
    variableInputDateFormats: {},
  });
  expect(updated.layers[0].configuration.labels.template).toBe(
    "Rain — ${feature.station}",
  );
});

const annotationArgs = (text) => ({
  baseMap: "https://example.com/basemap",
  layers: [
    {
      configuration: {
        type: "VectorLayer",
        props: { name: "Callouts", source: { type: "Annotations", props: {} } },
        annotations: {
          defaults: {},
          items: [{ id: "a1", kind: "text", coordinates: [0, 0], text }],
        },
      },
    },
  ],
});

test("checkForEmptyVariableInputs ignores an unset input referenced only in annotation text", () => {
  const emptyVariableWarnings = checkForEmptyVariableInputs({
    metadataString: JSON.stringify({}),
    argsString: JSON.stringify(annotationArgs("Flow at ${Gauge}")),
    variableInputValues: { Gauge: "" },
  });

  expect(emptyVariableWarnings).toStrictEqual(null);
  expect(
    findUnresolvedVariableInputTokens(annotationArgs("Flow at ${Gauge}")),
  ).toEqual([]);
});

test("the annotations skip is scoped to a map layer's configuration", () => {
  expect(
    findUnresolvedVariableInputTokens({
      chart: { annotations: [{ text: "${Gauge}" }] },
    }),
  ).toEqual(["Gauge"]);
});

test("updateObjectWithVariableInputs substitutes annotation text, blank when unset", () => {
  const args = annotationArgs("Flow at ${Gauge}");
  const textOf = (result) =>
    result.layers[0].configuration.annotations.items[0].text;

  expect(
    textOf(
      updateObjectWithVariableInputs({
        args,
        variableInputs: { Gauge: "Salem" },
        variableInputDateFormats: {},
      }),
    ),
  ).toBe("Flow at Salem");
  expect(
    textOf(
      updateObjectWithVariableInputs({
        args,
        variableInputs: {},
        variableInputDateFormats: {},
      }),
    ),
  ).toBe("Flow at ");
});

test("getVisualization Custom Image with slider metadata returns imageSequence", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/frame2.gif" },
    },
    metadataString: JSON.stringify({ refreshRate: 0 }),
    argsString: JSON.stringify({
      // eslint-disable-next-line
      image_source: "https://example.com/${Slider}.gif",
    }),
    variableInputValues: { Slider: "frame2" },
    variableInputSliderMeta: {
      Slider: { values: ["frame1", "frame2", "frame3"] },
    },
  });

  expect(mockSetVizType).toHaveBeenCalledWith("imageSequence");
  expect(mockSetVizData).toHaveBeenCalledWith({
    urls: [
      "https://example.com/frame1.gif",
      "https://example.com/frame2.gif",
      "https://example.com/frame3.gif",
    ],
    activeUrl: "https://example.com/frame2.gif",
    alt: "custom_image",
    imageError: undefined,
  });
});

test("getVisualization Custom Image builds the sequence for a sliced slider token", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/f02.gif" },
    },
    metadataString: JSON.stringify({ refreshRate: 0 }),
    argsString: JSON.stringify({
      // eslint-disable-next-line
      image_source: "https://example.com/${Frame:0:3}.gif",
    }),
    variableInputValues: { Frame: "f02-hour" },
    variableInputSliderMeta: {
      Frame: { values: ["f01-hour", "f02-hour"] },
    },
  });

  expect(mockSetVizType).toHaveBeenCalledWith("imageSequence");
  expect(mockSetVizData).toHaveBeenCalledWith(
    expect.objectContaining({
      urls: ["https://example.com/f01.gif", "https://example.com/f02.gif"],
    }),
  );
});

test("getVisualization Custom Image with slider metadata and custom error message", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/frame1.gif" },
    },
    metadataString: JSON.stringify({
      refreshRate: 0,
      customMessaging: { error: "Image not available" },
    }),
    argsString: JSON.stringify({
      // eslint-disable-next-line
      image_source: "https://example.com/${Slider}.gif",
    }),
    variableInputValues: { Slider: "frame1" },
    variableInputSliderMeta: {
      Slider: { values: ["frame1", "frame2"] },
    },
  });

  expect(mockSetVizType).toHaveBeenCalledWith("imageSequence");
  expect(mockSetVizData).toHaveBeenCalledWith(
    expect.objectContaining({
      imageError: "Image not available",
    }),
  );
});

test("getVisualization Custom Image without slider metadata falls back to image", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/frame1.gif" },
    },
    metadataString: JSON.stringify({ refreshRate: 0 }),
    argsString: JSON.stringify({
      // eslint-disable-next-line
      image_source: "https://example.com/${Dropdown}.gif",
    }),
    variableInputValues: { Dropdown: "frame1" },
    // Dropdown has no slider metadata — should fall through to regular image
    variableInputSliderMeta: {},
  });

  expect(mockSetVizType).toHaveBeenCalledWith("image");
  expect(mockSetVizData).toHaveBeenCalledWith({
    source: "https://example.com/frame1.gif",
    alt: "custom_image",
    imageError: undefined,
  });
});

test("getVisualization Custom Image without image_source in argsString falls back to image", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/static.gif" },
    },
    metadataString: JSON.stringify({ refreshRate: 0 }),
    // argsString has no image_source key → originalArgs.image_source is undefined → falls back to ""
    argsString: JSON.stringify({}),
    variableInputValues: {},
    variableInputSliderMeta: {
      Slider: { values: ["a", "b"] },
    },
  });

  // No ${} in empty template → depVars is empty → no sliderVar → falls through to image
  expect(mockSetVizType).toHaveBeenCalledWith("image");
  expect(mockSetVizData).toHaveBeenCalledWith({
    source: "https://example.com/static.gif",
    alt: "custom_image",
    imageError: undefined,
  });
});

test("getVisualization Custom Image with empty slider values falls back to image", async () => {
  const mockSetVizType = jest.fn();
  const mockSetVizData = jest.fn();

  await getVisualization({
    setVizType: mockSetVizType,
    setVizData: mockSetVizData,
    sourceType: "image",
    itemData: {
      source: "Custom Image",
      args: { image_source: "https://example.com/current.gif" },
    },
    metadataString: JSON.stringify({ refreshRate: 0 }),
    argsString: JSON.stringify({
      // eslint-disable-next-line
      image_source: "https://example.com/${Slider}.gif",
    }),
    variableInputValues: { Slider: "current" },
    // Slider metadata exists but values array is empty
    variableInputSliderMeta: {
      Slider: { values: [] },
    },
  });

  expect(mockSetVizType).toHaveBeenCalledWith("image");
  expect(mockSetVizData).toHaveBeenCalledWith({
    source: "https://example.com/current.gif",
    alt: "custom_image",
    imageError: undefined,
  });
});

describe("findUnresolvedFeatureTokens", () => {
  test("returns empty array for non-string/non-object inputs", () => {
    expect(findUnresolvedFeatureTokens(undefined)).toEqual([]);
    expect(findUnresolvedFeatureTokens(null)).toEqual([]);
    expect(findUnresolvedFeatureTokens(42)).toEqual([]);
    expect(findUnresolvedFeatureTokens(true)).toEqual([]);
  });

  test("returns empty array when no feature.* tokens are present", () => {
    expect(findUnresolvedFeatureTokens("plain text")).toEqual([]);
    expect(findUnresolvedFeatureTokens({ x: "no tokens here" })).toEqual([]);
    expect(findUnresolvedFeatureTokens({ x: "${other.var}" })).toEqual([]);
  });

  test("finds feature.* tokens in a top-level string", () => {
    expect(findUnresolvedFeatureTokens("River: ${feature.comid}")).toEqual([
      "feature.comid",
    ]);
  });

  test("finds tokens nested inside an object", () => {
    expect(
      findUnresolvedFeatureTokens({
        river_id: "${feature.comid}",
        title: "Site ${feature.station_name}",
      }),
    ).toEqual(["feature.comid", "feature.station_name"]);
  });

  test("finds tokens nested inside an array", () => {
    expect(
      findUnresolvedFeatureTokens(["${feature.a}", { b: "${feature.b}" }]),
    ).toEqual(["feature.a", "feature.b"]);
  });

  test("deduplicates repeated tokens", () => {
    expect(
      findUnresolvedFeatureTokens({
        a: "${feature.x}",
        b: "${feature.x}/${feature.x}",
      }),
    ).toEqual(["feature.x"]);
  });

  test("supports keys with dots, spaces, and parens", () => {
    expect(
      findUnresolvedFeatureTokens("${feature.Mean Flow (m³/sec)}"),
    ).toEqual(["feature.Mean Flow (m³/sec)"]);
  });

  test("does NOT match non-feature ${...} tokens", () => {
    expect(findUnresolvedFeatureTokens("${other}")).toEqual([]);
    expect(
      findUnresolvedFeatureTokens({ a: "${plain}", b: "${feature.kept}" }),
    ).toEqual(["feature.kept"]);
  });

  test("safe to call repeatedly without leaking regex state", () => {
    // Defends against the global-regex `lastIndex` pitfall — if the helper
    // accidentally shared state across calls, the second call could miss
    // tokens depending on where the previous call left lastIndex.
    expect(findUnresolvedFeatureTokens("${feature.a}")).toEqual(["feature.a"]);
    expect(findUnresolvedFeatureTokens("${feature.b}")).toEqual(["feature.b"]);
    expect(findUnresolvedFeatureTokens("${feature.c}")).toEqual(["feature.c"]);
  });

  test("skips subtrees under `popupConfig` (deferred to the popup scope)", () => {
    // Map widget's args carry per-layer popupConfig. Those tokens belong
    // to the popup's own scope and must NOT gate the parent Map.
    const mapArgs = {
      // Map's own args have no feature.* tokens.
      baseMap: "https://example.com/basemap",
      layers: [
        {
          configuration: { type: "ImageLayer", props: { name: "Stations" } },
          popupConfig: {
            titleTemplate: "Site: ${feature.station_name}",
            gridItems: [
              {
                source: "geoglows_forecast_plot",
                args_string: '{"river_id":"${feature.comid}"}',
              },
            ],
          },
        },
      ],
    };
    expect(findUnresolvedFeatureTokens(mapArgs)).toEqual([]);
  });

  test("still finds tokens at non-skip keys when popupConfig is also present", () => {
    // If a parent-widget arg legitimately references feature.* (which is
    // the gate's whole point), the skip on popupConfig must NOT mask it.
    const args = {
      river_id: "${feature.comid}",
      popupConfig: {
        titleTemplate: "${feature.also_skipped}",
      },
    };
    expect(findUnresolvedFeatureTokens(args)).toEqual(["feature.comid"]);
  });

  test("skips a map layer's `labels` (resolved per feature at draw time)", () => {
    // A map layer's label template resolves inside the OpenLayers style
    // function, one feature at a time. If the gate saw it, every labeled
    // layer would flip the Map widget to `featurePending` and blank it.
    // Written at the path the layer editor saves it to: beside
    // `configuration.style`, under the map's `layers`.
    const mapArgs = {
      baseMap: "https://example.com/basemap",
      layers: [
        {
          configuration: {
            type: "VectorLayer",
            props: { name: "Stations" },
            labels: {
              template: "${feature.station} (${feature.elevation})",
              anchor: "top-center",
            },
          },
        },
      ],
    };
    expect(findUnresolvedFeatureTokens(mapArgs)).toEqual([]);
  });

  test("does NOT skip a `labels` under `layers` whose parent is not `configuration`", () => {
    // The scope pins the whole path, not just the `layers` ancestor: a key
    // named `labels` sitting anywhere else inside a map's layers is ordinary
    // args and must still gate the fetch.
    const mapArgs = {
      baseMap: "https://example.com/basemap",
      layers: [
        {
          configuration: {
            type: "VectorLayer",
            props: { name: "Stations", labels: "${feature.station}" },
          },
        },
      ],
    };
    expect(findUnresolvedFeatureTokens(mapArgs)).toEqual(["feature.station"]);
  });

  test("does NOT skip a `labels` outside a map's layers", () => {
    // The exemption means "a map layer's label configuration". `labels` is a
    // far more ordinary word than the other skip keys, and other
    // visualizations really do use it, so args that merely carry a key of the
    // same name must still gate on a real unresolved feature reference --
    // otherwise the token would reach the plugin as a literal.
    expect(
      findUnresolvedFeatureTokens({
        chart_title: "Timeseries",
        subplot_toggle: { labels: { 1: "${feature.station}" } },
      }),
    ).toEqual(["feature.station"]);
    // Even the exact parent key, with no `layers` ancestor above it.
    expect(
      findUnresolvedFeatureTokens({
        configuration: { labels: { template: "${feature.station}" } },
      }),
    ).toEqual(["feature.station"]);
  });

  test("still reports feature tokens outside both a layer's labels and popupConfig", () => {
    // Both directions of the guard on one object: the two exempt subtrees
    // stay exempt, and a sibling reference still gates the fetch.
    const mapArgs = {
      river_id: "${feature.comid}",
      layers: [
        {
          configuration: { labels: { template: "${feature.label_only}" } },
          popupConfig: { titleTemplate: "${feature.popup_only}" },
        },
      ],
    };
    expect(findUnresolvedFeatureTokens(mapArgs)).toEqual(["feature.comid"]);
  });
});

describe("findUnresolvedVariableInputTokens", () => {
  test("returns empty array for non-string/non-object inputs", () => {
    expect(findUnresolvedVariableInputTokens(undefined)).toEqual([]);
    expect(findUnresolvedVariableInputTokens(null)).toEqual([]);
    expect(findUnresolvedVariableInputTokens(42)).toEqual([]);
    expect(findUnresolvedVariableInputTokens(true)).toEqual([]);
  });

  test("returns empty array when no ${...} tokens are present", () => {
    expect(findUnresolvedVariableInputTokens("plain text")).toEqual([]);
    expect(findUnresolvedVariableInputTokens({ x: "no tokens here" })).toEqual(
      [],
    );
  });

  test("finds bare-name tokens in a top-level string", () => {
    expect(findUnresolvedVariableInputTokens("Hello ${Name}")).toEqual([
      "Name",
    ]);
  });

  test("finds feature.* tokens just like any other token", () => {
    // findUnresolvedVariableInputTokens is the superset walker — it captures
    // every ${...} reference, feature-scoped or not. Filtering happens at
    // the call site (checkForEmptyVariableInputs filters out feature.*).
    expect(findUnresolvedVariableInputTokens("${feature.comid}")).toEqual([
      "feature.comid",
    ]);
  });

  test("finds tokens nested inside an object", () => {
    expect(
      findUnresolvedVariableInputTokens({
        a: "${Foo}",
        b: "Bar = ${Bar}",
      }),
    ).toEqual(["Foo", "Bar"]);
  });

  test("finds tokens nested inside an array", () => {
    expect(findUnresolvedVariableInputTokens(["${A}", { b: "${B}" }])).toEqual([
      "A",
      "B",
    ]);
  });

  test("deduplicates repeated tokens", () => {
    expect(
      findUnresolvedVariableInputTokens({
        a: "${X}",
        b: "${X}/${X}",
      }),
    ).toEqual(["X"]);
  });

  test("supports variable names with spaces", () => {
    expect(findUnresolvedVariableInputTokens("${Start Time}")).toEqual([
      "Start Time",
    ]);
  });

  test("skips subtrees under `popupConfig` (deferred to the popup scope)", () => {
    // The core bug: popup-internal variable inputs (Start Time, End Time)
    // declared inside the popup must NOT surface at the host level.
    const mapArgs = {
      baseMap: "https://example.com/basemap",
      layers: [
        {
          configuration: { type: "ImageLayer", props: { name: "Stations" } },
          popupConfig: {
            mode: "modal",
            titleTemplate: "Site: ${feature.station_name}",
            gridItems: [
              {
                source: "some_plot",
                args_string:
                  '{"start_time":"${Start Time}","end_time":"${End Time}"}',
              },
            ],
          },
        },
      ],
    };
    expect(findUnresolvedVariableInputTokens(mapArgs)).toEqual([]);
  });

  test("still finds host-level tokens when popupConfig is also present", () => {
    // Skip applies ONLY to popupConfig — sibling host-level references
    // must still surface so the host gate can warn appropriately.
    const args = {
      baseMap: "${Host Base}",
      layers: [
        {
          popupConfig: {
            gridItems: [{ args_string: '{"start_time":"${Popup Var}"}' }],
          },
        },
      ],
    };
    expect(findUnresolvedVariableInputTokens(args)).toEqual(["Host Base"]);
  });

  test("skips a map layer's `labels` but still reports siblings", () => {
    // Same skip set as the feature scanner, so a variable input referenced
    // only by a label stays invisible to the empty-input check while a
    // sibling reference on the same widget still surfaces.
    const mapArgs = {
      baseMap: "${Host Base}",
      layers: [
        {
          configuration: {
            props: { name: "Stations" },
            labels: {
              template: "${Station Filter}: ${feature.station}",
            },
          },
        },
      ],
    };
    expect(findUnresolvedVariableInputTokens(mapArgs)).toEqual(["Host Base"]);
  });

  test("does NOT skip a `labels` under `layers` whose parent is not `configuration`", () => {
    // Same scoping check as the feature scanner: the skip keys are shared, so
    // the full path has to match for both.
    const mapArgs = {
      baseMap: "${Host Base}",
      layers: [
        {
          configuration: {
            props: { name: "Stations", labels: "${Station Filter}" },
          },
        },
      ],
    };
    expect(findUnresolvedVariableInputTokens(mapArgs)).toEqual([
      "Host Base",
      "Station Filter",
    ]);
  });

  test("does NOT skip a `labels` outside a map's layers", () => {
    // A variable input's `metadata.labels` is walked normally, so an unset
    // input referenced under it still surfaces to checkForEmptyVariableInputs
    // instead of being silently swallowed.
    expect(
      findUnresolvedVariableInputTokens({
        chart_title: "Timeseries",
        metadata: { labels: { 1: "${Some Input}" } },
      }),
    ).toEqual(["Some Input"]);
    // Even the exact parent key, with no `layers` ancestor above it.
    expect(
      findUnresolvedVariableInputTokens({
        configuration: { labels: { template: "${Some Input}" } },
      }),
    ).toEqual(["Some Input"]);
  });

  test("safe to call repeatedly without leaking regex state", () => {
    // Defends against the global-regex `lastIndex` pitfall shared with
    // findUnresolvedFeatureTokens.
    expect(findUnresolvedVariableInputTokens("${A}")).toEqual(["A"]);
    expect(findUnresolvedVariableInputTokens("${B}")).toEqual(["B"]);
    expect(findUnresolvedVariableInputTokens("${C}")).toEqual(["C"]);
  });
});

describe("toNumberOrEmpty", () => {
  it("parses a numeric value", () => {
    expect(toNumberOrEmpty("12.5")).toBe(12.5);
    expect(toNumberOrEmpty(0)).toBe(0);
  });

  it("gives back an empty string for anything unparseable", () => {
    // Empty rather than NaN: the value goes straight into a controlled input,
    // and NaN there renders as the literal text "NaN".
    expect(toNumberOrEmpty("abc")).toBe("");
    expect(toNumberOrEmpty("")).toBe("");
    expect(toNumberOrEmpty(undefined)).toBe("");
  });
});

describe("variable input publishing helpers", () => {
  it("normalizes initial values the way VariableInput publishes them", () => {
    expect(
      normalizeVariableInputValue({
        variable_options_source: "number",
        initial_value: "0.3",
      }),
    ).toBe(0.3);
    expect(
      normalizeVariableInputValue({
        variable_options_source: "checkbox",
        initial_value: null,
      }),
    ).toBe(false);
    expect(
      normalizeVariableInputValue({
        variable_options_source: "text",
        initial_value: null,
      }),
    ).toBeNull();
  });

  it("publishes nothing for an empty value but publishes 0 and false", () => {
    expect(getPublishedVariableInputValues("A", "")).toBeNull();
    expect(getPublishedVariableInputValues("A", null)).toBeNull();
    expect(getPublishedVariableInputValues("A", undefined)).toBeNull();
    expect(getPublishedVariableInputValues("A", 0)).toEqual({ A: 0 });
    expect(getPublishedVariableInputValues("A", false)).toEqual({ A: false });
  });

  it("spreads an object value's keys alongside the variable", () => {
    const range = { "Start Date": "a", "End Date": "b" };
    expect(getPublishedVariableInputValues("Range", range)).toEqual({
      Range: range,
      "Start Date": "a",
      "End Date": "b",
    });
  });

  it("finds the date format a variable input registers", () => {
    expect(
      getVariableInputDateFormat({
        variable_options_source: "date-range",
        metadata: { format: "MM/dd/yyyy" },
      }),
    ).toBe("MM/dd/yyyy");
    expect(
      getVariableInputDateFormat({
        variable_options_source: "slider",
        metadata: { dataType: "Date", outputFormat: "yyyy" },
      }),
    ).toBe("yyyy");
    expect(
      getVariableInputDateFormat({
        variable_options_source: "slider",
        metadata: { dataType: "Number" },
      }),
    ).toBeNull();
    expect(
      getVariableInputDateFormat({ variable_options_source: ["a"] }),
    ).toBeNull();
  });
});

describe("preloaded visualization cache", () => {
  afterEach(() => {
    clearPreloadedVisualizations();
    jest.restoreAllMocks();
  });

  it("keys a request by what it is built from, regardless of key order", () => {
    expect(
      buildPreloadedVisualizationKey({ source: "s", args: { a: 1, b: 2 } }),
    ).toBe(
      buildPreloadedVisualizationKey({ source: "s", args: { b: 2, a: 1 } }),
    );
    expect(
      buildPreloadedVisualizationKey({ source: "s", args: { a: 1 } }),
    ).not.toBe(buildPreloadedVisualizationKey({ source: "s", args: { a: 2 } }));
    // Only the referenced variables' values count.
    const key = (variableInputValues) =>
      buildPreloadedVisualizationKey({
        source: "s",
        args: { a: "${X}" },
        variableInputValues,
        tokens: ["X"],
      });
    expect(key({ X: 1, Y: 1 })).toBe(key({ X: 1, Y: 2 }));
    expect(key({ X: 1 })).not.toBe(key({ X: 2 }));
  });

  it("keys an array arg by its order, and descends into it", () => {
    // An args value is often a list -- a multi-select's selection, a bbox --
    // and order is meaningful in both. Serializing one as a plain object would
    // key [1, 2] and [2, 1] alike and hand the tile the wrong response.
    const key = (args) => buildPreloadedVisualizationKey({ source: "s", args });
    expect(key({ a: [1, 2] })).toBe(key({ a: [1, 2] }));
    expect(key({ a: [1, 2] })).not.toBe(key({ a: [2, 1] }));
    expect(key({ a: [1, 2] })).not.toBe(key({ a: [1, 2, 3] }));
    // Key order is normalized at every depth, inside a list as well as outside.
    expect(key({ a: [{ x: 1, y: 2 }] })).toBe(key({ a: [{ y: 2, x: 1 }] }));
    expect(key({ a: [{ x: 1 }] })).not.toBe(key({ a: [{ x: 2 }] }));
  });

  it("keys the values JSON cannot carry without collapsing them", () => {
    // JSON.stringify returns undefined rather than a string for these, so the
    // fallback is what keeps them from reading as the same key.
    const key = (args) => buildPreloadedVisualizationKey({ source: "s", args });
    expect(key({ a: undefined })).toBe(key({ a: null }));
    expect(key({ a: 1 })).not.toBe(key({ a: null }));
  });

  it("keys a request with no source or args without collapsing them", () => {
    // Neither is guaranteed: a key is built from whatever the grid item has,
    // and JSON.stringify gives nothing back for undefined, which would make
    // every such key identical.
    const bare = buildPreloadedVisualizationKey({});
    expect(bare).toBe(
      buildPreloadedVisualizationKey({ source: null, args: null }),
    );
    expect(bare).not.toBe(buildPreloadedVisualizationKey({ source: "s" }));
    expect(bare).not.toBe(buildPreloadedVisualizationKey({ args: {} }));
  });

  it("caches nothing for a grid item with no request id", () => {
    // A popup-nested item, or one not yet saved, has no uuid to key on. There
    // is nothing to hand back to later, so the preload simply does not cache
    // it -- rather than storing every such item under one shared key.
    expect(() =>
      setPreloadedVisualization(undefined, "key", Promise.resolve({})),
    ).not.toThrow();
    expect(takePreloadedVisualization(undefined, "key")).toBe(undefined);
    expect(takePreloadedVisualization(null, "key")).toBe(undefined);
  });

  it("keys an unset variable the same as one explicitly null", () => {
    // A referenced variable with no value yet is part of the key, as null, so
    // the request built before it was set does not match the one built after.
    const key = (variableInputValues) =>
      buildPreloadedVisualizationKey({
        source: "s",
        args: { a: "${X}" },
        variableInputValues,
        tokens: ["X"],
      });
    expect(key({})).toBe(key({ X: null }));
    expect(key(undefined)).toBe(key({ X: null }));
    // Explicitly null, which skips the default parameter: the variable inputs
    // context holds null until its provider mounts, and a key built then has
    // to match one built from an empty map rather than throwing.
    expect(key(null)).toBe(key({ X: null }));
    expect(key({})).not.toBe(key({ X: "set" }));
  });

  it("keys a referenced variable's date format as well as its value", () => {
    // The format decides what a date value resolves to, so two requests with
    // the same value and different formats are different requests.
    const key = (variableInputDateFormats) =>
      buildPreloadedVisualizationKey({
        source: "s",
        args: { a: "${When}" },
        variableInputValues: { When: "now-1D" },
        variableInputDateFormats,
        tokens: ["When"],
      });
    expect(key({ When: "YYYY-MM-DD" })).not.toBe(key({ When: "YYYY" }));
    expect(key({ When: "YYYY-MM-DD" })).not.toBe(key({}));
    expect(key({})).toBe(key(undefined));
    expect(key({})).toBe(key(null));
  });

  it("hands an entry out once, and only for the key it was built from", async () => {
    const response = { success: true };
    setPreloadedVisualization("uuid", "key", Promise.resolve(response));
    expect(takePreloadedVisualization("uuid", "other")).toBe(undefined);
    // A miss discards the entry: it was for a configuration now gone.
    expect(takePreloadedVisualization("uuid", "key")).toBe(undefined);

    setPreloadedVisualization("uuid", "key", Promise.resolve(response));
    await Promise.resolve();
    const entry = takePreloadedVisualization("uuid", "key");
    expect(entry.settled).toBe(true);
    await expect(entry.promise).resolves.toBe(response);
    expect(takePreloadedVisualization("uuid", "key")).toBe(undefined);
  });

  const preloadedResponse = {
    success: true,
    viz_type: "variable_input",
    data: {
      variable_name: "Station",
      initial_value: "ABC",
      variable_options_source: "text",
    },
  };

  const runGetVisualization = (overrides = {}) => {
    const setVizType = jest.fn();
    const setVizData = jest.fn();
    return getVisualization({
      setVizType,
      setVizData,
      sourceType: "variable_input",
      sourceArgs: { region: "text" },
      itemData: { source: "station_picker", args: {}, requestId: "uuid-1" },
      argsString: JSON.stringify({ region: "west" }),
      metadataString: "{}",
      variableInputValues: {},
      dashboardView: true,
      ...overrides,
    }).then(() => ({ setVizType, setVizData }));
  };

  const preload = (
    promise = Promise.resolve(preloadedResponse),
    args = { region: "west" },
    variableInputValues = {},
  ) =>
    setPreloadedVisualization(
      "uuid-1",
      buildPreloadedRequestKey({
        source: "station_picker",
        args,
        variableInputValues,
      }),
      promise,
    );

  it("serves a preloaded response to the tile once, then fetches", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockResolvedValue(preloadedResponse);
    preload();
    await Promise.resolve();

    const first = await runGetVisualization();
    expect(spy).not.toHaveBeenCalled();
    // No loader flash for a response that is already here.
    expect(first.setVizType.mock.calls.map((call) => call[0])).toEqual([
      "variableInput",
    ]);
    expect(first.setVizData).toHaveBeenCalledWith(
      expect.objectContaining({
        variable_name: "Station",
        initial_value: "ABC",
      }),
    );

    await runGetVisualization();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("awaits a preload still in flight, showing the loader meanwhile", async () => {
    const spy = jest.spyOn(appAPI, "getVisualizationData");
    let resolvePreload;
    preload(
      new Promise((resolve) => {
        resolvePreload = resolve;
      }),
    );

    const tile = runGetVisualization({ vizLoadingIcon: true });
    await Promise.resolve();
    resolvePreload(preloadedResponse);
    const { setVizType } = await tile;

    expect(spy).not.toHaveBeenCalled();
    expect(setVizType.mock.calls.map((call) => call[0])).toEqual([
      "loader",
      "variableInput",
    ]);
  });

  it("matches across date math resolved at different times", async () => {
    jest.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    try {
      const spy = jest.spyOn(appAPI, "getVisualizationData");
      const args = { region: "now-1D" };
      preload(Promise.resolve(preloadedResponse), args);
      jest.setSystemTime(new Date("2026-01-01T00:00:07Z"));

      await runGetVisualization({
        argsString: JSON.stringify(args),
        sourceArgs: { region: "date" },
      });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it("is not consumed outside the dashboard view", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockResolvedValue(preloadedResponse);
    preload();

    await runGetVisualization({ dashboardView: false });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(
      takePreloadedVisualization(
        "uuid-1",
        buildPreloadedRequestKey({
          source: "station_picker",
          args: { region: "west" },
        }),
      ),
    ).toBeDefined();
  });

  it("is bypassed, and discarded, on a refresh", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockResolvedValue(preloadedResponse);
    preload();

    await runGetVisualization({ refresh: true });
    expect(spy).toHaveBeenCalledTimes(1);
    await runGetVisualization();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("misses when the args differ from the preloaded ones", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockResolvedValue(preloadedResponse);
    preload();

    await runGetVisualization({
      argsString: JSON.stringify({ region: "east" }),
    });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("misses when a referenced variable's value differs", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockResolvedValue(preloadedResponse);
    preload(
      Promise.resolve(preloadedResponse),
      { region: "${Region}" },
      {
        Region: "west",
      },
    );

    await runGetVisualization({
      argsString: JSON.stringify({ region: "${Region}" }),
      variableInputValues: { Region: "east" },
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].args).toEqual({ region: "east" });
  });
});

describe("variable slices, ${name:offset:length}", () => {
  it("slices inline references, bash-style", () => {
    const result = updateObjectWithVariableInputs({
      args: {
        text: "Station ${Site:0:3}, suffix ${Site:3}, tail ${Site: -2}",
        middle: "${Word:2:-2}",
      },
      variableInputs: { Site: "123abc", Word: "forecasting" },
    });
    expect(result).toEqual({
      text: "Station 123, suffix abc, tail bc",
      middle: "recasti",
    });
  });

  it("an exactly-sliced reference is text, while a bare one keeps its type", () => {
    const result = updateObjectWithVariableInputs({
      args: { sliced: "${Year:0:2}", bare: "${Year}" },
      variableInputs: { Year: 2026 },
    });
    expect(result).toEqual({ sliced: "20", bare: 2026 });
  });

  it("slices a date input's formatted text, e.g. to its month", () => {
    const result = updateObjectWithVariableInputs({
      args: { month: "${Start:0:2}", year: "Year ${Start: -4}" },
      variableInputs: { Start: "06/15/2023" },
      variableInputDateFormats: { Start: "MM/dd/yyyy" },
    });
    expect(result).toEqual({ month: "06", year: "Year 2023" });
  });

  it("slices the formatted date where a plugin is sent ISO, which a bare token still gets", () => {
    const result = updateObjectWithVariableInputs({
      args: {
        month: "${Start:0:2}",
        year: "Year ${Start: -4}",
        start: "${Start}",
      },
      variableInputs: { Start: "06/15/2023" },
      variableInputDateFormats: { Start: "MM/dd/yyyy" },
      returnDatesAsLocalISO: true,
    });
    expect(result).toEqual({
      month: "06",
      year: "Year 2023",
      start: convertDatesToLocalISO(parseDate("06/15/2023", "MM/dd/yyyy")),
    });
  });

  it("slices a preset or an empty date as the text it is sent as", () => {
    const result = updateObjectWithVariableInputs({
      args: { preset: "${Latest:0:3}", empty: "[${Blank:0:2}]" },
      variableInputs: { Latest: "latest", Blank: "" },
      variableInputDateFormats: { Latest: "MM/dd/yyyy", Blank: "MM/dd/yyyy" },
      returnDatesAsLocalISO: true,
    });
    expect(result).toEqual({ preset: "lat", empty: "[]" });
  });

  it("`${name:-N}` is not a slice and resolves like an unknown name", () => {
    const result = updateObjectWithVariableInputs({
      args: { text: "[${Site:-3}]" },
      variableInputs: { Site: "123abc" },
    });
    expect(result.text).toBe("[]");
  });

  it("a variable whose own name looks like a slice is read whole", () => {
    const result = updateObjectWithVariableInputs({
      args: { text: "${Ratio:4}" },
      variableInputs: { Ratio: "abcdefg", "Ratio:4": "exact" },
    });
    expect(result.text).toBe("exact");
  });

  it("keeps a sliced feature token for the popup at host scope", () => {
    const result = updateObjectWithVariableInputs({
      args: { title: "${feature.name:0:4} at ${Site:0:3}" },
      variableInputs: { Site: "123abc" },
    });
    expect(result.title).toBe("${feature.name:0:4} at 123");
  });

  it("slices a feature token inside the popup scope", () => {
    const result = updateObjectWithVariableInputs({
      args: { title: "${feature.name:0:4}" },
      variableInputs: {
        "feature.name": "forecasting",
        __tethysdash_feature_scope__: true,
      },
    });
    expect(result.title).toBe("fore");
  });

  it("an empty-input check on a sliced reference checks the base input", () => {
    const argsString = JSON.stringify({ text: "${Site:0:3}" });
    expect(
      checkForEmptyVariableInputs({
        metadataString: "{}",
        argsString,
        variableInputValues: { Site: "123abc" },
      }),
    ).toBeNull();
    expect(
      checkForEmptyVariableInputs({
        metadataString: "{}",
        argsString,
        variableInputValues: { Site: "" },
      }),
    ).toEqual(["Site variable is empty"]);
  });
});

describe("findReferencedVariableInputNames", () => {
  it("strips slices and dedupes, keeping a name that is itself a token", () => {
    expect(
      findReferencedVariableInputNames(
        { a: "${Site:0:3} ${Site} ${Ratio:4} ${Date: -4}" },
        { "Ratio:4": "x" },
      ),
    ).toEqual(["Site", "Ratio:4", "Date"]);
  });

  it("reads every token as a possible slice when given no values", () => {
    expect(
      findReferencedVariableInputNames({ a: "${Site:0:3} ${Ratio:4}" }),
    ).toEqual(["Site", "Ratio"]);
  });

  it("keys a preload on the sliced input's value", () => {
    const key = (values) =>
      buildPreloadedRequestKey({
        source: "s",
        args: { a: "${Site:0:3}" },
        variableInputValues: values,
      });
    expect(key({ Site: "123abc" })).not.toBe(key({ Site: "456def" }));
  });

  it("substitutes an inline null as empty text", () => {
    const result = updateObjectWithVariableInputs({
      args: { text: "[${Gone}]" },
      variableInputs: { Gone: null },
    });
    expect(result.text).toBe("[]");
  });
});

describe("findUnresolvedFeatureTokens with transforms", () => {
  it("decides by the parsed name, keeping the token whole", () => {
    expect(
      findUnresolvedFeatureTokens({
        title: "${feature.name:0:3} ${Site:0:3} ${feature.id}",
      }),
    ).toEqual(["feature.name:0:3", "feature.id"]);
  });
});

describe("getVisualization's data request", () => {
  afterEach(() => jest.restoreAllMocks());

  const run = () => {
    const setVizType = jest.fn();
    const setVizData = jest.fn();
    return getVisualization({
      setVizType,
      setVizData,
      sourceType: "text",
      sourceArgs: { station: "text" },
      itemData: { source: "station_text", args: {}, requestId: "tile-uuid" },
      dashboardUUID: "dash-uuid",
      tileUUID: "tile-uuid",
      argsString: JSON.stringify({ station: "${Station}" }),
      metadataString: "{}",
      variableInputValues: { Station: "ABC" },
      dashboardView: true,
    }).then(() => ({ setVizType, setVizData }));
  };

  it("names the dashboard and the tile, and sends the resolved args only", async () => {
    const spy = jest.spyOn(appAPI, "getVisualizationData").mockResolvedValue({
      success: true,
      viz_type: "text",
      data: { text: "" },
    });

    await run();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toEqual({
      dashboard: "dash-uuid",
      tile: "tile-uuid",
      source: "station_text",
      args: { station: "ABC" },
      requestId: "tile-uuid",
    });
  });

  it("shows the server's refusal as the tile's error", async () => {
    jest.spyOn(appAPI, "getVisualizationData").mockResolvedValue({
      success: false,
      viz_type: null,
      data: {
        error:
          "This dashboard has changed. Reload it to see the latest version.",
      },
    });

    const { setVizType, setVizData } = await run();

    expect(setVizType).toHaveBeenLastCalledWith("vizError");
    expect(setVizData).toHaveBeenLastCalledWith({
      error: "This dashboard has changed. Reload it to see the latest version.",
    });
  });
});

/* eslint-disable no-template-curly-in-string */
describe("dataRequestArgs", () => {
  const rawArgs = {
    station: "${Station}",
    title: "Flow at ${Station}",
    filter: { ids: ["${Station}", "fixed"] },
    start: "now-1D",
    plot: "flow",
    api_key: "",
  };
  const resolvedArgs = {
    station: "USGS01",
    title: "Flow at USGS01",
    filter: { ids: ["USGS01", "fixed"] },
    start: "2026-11-22T00:00:00-07:00",
    plot: "flow",
    api_key: "",
  };
  const argTypes = {
    station: "text",
    title: "text",
    filter: "text",
    start: "date",
    plot: "text",
    api_key: "secret",
  };

  test("for anyone else, a tile sends its wired args and its date args, and nothing else", () => {
    expect(
      dataRequestArgs({
        rawArgs,
        resolvedArgs,
        argTypes,
        kind: "tile",
        allArgs: false,
      }),
    ).toEqual({
      station: "USGS01",
      title: "Flow at USGS01",
      filter: { ids: ["USGS01", "fixed"] },
      start: "2026-11-22T00:00:00-07:00",
    });
  });

  test("a dynamic layer resolves no dates, so sends a date arg only when it is wired", () => {
    expect(
      Object.keys(
        dataRequestArgs({
          rawArgs,
          resolvedArgs,
          argTypes,
          kind: "layer",
          allArgs: false,
        }),
      ),
    ).toEqual(["station", "title", "filter"]);
  });

  test("for a caller who may edit, every arg is sent, but never a blank secret, and a typed one is", () => {
    expect(
      dataRequestArgs({
        rawArgs,
        resolvedArgs,
        argTypes,
        kind: "tile",
        allArgs: true,
      }),
    ).toEqual({
      station: "USGS01",
      title: "Flow at USGS01",
      filter: { ids: ["USGS01", "fixed"] },
      start: "2026-11-22T00:00:00-07:00",
      plot: "flow",
    });
    expect(
      dataRequestArgs({
        rawArgs,
        resolvedArgs: { ...resolvedArgs, api_key: "typed" },
        argTypes,
        kind: "tile",
        allArgs: true,
      }).api_key,
    ).toBe("typed");
  });

  test("nothing is sent for no args, a secret left null, or an arg the saved args lack", () => {
    expect(dataRequestArgs({ kind: "tile", allArgs: true })).toEqual({});
    expect(
      dataRequestArgs({
        resolvedArgs: { api_key: null, plot: "flow" },
        argTypes,
        kind: "tile",
        allArgs: true,
      }),
    ).toEqual({ plot: "flow" });
    // Not in the saved args, so wired to nothing: the server runs it as saved.
    expect(
      dataRequestArgs({
        resolvedArgs: { plot: "flow" },
        argTypes,
        kind: "tile",
        allArgs: false,
      }),
    ).toEqual({});
  });

  test("every arg type containing date is a date", () => {
    expect(
      ["date", "date-hour", "date-range", "text", ["a"], undefined].map(
        isDateArgType,
      ),
    ).toEqual([true, true, true, false, false, false]);
  });
});
/* eslint-enable no-template-curly-in-string */

describe("secret args", () => {
  const SECRET = "typed-s3cret";

  test("secretArgNames lists the args typed secret", () => {
    expect(SECRET_ARG_TYPE).toBe("secret");
    expect(
      secretArgNames({ station: "text", api_key: "secret", token: "secret" }),
    ).toEqual(["api_key", "token"]);
    expect(secretArgNames({ layers: ["a", "b"] })).toEqual([]);
    expect(secretArgNames(undefined)).toEqual([]);
  });

  test("secretArgsBySource maps each listed plugin to its secret args", () => {
    const bySource = secretArgsBySource(
      [
        {
          label: "Plugins",
          options: [
            { source: "secret_plugin", args: { a: "text", key: "secret" } },
            { source: "plain_plugin", args: { a: "text" } },
          ],
        },
      ],
      [
        {
          label: "Layers",
          options: [{ source: "layer", args: { t: "secret" } }],
        },
      ],
      undefined,
    );

    expect([...bySource.keys()]).toEqual([
      "secret_plugin",
      "plain_plugin",
      "layer",
    ]);
    expect([...bySource.get("secret_plugin")]).toEqual(["key"]);
    expect(bySource.get("plain_plugin").size).toBe(0);
    expect([...bySource.get("layer")]).toEqual(["t"]);
    // A plugin that is not installed is not listed: nothing is known of it.
    expect(bySource.has("missing_plugin")).toBe(false);
  });

  test("secretArgsBySource skips an option that names no plugin source", () => {
    const bySource = secretArgsBySource([
      {
        label: "Default",
        options: [
          { value: "Text", label: "Text" },
          { source: "secret_plugin", args: { key: "secret" } },
        ],
      },
    ]);

    expect([...bySource.keys()]).toEqual(["secret_plugin"]);
  });

  test("secretArgStatus reads a place named without a layer as the tile's own, and no place as unset", () => {
    const isSecretStored = jest.fn(() => true);

    expect(
      secretArgStatus(
        { isSecretStored },
        { tile: "tile", arg: "key", source: "secret_plugin" },
      ),
    ).toBe("stored");
    expect(isSecretStored).toHaveBeenCalledWith({
      tile: "tile",
      layer: "",
      arg: "key",
      source: "secret_plugin",
    });
    expect(secretArgStatus()).toBe("unset");
  });

  test("secretPlaceKey names a place by tile in any case, layer and arg", () => {
    expect(secretPlaceKey({ tile: "Tile-A", arg: "api_key" })).toBe(
      secretPlaceKey({ tile: "tile-a", layer: "", arg: "api_key" }),
    );
    expect(
      secretPlaceKey({ tile: "tile-a", layer: "layer-1", arg: "token" }),
    ).not.toBe(secretPlaceKey({ tile: "tile-a", layer: "", arg: "token" }));
  });

  test("pendingSecretArgs gives a place's pending sets for its plugin only", () => {
    const pending = {
      a: {
        tile: "TILE",
        layer: "",
        arg: "api_key",
        source: "plugin_a",
        value: SECRET,
      },
      b: {
        tile: "tile",
        layer: "",
        arg: "other",
        source: "plugin_b",
        value: "for-another-plugin",
      },
      c: {
        tile: "tile",
        layer: "",
        arg: "cleared",
        source: "plugin_a",
        value: null,
      },
      d: {
        tile: "tile",
        layer: "layer-1",
        arg: "token",
        source: "plugin_a",
        value: "for-a-layer",
      },
    };

    expect(
      pendingSecretArgs(pending, {
        tile: "tile",
        layer: "",
        source: "plugin_a",
      }),
    ).toEqual({ api_key: SECRET });
    expect(
      pendingSecretArgs(pending, {
        tile: "tile",
        layer: "layer-1",
        source: "plugin_a",
      }),
    ).toEqual({ token: "for-a-layer" });
    expect(
      pendingSecretArgs(undefined, { tile: "tile", source: "plugin_a" }),
    ).toEqual({});
  });

  test("storedSecretArgs lists the args a place holds a stored secret for", () => {
    const stored = [
      { tile: "tile", layer: "", arg: "b_key" },
      { tile: "TILE", layer: "", arg: "a_key" },
      { tile: "tile", layer: "layer-1", arg: "token" },
      { tile: "other", layer: "", arg: "c_key" },
    ];
    expect(storedSecretArgs(stored, { tile: "tile", layer: "" })).toEqual([
      "a_key",
      "b_key",
    ]);
    expect(
      storedSecretArgs(stored, { tile: "tile", layer: "layer-1" }),
    ).toEqual(["token"]);
    expect(storedSecretArgs(undefined, { tile: "tile" })).toEqual([]);
  });

  describe("in a tile's data request", () => {
    const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";

    const captureDataRequests = (vizType = "text", data = { text: "ok" }) => {
      const bodies = [];
      server.use(
        rest.post(DATA_URL, async (req, res, ctx) => {
          bodies.push(await req.json());
          return res(
            ctx.status(200),
            ctx.json({ success: true, viz_type: vizType, data }),
          );
        }),
      );
      return bodies;
    };

    const request = (overrides) => {
      const itemData = { source: "secret_plugin", requestId: "request-id" };
      return {
        itemData,
        params: {
          setVizType: jest.fn(),
          setVizData: jest.fn(),
          sourceType: "text",
          sourceArgs: { station: "text", api_key: "secret" },
          itemData,
          dashboardUUID: "dash-uuid",
          tileUUID: "tile-uuid",
          metadataString: "{}",
          argsString: JSON.stringify({ station: "A", api_key: "" }),
          variableInputValues: {},
          ...overrides,
        },
      };
    };

    test("an editor's request sends the secret entered for the tile, which the tile's args never hold", async () => {
      const bodies = captureDataRequests();
      const { itemData, params } = request({
        secretArgs: { api_key: SECRET },
        allArgs: true,
      });

      await getVisualization(params);

      expect(bodies).toEqual([
        {
          dashboard: "dash-uuid",
          tile: "tile-uuid",
          source: "secret_plugin",
          args: { station: "A", api_key: SECRET },
          requestId: "request-id",
          allArgs: true,
        },
      ]);
      expect(itemData.args).toEqual({ station: "A", api_key: "" });
    });

    test("a viewer's request sends only the wired and date args, and an editor's every arg, saying so", async () => {
      const bodies = captureDataRequests();
      const withWiring = (allArgs) =>
        request({
          sourceArgs: { station: "text", plot: "text", start: "date" },
          argsString: JSON.stringify({
            // eslint-disable-next-line no-template-curly-in-string
            station: "${Station}",
            plot: "flow",
            start: "2026-11-01",
          }),
          variableInputValues: { Station: "USGS01" },
          allArgs,
        }).params;

      await getVisualization(withWiring(false));
      await getVisualization(withWiring(true));

      expect(bodies.map((body) => Object.keys(body.args).sort())).toEqual([
        ["start", "station"],
        ["plot", "start", "station"],
      ]);
      expect(bodies[0].args.station).toBe("USGS01");
      expect(bodies.map((body) => body.allArgs)).toEqual([undefined, true]);
    });

    test("a request with no secret entered leaves the secret arg out, which runs the stored one", async () => {
      const bodies = captureDataRequests();

      await getVisualization(request({ secretArgs: {}, allArgs: true }).params);
      await getVisualization(request().params);

      // For a caller who may edit every other arg goes; for anyone else only
      // the wired ones, and the station is not wired.
      expect(bodies.map((body) => body.args)).toEqual([{ station: "A" }, {}]);
    });

    test("a plugin that takes a secret never has its image cached", async () => {
      clearImageVizCache();
      const bodies = captureDataRequests("image", "image_path");
      const imageRequest = (secretArgs) =>
        request({ sourceType: "image", secretArgs }).params;

      await getVisualization(imageRequest({ api_key: SECRET }));
      await getVisualization(imageRequest({ api_key: "another-secret" }));
      await getVisualization(imageRequest(undefined));

      expect(bodies.map((body) => body.args.api_key)).toEqual([
        SECRET,
        "another-secret",
        undefined,
      ]);
      expect(
        getCachedImageViz(
          buildImageVizCacheKey({
            source: "secret_plugin",
            args: { station: "A", api_key: "" },
          }),
        ),
      ).toBeUndefined();
    });
  });
});
