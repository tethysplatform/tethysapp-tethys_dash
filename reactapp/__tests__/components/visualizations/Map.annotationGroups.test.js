import { act, render, waitFor } from "@testing-library/react";
import OlMap from "ol/Map";
import View from "ol/View";
import MapVisualization from "components/visualizations/Map";
import {
  AppContext,
  DataViewerModeContext,
  LayoutContext,
  TabContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import MapContextProvider from "components/contexts/MapContext";
import { ANNOTATION_GROUP_KEY } from "components/map/annotationGroups";

global.ResizeObserver = require("resize-observer-polyfill");

// What the visualization hands the map, read directly from a stand-in map
// component, as in Map.labels.test.js.
const receivedLayers = { current: null };
const receivedProps = { current: null };
jest.mock("components/map/Map", () => {
  /* eslint-disable react/prop-types -- a test stand-in, not a component. */
  const MockMapComponent = (props) => {
    receivedLayers.current = props.layers;
    receivedProps.current = props;
    return <div data-testid="mock-map" />;
  };
  /* eslint-enable react/prop-types */
  return MockMapComponent;
});

const stationsLayer = () => ({
  configuration: {
    type: "VectorLayer",
    props: {
      name: "Stations",
      source: { type: "GeoJSON", props: {}, geojson: "stations.json" },
    },
  },
});

const groups = [
  {
    name: "Flood notes",
    defaults: { lineColor: "#0000ff" },
    items: [{ id: "a1", kind: "text", coordinates: [-105, 40], text: "Gauge" }],
  },
  { name: "Site visits", defaults: {}, items: [] },
];

// `layers` stands for one fetch's saved layers: a refetch hands new objects.
// `annotationEditing` is what the data viewer gives its preview map.
const tree = (
  annotationGroups,
  layers = [stationsLayer()],
  { annotationEditing, refreshCount = 0, baseMap, visualizationRef } = {},
) => (
  <AppContext.Provider value={{ sessionNonce: "test-nonce" }}>
    <LayoutContext.Provider value={{ uuid: "dashboard-uuid" }}>
      <DataViewerModeContext.Provider value={{ inDataViewerMode: false }}>
        <VariableInputsContext.Provider
          value={{
            variableInputValues: {},
            variableInputDateFormats: {},
            setVariableInputValues: jest.fn(),
          }}
        >
          <TabContext.Provider value={{ activeTabId: "tab-1" }}>
            <MapContextProvider>
              <MapVisualization
                mapConfig={{}}
                mapExtent={{}}
                layers={layers}
                annotationGroups={annotationGroups}
                annotationEditing={annotationEditing}
                refreshCount={refreshCount}
                baseMap={baseMap}
                visualizationRef={visualizationRef}
              />
            </MapContextProvider>
          </TabContext.Provider>
        </VariableInputsContext.Provider>
      </DataViewerModeContext.Provider>
    </LayoutContext.Provider>
  </AppContext.Provider>
);

const renderMap = (annotationGroups) => render(tree(annotationGroups));

// No base map is configured, so every config handed down is a layer's.
const nonBaseLayers = () => receivedLayers.current ?? [];

beforeEach(() => {
  receivedLayers.current = null;
  receivedProps.current = null;
});

test("annotation groups are drawn after the map's layers, in group order", async () => {
  renderMap(groups);
  await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));

  const [stations, flood, visits] = nonBaseLayers();
  expect(stations.props.name).toBe("Stations");
  expect(flood.props.title).toBe("Flood notes");
  expect(flood.props[ANNOTATION_GROUP_KEY]).toBe("Flood notes");
  expect(flood.props.source.type).toBe("Annotations");
  expect(flood.annotations.items).toEqual(groups[0].items);
  expect(visits.props.title).toBe("Site visits");
  expect(stations.props.zIndex).toBeLessThan(flood.props.zIndex);
  expect(flood.props.zIndex).toBeLessThan(visits.props.zIndex);
});

