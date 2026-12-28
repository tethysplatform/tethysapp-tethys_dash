import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import VectorLayer from "ol/layer/Vector.js";
import VectorSource from "ol/source/Vector.js";
import Feature from "ol/Feature.js";
import Point from "ol/geom/Point.js";
import LayersControl, {
  SHOW_IN_LAYER_CONTROL,
} from "components/map/LayersControl";
import { WebsocketContext } from "components/contexts/WebSocketContext";
import { makeMapDiv } from "__tests__/utilities/mapDiv";
import { cssOf } from "__tests__/utilities/styledCss";
import { createSnapLayer } from "components/map/snapping";
import { ANNOTATION_GROUP_KEY } from "components/map/annotationGroups";

test("LayersControl update layers", async () => {
  let visualizationRef;
  let updater;

  // map object is not defined yet
  visualizationRef = { current: undefined };
  updater = null;
  const { rerender } = render(
    <LayersControl updater={updater} visualizationRef={visualizationRef} />,
  );
  const showLayersButton = await screen.findByLabelText("Show Layers Control");
  fireEvent.click(showLayersButton);

  const mapLayersDiv = await screen.findByLabelText("Map Layers");
  // eslint-disable-next-line
  expect(mapLayersDiv.children.length).toBe(0);

  const mockedImageArcGISLayerProps = { name: "ImageArcGISLayer" };
  const getVisibleMock = jest.fn();
  const setVisibleMock = jest.fn();
  const mockedImageArcGISLayer = {
    get: jest.fn((key) => mockedImageArcGISLayerProps[key]),
    getZIndex: () => undefined,
    getVisible: getVisibleMock,
    setVisible: setVisibleMock,
  };

  const mockGetArray = jest.fn();
  mockGetArray.mockReturnValue([mockedImageArcGISLayer]);
  const mockGetLayers = {
    getArray: mockGetArray,
  };
  visualizationRef = {
    current: {
      getLayers: jest.fn(() => mockGetLayers),
    },
  };

  updater = true;
  rerender(
    <LayersControl updater={updater} visualizationRef={visualizationRef} />,
  );
  // eslint-disable-next-line
  expect(mapLayersDiv.children.length).toBe(1);
  expect(getVisibleMock).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("ImageArcGISLayer")).toBeInTheDocument();

  const setVisibleCheckbox = await screen.findByLabelText(
    "ImageArcGISLayer Set Visible",
  );
  fireEvent.click(setVisibleCheckbox);
  expect(setVisibleCheckbox.checked).toEqual(false);
  expect(setVisibleMock).toHaveBeenCalledTimes(1);

  const mockedLayerProps = {};
  const mockedLayer = {
    get: jest.fn((key) => mockedLayerProps[key]),
    getZIndex: () => undefined,
    getVisible: jest.fn(),
    setVisible: jest.fn(),
  };
  mockGetArray.mockReturnValue([mockedLayer]);
  rerender(
    <LayersControl updater={!updater} visualizationRef={visualizationRef} />,
  );
  expect(screen.queryByText("ImageArcGISLayer")).not.toBeInTheDocument();
  expect(await screen.findByText("Layer 1")).toBeInTheDocument();

  const closeLayersButton = await screen.findByLabelText(
    "Close Layers Control",
  );
  fireEvent.click(closeLayersButton);
  expect(screen.queryByText("Layer 1")).not.toBeInTheDocument();
});

test("LayersControl leaves the snap preview out of the list", async () => {
  const roadsProps = { name: "Roads" };
  const roads = {
    get: (key) => roadsProps[key],
    getZIndex: () => undefined,
    getVisible: () => true,
    setVisible: jest.fn(),
  };
  const visualizationRef = {
    current: {
      getLayers: () => ({ getArray: () => [roads, createSnapLayer()] }),
    },
  };
  render(<LayersControl updater={false} visualizationRef={visualizationRef} />);
  fireEvent.click(await screen.findByLabelText("Show Layers Control"));

  expect(await screen.findByText("Roads")).toBeInTheDocument();
  expect(screen.queryByText("Snap Preview")).not.toBeInTheDocument();
  expect(screen.queryByText("Layer 2")).not.toBeInTheDocument();
});

