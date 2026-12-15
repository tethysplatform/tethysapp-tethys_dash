import { act, render, waitFor } from "@testing-library/react";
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
  annotationEditing = undefined,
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

  const tile = (annotationEditing) =>
    tree(groups, [stationsLayer()], annotationEditing);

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
    const view = render(tile(control()));

    // Control: with no session a click goes on to read the layers. The fake
    // map is only good for that first read, so what fails after it is no
    // concern of this test.
    const idle = fakeMap();
    await act(async () => {
      try {
        await receivedProps.current.onMapClick(idle, { pixel: [0, 0] });
      } catch {
        // past the point this control checks
      }
    });
    expect(idle.getLayers).toHaveBeenCalled();

    view.rerender(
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
  });
});