// The layer pass writes into the configs it prepares (each layer's zIndex, its
// resolved files). A refetch bringing the same layers must still compare equal:
// otherwise the map is handed new configs and rebuilds every vector layer,
// downloading each one's features again.
describe("a refetch that brings the same layers", () => {
  const settle = () =>
    act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  const copy = (value) => JSON.parse(JSON.stringify(value));

  it("hands the map nothing new after the first load", async () => {
    const view = render(tree(groups));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));
    const published = receivedLayers.current;

    view.rerender(tree(copy(groups)));
    await settle();

    expect(receivedLayers.current).toBe(published);
  });

  it("hands the map nothing new after an annotation edit", async () => {
    const saved = [stationsLayer()];
    const view = render(tree(groups, saved));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));
    // An edit changes only the settings, so the same fetch's layers stay.
    const edited = [{ ...groups[0], defaults: { lineColor: "#ff0000" } }];
    view.rerender(tree(edited, saved));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(2));
    const published = receivedLayers.current;

    view.rerender(tree(copy(edited)));
    await settle();

    expect(receivedLayers.current).toBe(published);
  });

  // A variable that both a layer plugin's args and an annotation's text use:
  // the refetch brings the plugin's args unresolved, so every layer arrives
  // unchanged, while the annotation's text has changed.
  const [flood, visits] = groups;
  const withText = (text) => [
    { ...flood, items: [{ ...flood.items[0], text }] },
    visits,
  ];

  it("keeps the configs of unchanged layers beside an annotation change", async () => {
    const view = render(tree(groups));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));
    const [stations] = receivedLayers.current;

    // Twice: the second pass reuses what the first one handed the map.
    for (const text of ["Gauge 2", "Gauge 3"]) {
      view.rerender(tree(withText(text)));
      await waitFor(() =>
        expect(nonBaseLayers()[1].annotations.items[0].text).toBe(text),
      );
      expect(nonBaseLayers()[0]).toBe(stations);
    }
  });

  // The base map coming renumbers every layer's zIndex, and the map gives a
  // layer it keeps no new one.
  it("hands the map the layers as they arrived when the base map comes", async () => {
    const view = render(tree(groups));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));

    const refetched = [stationsLayer()];
    view.rerender(
      tree(withText("Gauge 2"), refetched, {
        baseMap:
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer",
      }),
    );

    await waitFor(() =>
      expect(receivedLayers.current).toContain(refetched[0].configuration),
    );
  });

  it("hands a changed layer its new config, keeping the one beside it", async () => {
    const rivers = (file) => ({
      configuration: {
        type: "VectorLayer",
        props: {
          name: "Rivers",
          source: { type: "GeoJSON", props: {}, geojson: file },
        },
      },
    });
    const view = render(
      tree(undefined, [stationsLayer(), rivers("rivers.json")]),
    );
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(2));
    const [stations] = receivedLayers.current;

    const refetched = [stationsLayer(), rivers("rivers-2.json")];
    view.rerender(tree(undefined, refetched));
    await waitFor(() =>
      expect(nonBaseLayers()[1]).toBe(refetched[1].configuration),
    );

    expect(nonBaseLayers()[0]).toBe(stations);
  });

  // A refresh is meant to rebuild the vector layers, which download their
  // features again.
  it("hands the map the refetched configs on a refresh", async () => {
    const view = render(tree(groups, [stationsLayer()], { refreshCount: 0 }));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));

    const refetched = [stationsLayer()];
    view.rerender(tree(groups, refetched, { refreshCount: 1 }));

    await waitFor(() =>
      expect(nonBaseLayers()[0]).toBe(refetched[0].configuration),
    );
  });
});

test("a map with no layers of its own still draws its annotation groups", async () => {
  render(tree(groups, []));
  await waitFor(() => expect(nonBaseLayers()).toHaveLength(2));
  expect(nonBaseLayers().map((layer) => layer.props.title)).toEqual([
    "Flood notes",
    "Site visits",
  ]);
});

test("a map with no annotation groups gets only its own layers", async () => {
  renderMap(undefined);
  await waitFor(() => expect(nonBaseLayers()).toHaveLength(1));
  expect(nonBaseLayers()[0].props.name).toBe("Stations");
});

describe("annotation editing on the preview", () => {
  // The data viewer's control, as useAnnotationEditing hands it over.
  const control = (session = null) => ({
    groups,
    onGroupsChange: jest.fn(),
    session,
    onSessionChange: jest.fn(),
    canDraw: true,
  });

  const tile = (annotationEditing, visualizationRef) =>
    tree(groups, [stationsLayer()], { annotationEditing, visualizationRef });

  // A map whose layers are read the moment a click is processed.
  const fakeMap = () => ({
    getLayers: jest.fn(() => ({ getArray: () => [] })),
  });

  it("is handed to the map as the data viewer gave it", () => {
    const given = control();
    render(tile(given));
    expect(receivedProps.current.annotationEditing).toBe(given);
  });

  it("keeps map clicks from querying layers while a session is open", async () => {
    const view = render(
      tile(
        control({
          groupName: "Flood notes",
          layerName: "annotation-group:Flood notes",
          items: [],
        }),
      ),
    );
    const drawing = fakeMap();
    await act(() =>
      receivedProps.current.onMapClick(drawing, { pixel: [0, 0] }),
    );
    expect(drawing.getLayers).not.toHaveBeenCalled();

    // Control: once the session closes, a click goes on to read the layers.
    // Second, because the fake map is only good for that first read: the click
    // fails after it and leaves the map busy, which ignores every later click.
    view.rerender(tile(control()));
    const idle = fakeMap();
    await act(async () => {
      try {
        await receivedProps.current.onMapClick(idle, { pixel: [0, 0] });
      } catch {
        // past the point this control checks
      }
    });
    expect(idle.getLayers).toHaveBeenCalled();
  });

  it("takes an earlier click's pin off the map when a session opens", async () => {
    const olMap = new OlMap({
      view: new View({ center: [0, 0], resolution: 1 }),
    });
    const names = () =>
      olMap
        .getLayers()
        .getArray()
        .map((layer) => layer.get("name"));
    const mapRef = { current: olMap };
    const view = render(tile(control(), mapRef));
    await waitFor(() => expect(nonBaseLayers()).toHaveLength(3));
    await act(() =>
      receivedProps.current.onMapClick(olMap, {
        pixel: [0, 0],
        coordinate: [0, 0],
      }),
    );
    expect(names()).toContain("Marker");

    view.rerender(
      tile(
        control({
          groupName: "Flood notes",
          layerName: "annotation-group:Flood notes",
          items: [],
        }),
        mapRef,
      ),
    );
    expect(names()).not.toContain("Marker");
  });
});