// On main the floor was a plain 13vw. A percentage of the wrapper, which is
// only as wide as the panel, would leave the floor at the panel's own content
// width -- so it is measured against the map's control overlay instead.
test("LayersControl opens at least 13vw wide, never past its column", async () => {
  const visualizationRef = {
    current: { getLayers: () => ({ getArray: () => [] }) },
  };
  render(<LayersControl updater={false} visualizationRef={visualizationRef} />);
  fireEvent.click(await screen.findByLabelText("Show Layers Control"));

  const panel = screen.getByLabelText("Layers Control");
  expect(cssOf(panel)).toMatch(/min-width:\s*min\(13vw,\s*calc\(50cqw/);
  // The close button sits over the panel's top right corner.
  expect(screen.getByText("Map Layers", { selector: "b" })).toHaveStyle(
    "padding-right: 1.5rem",
  );
});

test("LayersControl shows a layer's title, and leaves out a layer that asks to be", async () => {
  const layer = (props) => ({
    get: (key) => props[key],
    getZIndex: () => undefined,
    getVisible: () => true,
    setVisible: jest.fn(),
  });
  const visualizationRef = {
    current: {
      getLayers: () => ({
        getArray: () => [
          layer({ name: "Roads" }),
          layer({ name: "Marker", title: "Clicked location" }),
          layer({
            name: "Highlighted Layer",
            title: "Selected feature",
            [SHOW_IN_LAYER_CONTROL]: false,
          }),
        ],
      }),
    },
  };
  render(<LayersControl updater={false} visualizationRef={visualizationRef} />);
  fireEvent.click(await screen.findByLabelText("Show Layers Control"));

  expect(await screen.findByText("Roads")).toBeInTheDocument();
  expect(screen.getByText("Clicked location")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Clicked location Set Visible"),
  ).toBeInTheDocument();
  expect(screen.queryByText("Marker")).not.toBeInTheDocument();
  expect(screen.queryByText("Selected feature")).not.toBeInTheDocument();
  expect(screen.queryByText("Highlighted Layer")).not.toBeInTheDocument();
});

// --- Runtime dynamic_map_layer progress + error indicators ------------------

function makeRuntimeOlLayer({
  name = "Runtime Layer",
  layerId = "layer-1",
  visible = true,
}) {
  const props = { name, layerId };
  return {
    get: (key) => props[key],
    getZIndex: () => undefined,
    getVisible: () => visible,
    setVisible: jest.fn(),
  };
}

function mountLayersControl({
  olLayer,
  runtimeLayerState = {},
  // The merged layer status, as visualizations/Map.js supplies it. Dropping it
  // here is what hid a failure being reported twice: without it the panel only
  // ever saw one of its two sources.
  layerStatus = {},
  websocketValue = {},
  expanded = true,
}) {
  const mockGetLayers = { getArray: () => [olLayer] };
  const visualizationRef = {
    current: { getLayers: () => mockGetLayers },
  };
  const { rerender } = render(
    <WebsocketContext.Provider value={websocketValue}>
      <LayersControl
        visualizationRef={visualizationRef}
        runtimeLayerState={runtimeLayerState}
        layerStatus={layerStatus}
        updater={false}
      />
    </WebsocketContext.Provider>,
  );
  if (expanded) {
    const toggle = screen.queryByLabelText("Show Layers Control");
    if (toggle) fireEvent.click(toggle);
  }
  return { rerender, visualizationRef };
}

test("LayersControl reports no loading state -- the map banner owns that", async () => {
  // This panel is collapsed by default, so a hairline bar inside it was the
  // least visible place to say a layer is working. Loading is reported by the
  // map's banner instead; the panel keeps only what is layer-specific and
  // actionable, which is the failure and its retry.
  const olLayer = makeRuntimeOlLayer({ layerId: "layer-1" });
  const getMessageForRequest = jest.fn(() =>
    JSON.stringify({ percentageComplete: 42 }),
  );

  mountLayersControl({
    olLayer,
    runtimeLayerState: { errorsByLayerId: {}, retry: jest.fn() },
    websocketValue: { getMessageForRequest },
    layerStatus: { "Runtime Layer": { state: "loading" } },
  });

  expect(
    await screen.findByLabelText("Runtime Layer Set Visible"),
  ).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("LayersControl hides progress bar once an error is recorded", async () => {
  const olLayer = makeRuntimeOlLayer({ layerId: "layer-1" });
  const getMessageForRequest = jest.fn(() =>
    JSON.stringify({ percentageComplete: 50 }),
  );

  mountLayersControl({
    olLayer,
    runtimeLayerState: {
      errorsByLayerId: {
        "layer-1": { message: "boom", kind: "error" },
      },
      retry: jest.fn(),
    },
    websocketValue: { getMessageForRequest },
  });

  // Error badge visible; nothing reports loading here any more.
  expect(await screen.findByRole("alert")).toHaveTextContent("boom");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

test("LayersControl reports a runtime failure once, not twice", async () => {
  // The merged layer status is where a runtime fetch's failure already
  // arrives, so the panel sees the same message from two directions. Reading
  // both printed every dynamic layer's error twice, one badge under the other.
  const olLayer = makeRuntimeOlLayer({ layerId: "layer-1" });
  const message = 'GeoTIFF layer "test" failed to fetch the file.';

  mountLayersControl({
    olLayer,
    runtimeLayerState: {
      errorsByLayerId: { "layer-1": { message, kind: "error" } },
    },
    layerStatus: { "Runtime Layer": { state: "error", message } },
  });

  const badges = await screen.findAllByRole("alert");
  expect(badges).toHaveLength(1);
  expect(badges[0]).toHaveTextContent(message);
});

test("LayersControl shows a failure message with no action on it", async () => {
  const olLayer = makeRuntimeOlLayer({ layerId: "layer-1" });

  mountLayersControl({
    olLayer,
    runtimeLayerState: {
      errorsByLayerId: {
        "layer-1": { message: "Plugin not available", kind: "unavailable" },
      },
    },
  });

  // The map's banner reports which layers failed and why; this repeats it
  // against the layer it belongs to. There is nothing to click -- a failed
  // layer is recovered by reloading, not from inside this panel.
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Plugin not available",
  );
  expect(
    screen.queryByRole("button", { name: /retry/i }),
  ).not.toBeInTheDocument();
});

test("LayersControl renders static (non-runtime) layers without progress or error UI", async () => {
  const staticLayer = {
    get: (key) => (key === "name" ? "Static Layer" : undefined),
    getZIndex: () => undefined,
    getVisible: () => true,
    setVisible: jest.fn(),
  };
  mountLayersControl({
    olLayer: staticLayer,
    runtimeLayerState: undefined,
    websocketValue: { getMessageForRequest: jest.fn() },
  });
  expect(await screen.findByText("Static Layer")).toBeInTheDocument();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

describe("LayersControl zoom to layer", () => {
  test("fits the map's view to the layer's extent", async () => {
    const fit = jest.fn();
    const olLayer = {
      get: (key) => (key === "name" ? "Wells" : undefined),
      getZIndex: () => undefined,
      getVisible: () => true,
      setVisible: jest.fn(),
      getSource: () => ({
        getFeatures: () => [],
        getExtent: () => [0, 0, 100, 100],
      }),
    };
    // One view object: zoomToLayer refuses to fit if the map's view was
    // replaced while the extent was being read.
    const view = {
      fit,
      getProjection: () => ({ getCode: () => "EPSG:3857" }),
      getMaxZoom: () => 28,
      calculateExtent: () => [0, 0, 400, 300],
      getResolution: () => 1,
    };
    const visualizationRef = {
      current: {
        getLayers: () => ({ getArray: () => [olLayer] }),
        getView: () => view,
        getSize: () => [400, 300],
      },
    };
    render(<LayersControl visualizationRef={visualizationRef} updater />);
    fireEvent.click(await screen.findByLabelText("Show Layers Control"));

    const button = await screen.findByLabelText("Wells Zoom to Layer");
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(fit).toHaveBeenCalledWith(
        [0, 0, 100, 100],
        expect.objectContaining({ size: [400, 300] }),
      ),
    );
  });

  test("is disabled for a layer that cannot report its extent", async () => {
    // e.g. an image WMS layer, drawn one viewport at a time by its server.
    mountLayersControl({
      olLayer: {
        get: (key) => (key === "name" ? "WMS" : undefined),
        getZIndex: () => undefined,
        getVisible: () => true,
        setVisible: jest.fn(),
        getSource: () => ({}),
      },
    });
    expect(await screen.findByLabelText("WMS Zoom to Layer")).toBeDisabled();
  });
});

describe("LayersControl height cap", () => {
  // The two floating controls are visually symmetric siblings on the same map,
  // so they must size by the same rule. jsdom does no layout; the declared
  // max-height is what is pinned here.
  beforeEach(() => {
    window.innerHeight = 2000;
  });
  const renderExpanded = async (mapDivRef) => {
    render(
      <LayersControl
        updater={null}
        visualizationRef={{ current: undefined }}
        mapDivRef={mapDivRef}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Show Layers Control"));
    return screen.findByLabelText("Layers Control");
  };

  test("caps at three quarters of the map div, matching the legend", async () => {
    expect(await renderExpanded({ current: makeMapDiv(800) })).toHaveStyle({
      maxHeight: "600px",
    });
  });

  test("falls back to the viewport cap with no map div to measure", async () => {
    expect(await renderExpanded(undefined)).toHaveStyle({ maxHeight: "35vh" });
  });

  test("leaves the collapsed control uncapped at its fixed size", async () => {
    render(
      <LayersControl
        updater={null}
        visualizationRef={{ current: undefined }}
        mapDivRef={{ current: makeMapDiv(800) }}
      />,
    );
    expect(await screen.findByLabelText("Layers Control")).toHaveStyle({
      maxHeight: "none",
      height: "40px",
    });
  });
});

describe("LayersControl annotation groups", () => {
  // A stub layer whose visibility really changes, so a click on one row can be
  // checked against the others.
  const stubLayer = (props) => {
    let visible = true;
    return {
      get: (key) => props[key],
      getZIndex: () => undefined,
      getVisible: () => visible,
      setVisible: jest.fn((value) => {
        visible = value;
      }),
    };
  };
  const groupLayer = (title) =>
    stubLayer({
      name: `annotation-group:${title}`,
      title,
      [ANNOTATION_GROUP_KEY]: title,
    });
  const openWith = async (layers) => {
    const visualizationRef = {
      current: { getLayers: () => ({ getArray: () => layers }) },
    };
    render(
      <LayersControl updater={false} visualizationRef={visualizationRef} />,
    );
    fireEvent.click(await screen.findByLabelText("Show Layers Control"));
  };

  it("lists groups in their own Annotations section below the map layers", async () => {
    await openWith([
      stubLayer({ name: "Stations" }),
      groupLayer("Flood notes"),
      groupLayer("Site visits"),
    ]);

    const mapSection = screen.getByLabelText("Map Layers");
    const annotationSection = screen.getByLabelText("Annotations");
    expect(within(mapSection).getByText("Stations")).toBeInTheDocument();
    expect(within(mapSection).queryByText("Flood notes")).toBeNull();
    expect(
      within(annotationSection)
        .getAllByRole("checkbox")
        .map((box) => box.getAttribute("aria-label")),
    ).toEqual(["Site visits Set Visible", "Flood notes Set Visible"]);
    expect(screen.getByText("Annotations", { selector: "b" })).toBeVisible();
    // The section follows the map layers in the panel.
    expect(
      mapSection.compareDocumentPosition(annotationSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no Annotations section for a map without groups", async () => {
    await openWith([stubLayer({ name: "Stations" })]);
    expect(await screen.findByText("Stations")).toBeInTheDocument();
    expect(screen.queryByLabelText("Annotations")).toBeNull();
    expect(screen.queryByText("Annotations")).toBeNull();
  });

  it("toggles a group without touching a map layer of the same name", async () => {
    const stations = stubLayer({ name: "Stations" });
    const stationNotes = groupLayer("Stations");
    await openWith([stations, stationNotes]);

    const groupBox = within(
      screen.getByLabelText("Annotations"),
    ).getByLabelText("Stations Set Visible");
    const layerBox = within(screen.getByLabelText("Map Layers")).getByLabelText(
      "Stations Set Visible",
    );
    fireEvent.click(groupBox);

    expect(groupBox.checked).toBe(false);
    expect(stationNotes.setVisible).toHaveBeenLastCalledWith(false);
    expect(layerBox.checked).toBe(true);
    expect(stations.setVisible).not.toHaveBeenCalled();
  });

  it("offers zoom to a group's annotations", async () => {
    const notes = new VectorLayer({
      source: new VectorSource({
        features: [new Feature(new Point([0, 0]))],
      }),
      properties: {
        name: "annotation-group:Flood notes",
        title: "Flood notes",
        [ANNOTATION_GROUP_KEY]: "Flood notes",
      },
    });
    await openWith([notes]);
    expect(
      within(screen.getByLabelText("Annotations")).getByLabelText(
        "Flood notes Zoom to Layer",
      ),
    ).toBeEnabled();
  });
});

describe("LayersControl order", () => {
  const olLayer = (name, zIndex, properties = {}) =>
    new VectorLayer({
      source: new VectorSource(),
      zIndex,
      properties: { ...(name && { name }), ...properties },
    });
  const controlFor = (layers, updater = false) => (
    <LayersControl
      updater={updater}
      visualizationRef={{
        current: { getLayers: () => ({ getArray: () => layers }) },
      }}
    />
  );
  const rowsIn = (section) =>
    within(screen.getByLabelText(section))
      .getAllByRole("checkbox")
      .map((box) => box.getAttribute("aria-label").replace(" Set Visible", ""));
  const open = async () =>
    fireEvent.click(await screen.findByLabelText("Show Layers Control"));

  it("lists the top-drawn layer first, whatever order layers loaded in", async () => {
    render(
      controlFor([
        olLayer("Gauges", 3),
        olLayer("Basemap", 0),
        olLayer("Marker", 99, { title: "Clicked location" }),
        olLayer("Raster", 1),
        olLayer("Rivers", 2),
      ]),
    );
    await open();

    expect(rowsIn("Map Layers")).toEqual([
      "Clicked location",
      "Gauges",
      "Rivers",
      "Raster",
      "Basemap",
    ]);
  });

  it("follows a reordered layer table", async () => {
    const rivers = olLayer("Rivers", 1);
    const gauges = olLayer("Gauges", 2);
    const { rerender } = render(controlFor([rivers, gauges]));
    await open();
    expect(rowsIn("Map Layers")).toEqual(["Gauges", "Rivers"]);

    rivers.setZIndex(2);
    gauges.setZIndex(1);
    rerender(controlFor([rivers, gauges], true));

    expect(rowsIn("Map Layers")).toEqual(["Rivers", "Gauges"]);
  });

  it("puts the later of two layers sharing a zIndex first, as the map draws them", async () => {
    // No zIndex counts as 0.
    render(controlFor([olLayer("First", undefined), olLayer("Second", 0)]));
    await open();

    expect(rowsIn("Map Layers")).toEqual(["Second", "First"]);
  });

  it("orders annotation groups the same way in their own section", async () => {
    const group = (title, zIndex) =>
      olLayer(`annotation-group:${title}`, zIndex, {
        title,
        [ANNOTATION_GROUP_KEY]: title,
      });
    render(
      controlFor([
        group("Site visits", 3),
        olLayer("Rivers", 1),
        group("Flood notes", 2),
      ]),
    );
    await open();

    expect(rowsIn("Map Layers")).toEqual(["Rivers"]);
    expect(rowsIn("Annotations")).toEqual(["Site visits", "Flood notes"]);
  });

  it("keeps an unnamed layer's name and checkbox on its own layer", async () => {
    const bottom = olLayer(undefined, 1);
    const top = olLayer(undefined, 2);
    render(controlFor([bottom, top]));
    await open();
    expect(rowsIn("Map Layers")).toEqual(["Layer 2", "Layer 1"]);

    fireEvent.click(screen.getByLabelText("Layer 1 Set Visible"));

    expect(bottom.getVisible()).toBe(false);
    expect(top.getVisible()).toBe(true);
    expect(screen.getByLabelText("Layer 1 Set Visible")).not.toBeChecked();
    expect(screen.getByLabelText("Layer 2 Set Visible")).toBeChecked();
  });
});
