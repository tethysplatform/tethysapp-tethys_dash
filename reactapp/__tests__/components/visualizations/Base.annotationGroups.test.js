import { render, waitFor } from "@testing-library/react";
import BaseVisualization, {
  Visualization,
} from "components/visualizations/Base";
import * as utilities from "components/visualizations/utilities";
import {
  AppContext,
  EditingContext,
  GridItemContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import { WebsocketContext } from "components/contexts/WebSocketContext";

// Only the hand-off is under test: what reaches the map visualization.
const receivedProps = { current: null };
// When set, the stand-in writes into the layers it is handed as the built-in
// map's layer pass does: each layer's zIndex, and a stored style file name
// swapped for the style it names.
const mockWritesIntoLayers = { current: false };
jest.mock("components/visualizations/Map", () => {
  /* eslint-disable react/prop-types -- a test stand-in, not a component. */
  const MockMapVisualization = (props) => {
    receivedProps.current = props;
    if (mockWritesIntoLayers.current) {
      (props.layers ?? []).forEach((layer, index) => {
        layer.configuration.props.zIndex = index + 1;
        if (typeof layer.configuration.style === "string") {
          layer.configuration.style = { default: { polygon: {} } };
        }
      });
    }
    return <div data-testid="mock-map-visualization" />;
  };
  /* eslint-enable react/prop-types */
  return MockMapVisualization;
});

const groups = [{ name: "Flood notes", defaults: {}, items: [] }];

beforeEach(() => {
  receivedProps.current = null;
  mockWritesIntoLayers.current = false;
});

test("a map is given the annotation groups from its settings", () => {
  render(
    <Visualization
      vizType="map"
      vizData={{ layers: [], baseMap: "OpenStreetMap" }}
      vizMetadata={{ refreshRate: 0, annotations: groups }}
    />,
  );
  expect(receivedProps.current.annotationGroups).toBe(groups);
});

test("a map whose settings hold no annotations is given none", () => {
  render(<Visualization vizType="map" vizData={{ layers: [] }} />);
  expect(receivedProps.current.annotationGroups).toBeUndefined();
});

describe("editing a map's annotations", () => {
  // Only the contexts BaseVisualization reads, so every fetch it makes is
  // counted -- a loaded dashboard would add fetches of its own.
  const renderBase = (gridItem) => (
    <AppContext.Provider value={{ visualizations: [] }}>
      <EditingContext.Provider value={{ isEditing: true }}>
        <WebsocketContext.Provider value={{ getMessageForRequest: () => null }}>
          <VariableInputsContext.Provider
            value={{
              variableInputValues: {},
              variableInputDateFormats: {},
              variableInputSliderMeta: {},
              setVariableInputValues: jest.fn(),
            }}
          >
            <GridItemContext.Provider
              value={{
                gridItemSource: gridItem.source,
                gridItemArgsString: gridItem.args_string,
                gridItemMetadataString: gridItem.metadata_string,
                gridItemUUID: "map-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </WebsocketContext.Provider>
      </EditingContext.Provider>
    </AppContext.Provider>
  );

  const settingsWith = (annotations) =>
    JSON.stringify({ refreshRate: 0, annotations });

  beforeEach(() => {
    // Stands in for the plugin call: answers with a map and counts the call.
    jest
      .spyOn(utilities, "getVisualization")
      .mockImplementation(async ({ setVizType, setVizData }) => {
        setVizType("map");
        setVizData({ layers: [] });
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Annotations are edited only in the data viewer, which gives its preview
  // the editing control; a dashboard tile is never given it, even in edit
  // mode.
  it("gives a dashboard tile's map no annotation editing", async () => {
    render(
      renderBase({
        source: "Map",
        args_string: JSON.stringify({ baseMap: "OpenStreetMap", layers: [] }),
        metadata_string: settingsWith(groups),
      }),
    );
    await waitFor(() =>
      expect(receivedProps.current?.annotationGroups).toEqual(groups),
    );
    expect(receivedProps.current.annotationEditing).toBeUndefined();
  });

  it.each([
    ["a plugin map", "flood_plugin_map", { river: "Platte" }],
    ["the built-in map", "Map", { baseMap: "OpenStreetMap", layers: [] }],
  ])(
    "redraws %s with the new annotations without fetching it again",
    async (_label, source, args) => {
      const gridItem = {
        source,
        args_string: JSON.stringify(args),
        metadata_string: settingsWith([
          { name: "Flood notes", defaults: {}, items: [] },
        ]),
      };
      const { rerender } = render(renderBase(gridItem));
      await waitFor(() =>
        expect(receivedProps.current?.annotationGroups).toHaveLength(1),
      );
      expect(utilities.getVisualization).toHaveBeenCalledTimes(1);

      // An annotation drawn: only the settings change.
      const edited = [
        {
          name: "Flood notes",
          defaults: {},
          items: [
            { id: "a1", kind: "text", coordinates: [-105, 40], text: "Gauge" },
          ],
        },
      ];
      rerender(
        renderBase({ ...gridItem, metadata_string: settingsWith(edited) }),
      );
      await waitFor(() =>
        expect(receivedProps.current.annotationGroups).toEqual(edited),
      );
      expect(utilities.getVisualization).toHaveBeenCalledTimes(1);

      // Control: an args change still fetches, so the spy is live.
      rerender(
        renderBase({
          ...gridItem,
          args_string: JSON.stringify({ ...args, changed: true }),
          metadata_string: settingsWith(edited),
        }),
      );
      await waitFor(() =>
        expect(utilities.getVisualization).toHaveBeenCalledTimes(2),
      );
    },
  );
});

// A variable used only by a map's annotation text. The map draws the new text
// from its settings; its args are unchanged, so it must not be fetched again.
// A refetch hands it new layer objects, and with the text changing at the same
// moment the map rebuilds every data layer, downloading its features again.
describe("a variable only a map's annotations use", () => {
  const oregon = () => ({
    configuration: {
      type: "VectorLayer",
      props: {
        name: "Oregon",
        source: { type: "GeoJSON", props: {}, geojson: "oregon.geojson" },
      },
      style: "oregon-style.json",
    },
  });
  const tree = (site) => (
    <AppContext.Provider value={{ visualizations: [] }}>
      <EditingContext.Provider value={{ isEditing: false }}>
        <WebsocketContext.Provider value={{ getMessageForRequest: () => null }}>
          <VariableInputsContext.Provider
            value={{
              variableInputValues: { Site: site },
              variableInputDateFormats: {},
              variableInputSliderMeta: {},
              setVariableInputValues: jest.fn(),
            }}
          >
            <GridItemContext.Provider
              value={{
                gridItemSource: "Map",
                gridItemArgsString: JSON.stringify({
                  baseMap: "OpenStreetMap",
                  layers: [oregon()],
                }),
                gridItemMetadataString: JSON.stringify({
                  refreshRate: 0,
                  annotations: [
                    {
                      name: "Callouts",
                      defaults: {},
                      items: [
                        {
                          id: "a1",
                          kind: "text",
                          coordinates: [-123, 44],
                          // eslint-disable-next-line no-template-curly-in-string
                          text: "Flow at ${Site}",
                        },
                      ],
                    },
                  ],
                }),
                gridItemUUID: "map-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </WebsocketContext.Provider>
      </EditingContext.Provider>
    </AppContext.Provider>
  );

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("fetches the map once, though the map writes into the layers it is handed", async () => {
    mockWritesIntoLayers.current = true;
    jest.spyOn(utilities, "getVisualization");
    const { rerender } = render(tree("North Fork"));
    await waitFor(() => expect(receivedProps.current?.layers).toHaveLength(1));
    const layers = receivedProps.current.layers;
    expect(utilities.getVisualization).toHaveBeenCalledTimes(1);

    rerender(tree("Mill Creek"));
    await waitFor(() =>
      expect(receivedProps.current.annotationGroups[0].items[0].text).toBe(
        "Flow at Mill Creek",
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(utilities.getVisualization).toHaveBeenCalledTimes(1);
    expect(receivedProps.current.layers).toBe(layers);
  });
});
