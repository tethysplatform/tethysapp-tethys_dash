import { applyRenderAsImage } from "components/modals/MapLayer/MapLayer";
import PropTypes from "prop-types";
import { useContext, useEffect, useRef, useState } from "react";
import {
  act,
  render,
  screen,
  fireEvent,
  within,
  waitFor,
  cleanup,
} from "@testing-library/react";
import selectEvent from "react-select-event";
import MapLayerModal, {
  buildRasterStyleSettings,
  buildRuntimeRasterSource,
  getLayerType,
  rekeyAttributeMapToLayer,
  renameLayerInAttributeProps,
  normalizeAttributePropsForLayer,
} from "components/modals/MapLayer/MapLayer";
import {
  AppContext,
  AvailableDashboardsContext,
  GridItemContext,
  LayoutContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import DashboardLoader from "components/loader/DashboardLoader";
import MapContextProvider, {
  useMapContext,
} from "components/contexts/MapContext";
import appAPI from "services/api/app";
import { getLayerAttributes } from "components/map/utilities";
import {
  buildAttributeRows,
  hoverAttributeRows,
  isClickEnabled,
  isHoverEnabled,
} from "components/map/popupAttributes";
import { server } from "__tests__/utilities/server";
import { rest } from "msw";
import { fullMapLayer, userDashboard } from "__tests__/utilities/constants";
import { rehydratePluginSourceProps } from "components/inputs/custom/AddMapLayer";
import { ARGS_SETTLE_MS } from "components/modals/utilities";

// A raster's ramp settings are the layer's saved style (`configuration.style`),
// not part of its source. The fixtures below describe a layer as one flat
// object -- a source with its styling -- and this splits it into the two the
// modal opens with. The key sets are disjoint, so the split is lossless.
const RASTER_STYLE_KEYS = [
  "rampName",
  "rampMin",
  "rampMax",
  "rampReverse",
  "styleMode",
  "classes",
  "fallbackColor",
];

const splitLayerInfo = (flat = {}) => {
  const sourceProps = {};
  const style = {};
  Object.entries(flat).forEach(([key, value]) => {
    if (RASTER_STYLE_KEYS.includes(key)) style[key] = value;
    else sourceProps[key] = value;
  });
  return { sourceProps, style };
};

jest.mock("components/map/utilities", () => {
  const originalModule = jest.requireActual("components/map/utilities");
  return {
    ...originalModule,
    getLayerAttributes: jest.fn(),
  };
});
const mockedGetLayerAttributes = jest.mocked(getLayerAttributes);

// DashboardLayout is rendered inside the popup layout sub-editor and reads
// DisabledEditingMovementContext (and tab/editing contexts) that this file
// does not provide. The popup-pane z-index test only cares about the parent
// modal style flip, so stub DashboardLayout to a sentinel.
jest.mock("components/dashboard/DashboardLayout", () => {
  const MockDashboardLayout = () => (
    <div data-testid="mock-popup-dashboard-layout" />
  );
  return MockDashboardLayout;
});

global.crypto = {
  getRandomValues: (arr) => {
    return arr.map(() => Math.floor(Math.random() * 256));
  },
};

// Helper component for extent draw tests — wraps MapLayerModal with MapContext
const ExtentTestComponent = ({ layerInfo, visualizationRefOverride }) => {
  const appContext = {
    mapLayerTemplates: [],
    dynamicMapLayers: [],
    sessionNonce: "test-nonce",
  };
  const { setExtentDrawMode, setDrawnExtent, extentDrawMode } = useMapContext();
  const defaultRef = useRef({
    getView: () => ({
      getProjection: () => ({
        getCode: () => "EPSG:4326",
      }),
    }),
  });
  const visualizationRef =
    visualizationRefOverride !== undefined
      ? visualizationRefOverride
      : defaultRef;

  return (
    <>
      <AppContext.Provider value={appContext}>
        <LayoutContext.Provider value={{ uuid: "123" }}>
          <VariableInputsContext.Provider
            value={{ variableInputValues: {}, variableInputDateFormats: {} }}
          >
            <MapLayerModal
              showModal={true}
              handleModalClose={jest.fn()}
              addMapLayer={jest.fn()}
              layerInfo={layerInfo}
              visualizationRef={visualizationRef}
            />
          </VariableInputsContext.Provider>
        </LayoutContext.Provider>
      </AppContext.Provider>
      <button
        data-testid="set-drawn-extent"
        onClick={() => setDrawnExtent([10, 20, 30, 40])}
      >
        Set Drawn Extent
      </button>
      <button
        data-testid="clear-extent-draw-mode"
        onClick={() => setExtentDrawMode(null)}
      >
        Clear Extent Draw Mode
      </button>
      <p data-testid="extent-draw-mode">{extentDrawMode ? "active" : "null"}</p>
    </>
  );
};

const TestingComponent = ({
  showModal,
  handleModalClose,
  addMapLayer,
  layerInfo,
  dynamicMapLayers = [],
  // The Map tile the editor was opened from, when a test needs one.
  gridItemUUID,
}) => {
  const mapLayerTemplates = [
    {
      source: "template_map_layer_example",
      value: "Map Layer Template Example",
      label: "Map Layer Template Example",
      args: {},
      type: "map_layer",
      tags: ["map_layer"],
      description: "An example plugin for the map layer template",
    },
  ];
  const appContext = {
    mapLayerTemplates,
    dynamicMapLayers,
  };

  return (
    <>
      <AppContext.Provider value={appContext}>
        <LayoutContext.Provider value={{ uuid: "123" }}>
          <VariableInputsContext.Provider
            value={{ variableInputValues: {}, variableInputDateFormats: {} }}
          >
            <GridItemContext.Provider
              value={gridItemUUID ? { gridItemUUID } : undefined}
            >
              <MapLayerModal
                showModal={showModal}
                handleModalClose={handleModalClose}
                addMapLayer={addMapLayer}
                layerInfo={layerInfo}
              />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </LayoutContext.Provider>
      </AppContext.Provider>
    </>
  );
};

test("MapLayerModal layer template full map layer", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: fullMapLayer,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  const layerTemplatesDropdown = screen.getByLabelText("Layer Templates Input");

  selectEvent.openMenu(layerTemplatesDropdown);
  const templateOption = await screen.findByText("Map Layer Template Example");
  fireEvent.click(templateOption);

  await waitFor(() => {
    expect(screen.getByLabelText("Name Input").value).toBe("NWC");
  });

  await waitFor(() => {
    expect(screen.getByText("ESRI Image and Map Service")).toBeInTheDocument();
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  await waitFor(() => {
    expect(addMapLayer).toHaveBeenCalledWith({
      configuration: {
        type: "ImageLayer",
        props: {
          name: "NWC",
          source: {
            type: "ESRI Image and Map Service",
            props: {
              url: "some_url",
            },
          },
        },
        layerVisibility: false,
        // An image service has no Style tab, so the template's style is not
        // saved.
      },
      attributeAliases: {
        NWC: {
          nws_lid: "LID",
        },
      },
      attributeVariables: {
        NWC: {
          nws_lid: "LID",
        },
      },
      omittedPopupAttributes: {
        NWC: ["nws_lid"],
      },
      legend: {
        title: "Some Title",
        items: [
          {
            label: "Some label",
            color: "green",
            symbol: "square",
          },
        ],
      },
    });
  });
});

describe("the editor's plugin requests", () => {
  const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";
  const dynamicPlugins = [
    {
      label: "Dynamic Map Layers",
      options: [
        {
          source: "custom_layer_test",
          value: "Stream Gauges (Dynamic)",
          label: "Stream Gauges (Dynamic)",
          args: {},
          type: "map_layer",
          dynamic_map_layer: true,
        },
      ],
    },
  ];

  // Answers every data request with `data` and keeps each body it was sent.
  const captureDataRequests = (data) => {
    const bodies = [];
    server.use(
      rest.post(DATA_URL, async (req, res, ctx) => {
        bodies.push(await req.json());
        return res(ctx.status(200), ctx.json({ success: true, data }));
      }),
    );
    return bodies;
  };

  test("the layer template request names the dashboard, the map tile and the layer being edited", async () => {
    const bodies = captureDataRequests(fullMapLayer);
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={jest.fn()}
        layerInfo={{ layerProps: { name: "Saved", layerId: "layer-9" } }}
        gridItemUUID="map-tile-uuid"
      />,
    );

    selectEvent.openMenu(await screen.findByLabelText("Layer Templates Input"));
    fireEvent.click(await screen.findByText("Map Layer Template Example"));

    await waitFor(() =>
      expect(bodies).toContainEqual({
        dashboard: "123",
        tile: "map-tile-uuid",
        layer: "layer-9",
        source: "template_map_layer_example",
        args: {},
        allArgs: true,
      }),
    );
  });

  test("Fetch defaults on a layer not saved yet names the dashboard and the map tile only", async () => {
    const bodies = captureDataRequests({
      configuration: { props: { name: "Scaffold Name" } },
    });
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={jest.fn()}
        layerInfo={{
          layerProps: {},
          sourceProps: {
            type: "Stream Gauges (Dynamic)",
            source: "custom_layer_test",
            args: {},
            props: {},
          },
        }}
        dynamicMapLayers={dynamicPlugins}
        gridItemUUID="map-tile-uuid"
      />,
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));

    await waitFor(() =>
      expect(screen.getByLabelText("Name Input").value).toBe("Scaffold Name"),
    );
    // Every request the editor made, Fetch defaults' among them, each
    // carrying every arg: the layer editor is an editor's.
    expect(bodies).toContainEqual({
      dashboard: "123",
      tile: "map-tile-uuid",
      source: "custom_layer_test",
      args: {},
      allArgs: true,
    });
    for (const body of bodies) {
      expect(body).toMatchObject({ dashboard: "123", tile: "map-tile-uuid" });
      expect(body).not.toHaveProperty("layer");
    }
  });

  test("Fetch defaults on a saved layer names it", async () => {
    const bodies = captureDataRequests({
      configuration: { props: { name: "Scaffold Name" } },
    });
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={jest.fn()}
        layerInfo={{
          layerProps: { name: "Saved", layerId: "layer-9" },
          sourceProps: {
            type: "Stream Gauges (Dynamic)",
            source: "custom_layer_test",
            args: {},
            props: {},
          },
        }}
        dynamicMapLayers={dynamicPlugins}
        gridItemUUID="map-tile-uuid"
      />,
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));

    await waitFor(() =>
      expect(bodies).toContainEqual({
        dashboard: "123",
        tile: "map-tile-uuid",
        layer: "layer-9",
        source: "custom_layer_test",
        args: {},
        allArgs: true,
      }),
    );
  });
});

test("MapLayerModal layer template partial map layer", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: {
              configuration: {
                type: "ImageLayer",
                props: {
                  name: "NWC",
                  source: {
                    type: "ESRI Image and Map Service",
                    props: {
                      url: "some_url",
                    },
                  },
                },
              },
              queryable: false,
            },
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  const layerTemplatesDropdown = screen.getByLabelText("Layer Templates Input");

  selectEvent.openMenu(layerTemplatesDropdown);
  const templateOption = await screen.findByText("Map Layer Template Example");
  fireEvent.click(templateOption);

  await waitFor(() => {
    expect(screen.getByLabelText("Name Input").value).toBe("NWC");
  });

  await waitFor(() => {
    expect(screen.getByText("ESRI Image and Map Service")).toBeInTheDocument();
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  await waitFor(() => {
    expect(addMapLayer).toHaveBeenCalledWith({
      configuration: {
        type: "ImageLayer",
        props: {
          name: "NWC",
          source: {
            type: "ESRI Image and Map Service",
            props: {
              url: "some_url",
            },
          },
        },
      },
      tablePopupType: "none",
    });
  });
});

test("MapLayerModal layer template error response", async () => {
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

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  const layerTemplatesDropdown = screen.getByLabelText("Layer Templates Input");

  selectEvent.openMenu(layerTemplatesDropdown);
  const templateOption = await screen.findByText("Map Layer Template Example");
  fireEvent.click(templateOption);

  expect(
    await screen.findByText("Failed to load layer template. Check logs."),
  ).toBeInTheDocument();
});

test("MapLayerModal layer template error response, custom error", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: false,
            data: { error: "Error loading layer template" },
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  const layerTemplatesDropdown = screen.getByLabelText("Layer Templates Input");

  selectEvent.openMenu(layerTemplatesDropdown);
  const templateOption = await screen.findByText("Map Layer Template Example");
  fireEvent.click(templateOption);

  expect(
    await screen.findByText("Error loading layer template"),
  ).toBeInTheDocument();
});

test("MapLayerModal new ImageArcGISRest layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Image and Map Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
          },
          type: "ESRI Image and Map Service",
        },
      },
      type: "ImageLayer",
    },
  });
});

test("MapLayerModal new ImageWMS layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("WMS");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const layersInput = within(sourceTabContent).getByLabelText("value Input 1");
  fireEvent.change(layersInput, {
    target: { value: "some:layer,some:layer2" },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
            params: { LAYERS: "some:layer,some:layer2" },
          },
          type: "WMS",
        },
      },
      type: "ImageLayer",
    },
  });
});

test("MapLayerModal new GeoJSON layer", async () => {
  const mockUploadJSON = jest.fn();
  jest.spyOn(appAPI, "uploadJSON").mockImplementation(mockUploadJSON);
  mockUploadJSON.mockResolvedValue({
    success: true,
    filename: "12345678.json",
  });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("GeoJSON");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();
  expect(screen.queryByText("Source Properties")).not.toBeInTheDocument();

  const textArea = screen.getByLabelText("geojson-source-text-area");
  fireEvent.change(textArea, {
    target: { value: "{'dd':}" },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText("Invalid JSON or failed to fetch/parse the file."),
  ).toBeInTheDocument();

  fireEvent.change(textArea, {
    target: {
      value: JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: {
              type: "Point",
              coordinates: [0, 0],
            },
          },
        ],
      }),
    },
  });

  fireEvent.click(createLayerButton);

  await waitFor(() => {
    expect(addMapLayer).toHaveBeenCalledWith({
      configuration: {
        props: {
          name: "New Layer Name",
          source: {
            geojson: "12345678.json",
            props: {},
            type: "GeoJSON",
          },
        },
        type: "VectorLayer",
      },
    });
  });
});

test("MapLayerModal new ImageTile layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Image Tile");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, {
    target: { value: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          },
          type: "Image Tile",
        },
      },
      type: "TileLayer",
    },
  });
});

test("MapLayerModal new VectorTile layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Vector Tile");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "some_url,some_other_url" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            urls: ["some_url", "some_other_url"],
          },
          type: "Vector Tile",
        },
      },
      type: "VectorTileLayer",
    },
  });
});

test("MapLayerModal new PMTiles Vector layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("PMTiles Vector");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "some_url" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "some_url",
          },
          type: "PMTiles Vector",
        },
      },
      type: "VectorTileLayer",
    },
  });
});

test("MapLayerModal new PMTiles Raster layer", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // No Style tab until a source type that can be styled is chosen.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("PMTiles Raster");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "some_url" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "some_url",
          },
          type: "PMTiles Raster",
        },
      },
      type: "WebGLTile",
    },
  });
});

test("MapLayerModal no name error", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "Layer type and name must be provided in the configuration pane.",
    ),
  ).toBeInTheDocument();
});

test("MapLayerModal missing required properties", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("WMS");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "Missing required params arguments. Please check the configuration and try again.",
    ),
  ).toBeInTheDocument();
});

test("MapLayerModal attribute variables and omitted popups", async () => {
  mockedGetLayerAttributes.mockResolvedValue({
    "New Layer Name": [
      { name: "the_geom", alias: "the_geom" },
      { name: "STATE_NAME", alias: "STATE_NAME" },
    ],
  });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Image and Map Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const attributesTab = screen.getByText("Attributes/Table Popup");
  fireEvent.click(attributesTab);

  expect(await screen.findByText("New Layer Name")).toBeInTheDocument();
  const attributesTabContent = screen.getByLabelText("layer-attributes-tab");
  const variableInput =
    within(attributesTabContent).getAllByLabelText("variable row")[0];
  fireEvent.change(variableInput, { target: { value: "Some Variable" } });
  const popupCheckboxes = screen.getAllByLabelText("Show on Click row");
  fireEvent.click(popupCheckboxes[0]);

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    attributeOrder: {
      "New Layer Name": ["the_geom", "STATE_NAME"],
    },
    attributeVariables: {
      "New Layer Name": {
        the_geom: "Some Variable",
      },
    },
    attributeAliases: {
      "New Layer Name": {
        STATE_NAME: "STATE_NAME",
        the_geom: "the_geom",
      },
    },
    omittedPopupAttributes: {
      "New Layer Name": ["the_geom"],
    },
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
          },
          type: "ESRI Image and Map Service",
        },
      },
      type: "ImageLayer",
    },
  });
});

test("MapLayerModal legend", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Image and Map Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const legendTab = screen.getByText("Legend");
  fireEvent.click(legendTab);

  expect(await screen.findByText("Legend Control")).toBeInTheDocument();
  const onRadio = screen.getByLabelText("Custom Legend");
  fireEvent.click(onRadio);

  const addRowButton = await screen.findByLabelText("Add Legend Item Button");
  fireEvent.click(addRowButton);

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "Provide a legend title if showing a legend for this layer",
    ),
  ).toBeInTheDocument();

  const legendTabContent = screen.getByLabelText("layer-legend-tab");
  const legendTitle = within(legendTabContent).getAllByRole("textbox")[0];
  fireEvent.change(legendTitle, { target: { value: "Some Title" } });

  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "All Legend Items must have a label, color, and symbol",
    ),
  ).toBeInTheDocument();

  const legendItemLabel = within(legendTabContent).getAllByRole("textbox")[1];
  fireEvent.change(legendItemLabel, { target: { value: "Some Label" } });

  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
          },
          type: "ESRI Image and Map Service",
        },
      },
      type: "ImageLayer",
    },
    legend: {
      items: [
        {
          color: "#ff0000",
          label: "Some Label",
          symbol: "square",
        },
      ],
      title: "Some Title",
    },
  });
});

test("MapLayerModal saves no legend for No Legend's empty object", async () => {
  const addMapLayer = jest.fn();
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={jest.fn()}
      addMapLayer={addMapLayer}
      layerInfo={{
        // What the Legend tab's "No Legend" stores.
        legend: {},
        sourceProps: {
          props: { url: "Some Url" },
          type: "ESRI Image and Map Service",
        },
        layerProps: { name: "New Layer Name" },
      }}
    />,
  );

  fireEvent.click(await screen.findByLabelText("Create Layer Button"));

  await waitFor(() => expect(addMapLayer).toHaveBeenCalled());
  expect(addMapLayer.mock.calls[0][0]).not.toHaveProperty("legend");
});

test("MapLayerModal string legend", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {
    legend: "bad",
    sourceProps: {
      props: {
        url: "Some Url",
      },
      type: "ESRI Image and Map Service",
    },

    layerProps: { name: "New Layer Name" },
  };
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
          },
          type: "ESRI Image and Map Service",
        },
      },
      type: "ImageLayer",
    },
    legend: "bad",
  });
});

test("MapLayerModal new GeoJSON layer api fail", async () => {
  const mockUploadJSON = jest.fn();
  jest.spyOn(appAPI, "uploadJSON").mockImplementation(mockUploadJSON);
  mockUploadJSON.mockResolvedValue({ success: false });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("GeoJSON");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();
  expect(screen.queryByText("Source Properties")).not.toBeInTheDocument();

  const exampleGeoJSON = {
    type: "FeatureCollection",
    crs: {
      type: "name",
      properties: {
        name: "EPSG:3857",
      },
    },
    features: [
      {
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [0, 0],
        },
      },
    ],
  };

  const textArea = screen.getByLabelText("geojson-source-text-area");
  fireEvent.change(textArea, {
    target: { value: JSON.stringify(exampleGeoJSON) },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "Failed to upload the json data. Check logs for more information.",
    ),
  ).toBeInTheDocument();
  expect(addMapLayer).toHaveBeenCalledTimes(0);
});

test("MapLayerModal style", async () => {
  const mockUploadJSON = jest.fn();
  jest.spyOn(appAPI, "uploadJSON").mockImplementation(mockUploadJSON);
  mockUploadJSON.mockResolvedValue({
    success: true,
    filename: "12345678.json",
  });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Feature Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });
  const layerInput = within(sourceTabContent).getByLabelText("value Input 1");
  fireEvent.change(layerInput, { target: { value: 0 } });

  const styleTab = screen.getByText("Style");
  fireEvent.click(styleTab);

  expect(await screen.findByText("Upload style file")).toBeInTheDocument();

  const exampleStyle = {
    version: 8,
    sprite:
      "https://cdn.arcgis.com/sharing/rest/content/items/005b8960ddd04ae781df8d471b6726b3/resources/styles/../sprites/sprite",
    glyphs:
      "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/resources/fonts/{fontstack}/{range}.pbf",
    sources: {
      esri: {
        type: "vector",
        url: "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer",
        tiles: [
          "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/tile/{z}/{y}/{x}.pbf",
        ],
      },
    },
    layers: [
      {
        id: "Land/Ice",
        type: "fill",
        source: "esri",
        "source-layer": "Land",
        filter: ["==", "_symbol", 1],
        layout: {},
        paint: {
          "fill-opacity": 0.8,
          "fill-color": "#feffff",
        },
      },
    ],
  };

  const textArea = screen.getByLabelText("style-text-area");
  fireEvent.change(textArea, {
    target: { value: "{'dd':}" },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText("Invalid JSON or failed to fetch/parse the file."),
  ).toBeInTheDocument();

  fireEvent.change(textArea, {
    target: { value: JSON.stringify(exampleStyle) },
  });

  fireEvent.click(createLayerButton);

  await waitFor(() => {
    expect(addMapLayer).toHaveBeenCalledWith({
      configuration: {
        props: {
          name: "New Layer Name",
          source: {
            props: {
              layer: "0",
              url: "Some Url",
            },
            type: "ESRI Feature Service",
          },
        },
        type: "VectorLayer",
        style: "12345678.json",
      },
    });
  });
});

test("MapLayerModal style api fail", async () => {
  const mockUploadJSON = jest.fn();
  jest.spyOn(appAPI, "uploadJSON").mockImplementation(mockUploadJSON);
  mockUploadJSON.mockResolvedValue({ success: false });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {};
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Feature Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });
  const layerInput = within(sourceTabContent).getByLabelText("value Input 1");
  fireEvent.change(layerInput, { target: { value: 0 } });

  const styleTab = screen.getByText("Style");
  fireEvent.click(styleTab);

  expect(await screen.findByText("Upload style file")).toBeInTheDocument();

  const exampleStyle = {
    version: 8,
    sprite:
      "https://cdn.arcgis.com/sharing/rest/content/items/005b8960ddd04ae781df8d471b6726b3/resources/styles/../sprites/sprite",
    glyphs:
      "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/resources/fonts/{fontstack}/{range}.pbf",
    sources: {
      esri: {
        type: "vector",
        url: "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer",
        tiles: [
          "https://basemaps.arcgis.com/arcgis/rest/services/World_Basemap_v2/VectorTileServer/tile/{z}/{y}/{x}.pbf",
        ],
      },
    },
    layers: [
      {
        id: "Land/Ice",
        type: "fill",
        source: "esri",
        "source-layer": "Land",
        filter: ["==", "_symbol", 1],
        layout: {},
        paint: {
          "fill-opacity": 0.8,
          "fill-color": "#feffff",
        },
      },
    ],
  };

  const textArea = screen.getByLabelText("style-text-area");
  fireEvent.change(textArea, {
    target: { value: JSON.stringify(exampleStyle) },
  });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(
    await screen.findByText(
      "Failed to upload the json data. Check logs for more information.",
    ),
  ).toBeInTheDocument();

  const closeAlert = screen.getByLabelText("Close alert");
  fireEvent.click(closeAlert);

  expect(
    screen.queryByText(
      "Failed to upload the json data. Check logs for more information.",
    ),
  ).not.toBeInTheDocument();

  expect(addMapLayer).toHaveBeenCalledTimes(0);
});

test("MapLayerModal update ImageArcGISRest layer", async () => {
  mockedGetLayerAttributes.mockResolvedValue({
    "New Layer Name": [
      { name: "the_geom", alias: "the_geom" },
      { name: "STATE_NAME", alias: "STATE_NAME" },
    ],
  });

  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {
    layerProps: {
      name: "New Layer Name",
    },
    sourceProps: {
      props: {
        url: "Some Url",
      },
      type: "ESRI Image and Map Service",
    },
    attributeProps: {
      variables: {
        "New Layer Name": {
          the_geom: "Some Variable",
        },
      },
    },
  };
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
  expect(screen.getByText("Add Map Layer")).toBeInTheDocument();
  expect(screen.getByText("Layer")).toBeInTheDocument();
  expect(screen.getByText("Source")).toBeInTheDocument();
  // An image service draws the styling it was published with.
  expect(screen.queryByText("Style")).not.toBeInTheDocument();
  expect(screen.getByText("Legend")).toBeInTheDocument();
  expect(screen.getByText("Attributes/Table Popup")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "New Layer Name" } });

  const visibilityToggle = screen.getByLabelText("Default Visibility Toggle");
  fireEvent.click(visibilityToggle);

  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);
  const sourceTabContent = screen.getByLabelText("layer-source-tab");
  const sourceDropdown = screen.getByLabelText("Source Type Input");

  await selectEvent.select(sourceDropdown, "ESRI Image and Map Service");
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();

  const urlInput = within(sourceTabContent).getByLabelText("value Input 0");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });

  const attributesTab = screen.getByText("Attributes/Table Popup");
  fireEvent.click(attributesTab);

  expect(await screen.findByText("New Layer Name")).toBeInTheDocument();
  const attributesTabContent = screen.getByLabelText("layer-attributes-tab");

  const variableInput1 =
    within(attributesTabContent).getAllByLabelText("variable row")[0];
  fireEvent.change(variableInput1, { target: { value: "Some New Variable" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    attributeOrder: {
      "New Layer Name": ["the_geom", "STATE_NAME"],
    },
    configuration: {
      props: {
        name: "New Layer Name",
        source: {
          props: {
            url: "Some Url",
          },
          type: "ESRI Image and Map Service",
        },
      },
      type: "ImageLayer",
      layerVisibility: false,
    },
    attributeVariables: {
      "New Layer Name": {
        the_geom: "Some New Variable",
      },
    },
    attributeAliases: {
      "New Layer Name": {
        STATE_NAME: "STATE_NAME",
        the_geom: "the_geom",
      },
    },
  });
});

test("MapLayerModal handleLayerPropsChange accepts a direct object updater", async () => {
  const handleModalClose = jest.fn();
  const addMapLayer = jest.fn();
  const layerInfo = {
    layerProps: {
      name: "Existing Layer",
    },
    sourceProps: {
      props: {
        url: "Some Url",
      },
      type: "ESRI Image and Map Service",
    },
    attributeProps: {
      aliases: {
        "Existing Layer": {
          STATE_NAME: "State",
        },
      },
    },
  };
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={handleModalClose}
      addMapLayer={addMapLayer}
      layerInfo={layerInfo}
    />,
  );

  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  // LayerPane.handlePropertyChange calls setLayerProps with a plain object
  // (not a function), exercising the non-function branch of the
  // `typeof updater === "function" ? updater(prev) : updater` ternary in
  // handleLayerPropsChange.
  // Each of the Layer tab's tables numbers its rows from 0.
  const layerTable = screen.getByRole("region", { name: "Layer Properties" });
  const opacityInput = within(layerTable).getByLabelText("value Input 0");
  fireEvent.change(opacityInput, { target: { value: "0.5" } });

  const createLayerButton = await screen.findByLabelText("Create Layer Button");
  fireEvent.click(createLayerButton);

  expect(addMapLayer).toHaveBeenCalledWith({
    configuration: {
      type: "ImageLayer",
      props: {
        name: "Existing Layer",
        opacity: "0.5",
        source: {
          type: "ESRI Image and Map Service",
          props: {
            url: "Some Url",
          },
        },
      },
    },
    // Name was unchanged, so attributeAliases keys must remain under
    // "Existing Layer" — i.e., renameLayerInAttributeProps was NOT called.
    attributeAliases: {
      "Existing Layer": {
        STATE_NAME: "State",
      },
    },
  });
});

test("MapLayerModal re-shows and updates sourceProps when drawnExtent arrives", async () => {
  render(
    <MapContextProvider>
      <ExtentTestComponent
        layerInfo={{
          sourceProps: {
            type: "Static Image",
            props: {
              url: "https://example.com/image.png",
            },
          },
          layerProps: { name: "Test Layer" },
        }}
      />
    </MapContextProvider>,
  );

  // Navigate to Source tab
  const sourceTab = screen.getByText("Source");
  fireEvent.click(sourceTab);

  // Fill in URL for the "Draw Extent on Map" button
  await waitFor(() => {
    expect(screen.getByText("*Url")).toBeInTheDocument();
  });

  // Click "Draw Extent on Map" — triggers onRequestHideModal (line 96)
  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  // Verify extentDrawMode was set
  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("active");
  });

  // While hidden, nothing in the editor may show or take clicks -- a
  // react-select input declares its own `visibility: visible` and would
  // otherwise sit invisibly over the extent editor's buttons.
  expect(screen.getByRole("dialog", { hidden: true })).toHaveClass(
    "map-layer-hidden-for-extent-draw",
  );

  // Simulate drawnExtent arriving (lines 103-120)
  fireEvent.click(screen.getByTestId("set-drawn-extent"));

  // Modal should re-show — verify the dialog is still present with updated values
  await waitFor(() => {
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  expect(screen.getByRole("dialog")).not.toHaveClass(
    "map-layer-hidden-for-extent-draw",
  );

  // Verify sourceProps were updated with the extent
  // Navigate back to source tab to see updated values
  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    const inputs = screen.getAllByRole("textbox");
    // imageExtent should be populated with the drawn extent
    const imageExtentInput = inputs.find(
      (input) => input.value === "10.00, 20.00, 30.00, 40.00",
    );
    expect(imageExtentInput).toBeDefined();
  });
});

test("MapLayerModal keeps the border settings when a drawn extent arrives", async () => {
  render(
    <MapContextProvider>
      <ExtentTestComponent
        layerInfo={{
          sourceProps: {
            type: "Static Image",
            props: {
              url: "https://example.com/image.png",
              borderColor: "#00ff00",
              borderWidth: 3,
            },
          },
          layerProps: { name: "Test Layer" },
        }}
      />
    </MapContextProvider>,
  );

  fireEvent.click(screen.getByText("Source"));
  fireEvent.click(await screen.findByLabelText("Draw Extent on Map Button"));
  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("active");
  });
  fireEvent.click(screen.getByTestId("set-drawn-extent"));

  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    const inputs = screen.getAllByRole("textbox");
    expect(
      inputs.find((input) => input.value === "10.00, 20.00, 30.00, 40.00"),
    ).toBeDefined();
  });
  expect(
    screen.getByPlaceholderText("Border width in pixels, 1-50 (default 2)"),
  ).toHaveValue(3);
});

test("MapLayerModal leaves the saved extent untouched when the editor closes without a drawn extent", async () => {
  render(
    <MapContextProvider>
      <ExtentTestComponent
        layerInfo={{
          sourceProps: {
            type: "Static Image",
            props: {
              url: "https://example.com/image.png",
              projection: "EPSG:4326",
              imageExtent: "-10, 40, 10, 50",
            },
          },
          layerProps: { name: "Test Layer" },
        }}
      />
    </MapContextProvider>,
  );

  fireEvent.click(screen.getByText("Source"));
  fireEvent.click(await screen.findByLabelText("Draw Extent on Map Button"));
  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("active");
  });
  // An untouched Confirm ends the editor without a drawn extent.
  fireEvent.click(screen.getByTestId("clear-extent-draw-mode"));

  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    expect(
      screen.getAllByRole("textbox").map((input) => input.value),
    ).toContain("-10, 40, 10, 50");
  });
  expect(screen.getAllByRole("textbox").map((input) => input.value)).toContain(
    "EPSG:4326",
  );
});

test("MapLayerModal re-shows when extentDrawMode is cancelled", async () => {
  render(
    <MapContextProvider>
      <ExtentTestComponent
        layerInfo={{
          sourceProps: {
            type: "Static Image",
            props: {
              url: "https://example.com/image.png",
            },
          },
          layerProps: { name: "Test Layer" },
        }}
      />
    </MapContextProvider>,
  );

  // Navigate to Source tab and click Draw Extent
  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    expect(screen.getByText("*Url")).toBeInTheDocument();
  });

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("active");
  });

  // Simulate cancel — extentDrawMode set to null (line 126)
  fireEvent.click(screen.getByTestId("clear-extent-draw-mode"));

  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("null");
  });

  // Modal should re-show
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

test("MapLayerModal falls back to EPSG:3857 when visualizationRef is null", async () => {
  const nullRef = { current: null };

  render(
    <MapContextProvider>
      <ExtentTestComponent
        layerInfo={{
          sourceProps: {
            type: "Static Image",
            props: {
              url: "https://example.com/image.png",
            },
          },
          layerProps: { name: "Test Layer" },
        }}
        visualizationRefOverride={nullRef}
      />
    </MapContextProvider>,
  );

  // Navigate to Source tab and trigger draw extent
  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    expect(screen.getByText("*Url")).toBeInTheDocument();
  });

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  await waitFor(() => {
    expect(screen.getByTestId("extent-draw-mode")).toHaveTextContent("active");
  });

  // Simulate drawnExtent arriving with null visualizationRef
  fireEvent.click(screen.getByTestId("set-drawn-extent"));

  await waitFor(() => {
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  // Verify projection fell back to EPSG:3857
  fireEvent.click(screen.getByText("Source"));
  await waitFor(() => {
    const inputs = screen.getAllByRole("textbox");
    const projectionInput = inputs.find((input) => input.value === "EPSG:3857");
    expect(projectionInput).toBeDefined();
  });
});

describe("MapLayerModal GeoTIFF save path", () => {
  const openModal = (props, addMapLayer, extra = {}) => {
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "GeoTIFF Layer" },
          sourceProps: { type: "GeoTIFF", props },
        }}
        {...extra}
      />,
    );
  };

  test("saves the flat url/nodata/projection fields", async () => {
    const addMapLayer = jest.fn();
    openModal(
      { url: "https://example.com/a.tif", projection: "EPSG:32615" },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const saved = addMapLayer.mock.calls[0][0];
    expect(saved.configuration.type).toBe("WebGLTile");
    // No `sources` array in the saved config — ModuleLoader builds OL's shape.
    expect(saved.configuration.props.source.props).toEqual(
      expect.objectContaining({
        url: "https://example.com/a.tif",
        projection: "EPSG:32615",
      }),
    );
    expect(saved.configuration.props.source.props.sources).toBeUndefined();
  });

  test("blocks save when the required url is missing", async () => {
    const addMapLayer = jest.fn();
    openModal({}, addMapLayer);

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
    expect(addMapLayer).not.toHaveBeenCalled();
  });
});

describe("MapLayerModal save-path nullish fallbacks and sub-modal zIndex", () => {
  test("refuses GeoJSON typed as text that is neither JSON nor a URL", async () => {
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON");
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "GeoJSON Layer" },
          sourceProps: { type: "GeoJSON", props: {}, geojson: "{}" },
        }}
      />,
    );

    fireEvent.click(await screen.findByText("Source"));
    fireEvent.change(screen.getByLabelText("geojson-source-text-area"), {
      target: { value: "python3 -c 'print(1)' | clip.exe" },
    });
    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    expect(
      await screen.findByText("Enter GeoJSON, or a URL to a GeoJSON file."),
    ).toBeInTheDocument();
    expect(addMapLayer).not.toHaveBeenCalled();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test.each([
    ["nothing", undefined],
    ["an empty string", ""],
    ["only whitespace", "   "],
  ])("refuses a GeoJSON layer holding %s", async (_, geojson) => {
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON");
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "GeoJSON Layer" },
          sourceProps: { type: "GeoJSON", props: {}, geojson },
        }}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));

    expect(
      await screen.findByText("Enter GeoJSON, or a URL to a GeoJSON file."),
    ).toBeInTheDocument();
    expect(addMapLayer).not.toHaveBeenCalled();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test("keeps the layer's own stored file while the Source tab is still downloading it", async () => {
    const downloadSpy = jest
      .spyOn(appAPI, "downloadJSON")
      .mockReturnValue(new Promise(() => {}));
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON");
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "Stored GeoJSON" },
          sourceProps: { type: "GeoJSON", props: {}, geojson: "stored.json" },
        }}
      />,
    );

    await waitFor(() =>
      expect(downloadSpy).toHaveBeenCalledWith(
        expect.objectContaining({ filename: "stored.json" }),
      ),
    );
    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    expect(
      addMapLayer.mock.calls[0][0].configuration.props.source.geojson,
    ).toBe("stored.json");
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test("keeps the layer's own stored style when the Style tab cannot download it", async () => {
    jest.spyOn(appAPI, "downloadJSON").mockResolvedValue({ success: false });
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON");
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "Styled GeoJSON" },
          sourceProps: {
            type: "GeoJSON",
            props: {},
            geojson: "https://example.com/data/rivers.geojson",
          },
          style: "stored_style.json",
        }}
      />,
    );

    expect(
      await screen.findByText("Failed to retrieve JSON"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    expect(addMapLayer.mock.calls[0][0].configuration.style).toBe(
      "stored_style.json",
    );
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  // Only the layer's own stored name is kept as is. Any other bare name goes
  // on to the save, which cannot fetch it, so no reference to a file the layer
  // never had is saved.
  test("refuses a bare style name that is not the layer's own", async () => {
    jest.spyOn(appAPI, "downloadJSON").mockResolvedValue({ success: false });
    const realFetch = global.fetch;
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));
    const addMapLayer = jest.fn();
    try {
      render(
        <TestingComponent
          showModal={true}
          handleModalClose={jest.fn()}
          addMapLayer={addMapLayer}
          layerInfo={{
            layerProps: { name: "Styled GeoJSON" },
            sourceProps: {
              type: "GeoJSON",
              props: {},
              geojson: "https://example.com/data/rivers.geojson",
            },
            style: "stored_style.json",
          }}
        />,
      );

      expect(
        await screen.findByText("Failed to retrieve JSON"),
      ).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("style-text-area"), {
        target: { value: "other_style.json" },
      });
      fireEvent.click(screen.getByLabelText("Create Layer Button"));

      expect(
        await screen.findByText(
          "Invalid JSON or failed to fetch/parse the file.",
        ),
      ).toBeInTheDocument();
      expect(addMapLayer).not.toHaveBeenCalled();
    } finally {
      global.fetch = realFetch;
    }
  });

  test("a ramp-styled GeoTIFF always guards the alpha band", async () => {
    // Exercises the right side of the hasNodata predicate: other ramp tests
    // leave nodata unset, so only the Zarr short-circuit is covered there.
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Nodata Ramp GeoTIFF" },
      sourceProps: { type: "GeoTIFF", props: { url: "x.tif" } },
      style: { rampName: "viridis", rampMin: "0", rampMax: "100" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    // The alpha guard is part of the compiled style, which applyAutoRamp
    // builds for the file at load (covered in geoTIFFStyle.test.js); the save
    // carries the settings it is built from.
    expect(addMapLayer.mock.calls[0][0].configuration.style).toEqual({
      rampName: "viridis",
      rampMin: "0",
      rampMax: "100",
    });
  });
});

describe("MapLayerModal GeoJSON URL path", () => {
  test("save with a GeoJSON URL string stores it directly without uploading", async () => {
    // A URL bypasses the saveLayerJSON upload and is stored directly on
    // source.geojson, for the map to fetch.
    const uploadSpy = jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "should-not-upload.json" });
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Remote GeoJSON" },
      sourceProps: {
        type: "GeoJSON",
        props: {},
        geojson: "https://example.com/data.geojson",
      },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedSource = addMapLayer.mock.calls[0][0].configuration.props.source;
    // URL was stored verbatim — no upload roundtrip.
    expect(savedSource.geojson).toBe("https://example.com/data.geojson");
    expect(uploadSpy).not.toHaveBeenCalled();
  });
});

describe("MapLayerModal categorical raster save path", () => {
  const renderCategorical = (flat, addMapLayer) => {
    const { sourceProps, style } = splitLayerInfo({
      type: "GeoTIFF",
      rampName: "turbo",
      props: { url: "lu.tif" },
      ...flat,
    });
    return render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{ layerProps: { name: "Land Use" }, sourceProps, style }}
      />,
    );
  };

  test("saves the class table as the layer's style settings", async () => {
    const addMapLayer = jest.fn();
    renderCategorical(
      {
        styleMode: "categorical",
        classes: [
          { value: "0", color: "#aaa", label: "Bare" },
          { value: "1", color: "#bbb", label: "Crop" },
        ],
        fallbackColor: "#999999",
      },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const saved = addMapLayer.mock.calls[0][0];
    const style = saved.configuration.style;
    expect(style.styleMode).toBe("categorical");
    expect(style.classes).toHaveLength(2);
    expect(style.fallbackColor).toBe("#999999");
    // The ramp name survives so switching back does not lose the palette.
    expect(style.rampName).toBe("turbo");
    // The compiled match expression, and the raw-value/nearest-neighbor source
    // behavior that goes with it, are derived from these at load -- see
    // applyStartingRasterStyle in ModuleLoader.test.js -- so neither is saved.
    expect(style).not.toHaveProperty("color");
    expect(saved.configuration.props.source.props).not.toHaveProperty(
      "normalize",
    );
  });

  test("keeps a reversed palette on a categorical layer", async () => {
    // Persisted only when set, so an unreversed layer's config stays as it was
    // before the option existed -- and switching back to a ramp keeps both the
    // palette and its direction.
    const addMapLayer = jest.fn();
    renderCategorical(
      {
        styleMode: "categorical",
        rampReverse: true,
        classes: [{ value: "0", color: "#aaa" }],
      },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const style = addMapLayer.mock.calls[0][0].configuration.style;
    expect(style.rampReverse).toBe(true);
    expect(style.rampName).toBe("turbo");
  });

  test("drops half-filled class rows rather than saving them as class 0", async () => {
    const addMapLayer = jest.fn();
    renderCategorical(
      {
        styleMode: "categorical",
        classes: [
          { value: "2", color: "#ccc" },
          { value: "", color: "#ddd" },
        ],
      },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const style = addMapLayer.mock.calls[0][0].configuration.style;
    expect(style.classes).toEqual([{ value: "2", color: "#ccc" }]);
  });

  test("falls back to the ramp when no class is usable", async () => {
    const addMapLayer = jest.fn();
    renderCategorical(
      { styleMode: "categorical", classes: [{ value: "", color: "#aaa" }] },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const saved = addMapLayer.mock.calls[0][0];
    expect(saved.configuration.style.styleMode).toBeUndefined();
    expect(saved.configuration.style.classes).toBeUndefined();
    expect(saved.configuration.style.rampName).toBe("turbo");
  });
});

describe("MapLayerModal ranges raster save path", () => {
  const renderRanges = (flat, addMapLayer) => {
    const { sourceProps, style } = splitLayerInfo({
      type: "GeoTIFF",
      rampName: "turbo",
      props: { url: "flow.tif", mask_below: "0" },
      ...flat,
    });
    return render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{ layerProps: { name: "Streamflow" }, sourceProps, style }}
      />,
    );
  };

  test("saves the ranges table as the layer's style settings", async () => {
    const addMapLayer = jest.fn();
    renderRanges(
      {
        styleMode: "ranges",
        // Entry order is kept in the saved table; only the style is sorted.
        classes: [
          { value: "10", color: "#ccc", label: "2 to 10" },
          { value: "2", color: "#bbb", label: "up to 2" },
        ],
        fallbackColor: "#999999",
      },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const saved = addMapLayer.mock.calls[0][0];
    const style = saved.configuration.style;
    expect(style.styleMode).toBe("ranges");
    // Entry order is kept in the saved table; sorting belongs to the compiled
    // style, which is built at load from these settings.
    expect(style.classes).toEqual([
      { value: "10", color: "#ccc", label: "2 to 10" },
      { value: "2", color: "#bbb", label: "up to 2" },
    ]);
    expect(style.fallbackColor).toBe("#999999");
    expect(style.rampName).toBe("turbo");
    expect(style).not.toHaveProperty("color");
    // The mask stays a source property, outside the style entirely.
    expect(saved.configuration.props.source.props.mask_below).toBe("0");
  });

  test("falls back to the ramp when no class is usable", async () => {
    const addMapLayer = jest.fn();
    renderRanges(
      { styleMode: "ranges", classes: [{ value: "", color: "#aaa" }] },
      addMapLayer,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    const saved = addMapLayer.mock.calls[0][0];
    expect(saved.configuration.style.styleMode).toBeUndefined();
    expect(saved.configuration.style.classes).toBeUndefined();
    expect(saved.configuration.style.rampName).toBe("turbo");
  });
});

describe("buildRuntimeRasterSource", () => {
  test("drops the URL and keeps the rest of the source props", () => {
    // Each plugin fetch names the file, so a dynamic layer saves no URL of its
    // own. Everything else describing the file is kept, the mask included.
    expect(
      buildRuntimeRasterSource({
        url: "ignored.tif",
        mask_below: "0",
        projection: "EPSG:3857",
      }),
    ).toEqual({
      type: "GeoTIFF",
      props: { mask_below: "0", projection: "EPSG:3857" },
    });
  });

  test("carries no styling: that is the layer's saved style", () => {
    expect(buildRuntimeRasterSource({ url: "ignored.tif" })).toEqual({
      type: "GeoTIFF",
      props: {},
    });
  });

  test("tolerates being given nothing", () => {
    expect(buildRuntimeRasterSource()).toEqual({ type: "GeoTIFF", props: {} });
  });
});

describe("MapLayerModal GeoTIFF ramp round-trip persistence", () => {
  test("persists rampName/rampMin/rampMax on configuration.style", async () => {
    // Regression: without this, re-opening a ramp-styled GeoTIFF layer in the
    // modal shows empty ramp inputs, because the saved style is what the pane
    // reads them back from.
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Ramped Round-Trip" },
      sourceProps: { type: "GeoTIFF", props: { url: "rt.tif" } },
      style: { rampName: "RdYlBu", rampMin: "277", rampMax: "300" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedStyle = addMapLayer.mock.calls[0][0].configuration.style;
    expect(savedStyle).toEqual({
      rampName: "RdYlBu",
      rampMin: "277",
      rampMax: "300",
    });
    // The bounds are the author's; nothing resolved or compiled rides along.
    expect(addMapLayer.mock.calls[0][0].configuration.props.source).toEqual({
      type: "GeoTIFF",
      props: { url: "rt.tif" },
    });
  });
});

describe("MapLayerModal GeoTIFF ramp-style save path (Unit 7)", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  test("saves a ramp-styled GeoTIFF as an object-literal style (bypasses saveLayerJSON)", async () => {
    // Spy on appAPI.uploadJSON — the backend call made by saveLayerJSON.
    // For GeoTIFF ramp styling, it must NOT be invoked.
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON").mockResolvedValue({
      success: true,
      filename: "should-not-be-used.json",
    });

    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Viridis Raster" },
      sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
      style: { rampName: "viridis", rampMin: "0", rampMax: "100" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedConfig = addMapLayer.mock.calls[0][0];
    const savedStyle = savedConfig.configuration.style;

    // Style is an object literal, not a filename string.
    expect(typeof savedStyle).toBe("object");
    expect(savedStyle).not.toBeNull();
    expect(Array.isArray(savedStyle)).toBe(false);
    // Settings, not a compiled expression: the OpenLayers style depends on the
    // file, so it is built at load (geoTIFFStyle.test.js covers it).
    expect(savedStyle).toEqual({
      rampName: "viridis",
      rampMin: "0",
      rampMax: "100",
    });

    // Most important regression guard: the backend upload was NOT called.
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test("GeoTIFF with no explicit range saves the turbo default and no bounds", async () => {
    const uploadSpy = jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "x.json" });

    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Default-shader GeoTIFF" },
      sourceProps: {
        type: "GeoTIFF",
        props: {
          url: "a.tif",
        },
      },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedConfig = addMapLayer.mock.calls[0][0];
    // Turbo default, and no bounds -- empty means "fit it to the file", which
    // applyAutoRamp does at load.
    expect(savedConfig.configuration.style).toEqual({ rampName: "turbo" });
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test("Zarr source saves as a WebGLTile layer with a normalized turbo ramp", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Flood Depth" },
      sourceProps: {
        type: "Zarr",
        props: {
          url: "https://x/store.zarr",
          variable: "depth",
          index: "5",
        },
      },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedConfig = addMapLayer.mock.calls[0][0];
    // WebGLTile layer with the Zarr source and its fields preserved for editing.
    expect(savedConfig.configuration.type).toBe("WebGLTile");
    const source = savedConfig.configuration.props.source;
    expect(source.type).toBe("Zarr");
    expect(source.props.url).toBe("https://x/store.zarr");
    expect(source.props.variable).toBe("depth");
    expect(source.props.index).toBe("5");
    // Turbo default and no bounds, so each slice is auto-scaled at load.
    expect(savedConfig.configuration.style).toEqual({ rampName: "turbo" });
  });

  test("GeoTIFF with rampName and empty range gets a normalized style", async () => {
    const uploadSpy = jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "x.json" });

    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Auto Ramp GeoTIFF" },
      sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
      style: { rampName: "viridis", rampMin: "", rampMax: "" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedConfig = addMapLayer.mock.calls[0][0];
    // Empty bounds are dropped rather than saved as empty strings, so they
    // read as "fit to the file" when the layer loads.
    expect(savedConfig.configuration.style).toEqual({ rampName: "viridis" });
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  test("saves a half-pinned ramp range without throwing", async () => {
    // Only one bound entered. The bound that was set is kept and the empty one
    // stays absent, so applyAutoRamp resolves it from the file at load.
    jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "x.json" });

    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "Half Pinned GeoTIFF" },
          sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
          style: { rampName: "viridis", rampMin: "0", rampMax: "" },
        }}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

    // The pinned bound survives; the empty one stays absent so it gets resolved.
    expect(addMapLayer.mock.calls[0][0].configuration.style).toEqual({
      rampName: "viridis",
      rampMin: "0",
    });
  });

  test("a resave carries whichever ramp the layer was opened with", async () => {
    jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "x.json" });

    // First render: viridis.
    const addMapLayerA = jest.fn();
    const layerInfoA = {
      layerProps: { name: "Ramp Layer A" },
      sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
      style: { rampName: "viridis", rampMin: "0", rampMax: "100" },
    };

    const { unmount } = render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayerA}
        layerInfo={layerInfoA}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayerA).toHaveBeenCalledTimes(1);
    });
    const viridis = addMapLayerA.mock.calls[0][0].configuration.style;
    unmount();

    // Second render: turbo.
    const addMapLayerB = jest.fn();
    const layerInfoB = {
      layerProps: { name: "Ramp Layer B" },
      sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
      style: { rampName: "turbo", rampMin: "0", rampMax: "100" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayerB}
        layerInfo={layerInfoB}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayerB).toHaveBeenCalledTimes(1);
    });
    const turbo = addMapLayerB.mock.calls[0][0].configuration.style;

    // Same bounds, different palette. The colors the two compile to differ as
    // well, which colorRamps.test.js covers; what is saved is the name.
    expect(viridis).toEqual({
      rampName: "viridis",
      rampMin: "0",
      rampMax: "100",
    });
    expect(turbo).toEqual({ rampName: "turbo", rampMin: "0", rampMax: "100" });
  });

  test("non-GeoTIFF vector layer with a style still uploads via saveLayerJSON", async () => {
    const uploadSpy = jest.spyOn(appAPI, "uploadJSON").mockResolvedValue({
      success: true,
      filename: "vector-style.json",
    });

    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    // Style on the layer — simulates what happens when a vector style is
    // entered in StylePane.
    const layerInfo = {
      layerProps: { name: "Vector Layer" },
      sourceProps: {
        type: "ESRI Feature Service",
        props: { url: "https://example.com", layer: "0" },
      },
      style: JSON.stringify({ version: 8, sources: {}, layers: [] }),
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    // Non-GeoTIFF still goes through the upload path.
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    const savedStyle = addMapLayer.mock.calls[0][0].configuration.style;
    expect(savedStyle).toBe("vector-style.json");
  });

  test("GeoTIFF ramp save with rampMin === rampMax saves both bounds", async () => {
    jest
      .spyOn(appAPI, "uploadJSON")
      .mockResolvedValue({ success: true, filename: "x.json" });

    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Degenerate Ramp" },
      sourceProps: { type: "GeoTIFF", props: { url: "a.tif" } },
      style: { rampName: "viridis", rampMin: "50", rampMax: "50" },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    // A degenerate range is the author's to make, and is saved as entered.
    // What it compiles to is applyAutoRamp's problem, which falls back to
    // normalized rendering (ModuleLoader.test.js covers that).
    expect(addMapLayer.mock.calls[0][0].configuration.style).toEqual({
      rampName: "viridis",
      rampMin: "50",
      rampMax: "50",
    });
  });
});

describe("MapLayerModal save path regression for non-GeoTIFF sources", () => {
  test("Vector Tile save still splits comma-separated urls", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Vector Tile Layer" },
      sourceProps: {
        type: "Vector Tile",
        props: {
          urls: "a_url,b_url",
        },
      },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedProps =
      addMapLayer.mock.calls[0][0].configuration.props.source.props;
    expect(savedProps.urls).toEqual(["a_url", "b_url"]);
    expect(savedProps.sources).toBeUndefined();
  });

  test("Static Image save preserves imageExtent string", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Static Image Layer" },
      sourceProps: {
        type: "Static Image",
        props: {
          url: "https://example.com/image.png",
          projection: "EPSG:4326",
          imageExtent: "10, 20, 30, 40",
        },
      },
    };

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const savedProps =
      addMapLayer.mock.calls[0][0].configuration.props.source.props;
    expect(savedProps.url).toBe("https://example.com/image.png");
    expect(savedProps.projection).toBe("EPSG:4326");
    expect(savedProps.imageExtent).toBe("10, 20, 30, 40");
    expect(savedProps.sources).toBeUndefined();
  });
});

describe("MapLayerModal plugin layer", () => {
  test("fetchPluginDefaults sets configuration", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: {},
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) => {
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: {
                configuration: {
                  layerVisibility: false,
                  props: {
                    name: "Some Plugin Layer",
                  },
                },
                attributeAliases: { test: { name: "Name Alias", id: "ID" } },
                attributeVariables: { test: { name: "Name Variable" } },
                omittedPopupAttributes: { test: ["omitted"] },
                queryable: false,
                legend: "default",
              },
            }),
            ctx.set("Content-Type", "application/json"),
          );
        },
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument();
    });

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    expect(addMapLayer).toHaveBeenLastCalledWith({
      attributeAliases: {
        "Some Plugin Layer": {
          id: "ID",
          name: "Name Alias",
        },
      },
      attributeVariables: {
        "Some Plugin Layer": {
          name: "Name Variable",
        },
      },
      configuration: {
        layerVisibility: false,
        props: {
          layerId: 12345678,
          name: "Some Plugin Layer",
          pluginSource: {
            args: {},
            source: "custom_layer_test",
          },
          source: {
            geojson: {
              crs: {
                properties: {
                  name: "EPSG:4326",
                },
                type: "name",
              },
              features: [],
              type: "FeatureCollection",
            },
            props: {},
            type: "GeoJSON",
          },
        },
        type: "VectorLayer",
      },
      legend: "default",
      omittedPopupAttributes: {
        "Some Plugin Layer": ["omitted"],
      },
      tablePopupType: "none",
    });
  });

  test("fetchPluginDefaults keeps the author's attribute row order", async () => {
    // Plugins never supply an order, and the Attributes table is not re-read
    // on Fetch defaults, so the table keeps showing the author's order. The
    // saved order has to match it rather than reset to source order.
    const addMapLayer = jest.fn();
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: {
                configuration: { props: { name: "Some Plugin Layer" } },
                attributeAliases: { test: { name: "Name Alias" } },
              },
            }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "Some Plugin Layer" },
          sourceProps: {
            type: "Stream Gauges (Dynamic)",
            source: "custom_layer_test",
            args: {},
            props: {},
          },
          attributeProps: {
            order: { "Some Plugin Layer": ["id", "name"] },
          },
        }}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));
    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument();
    });

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    expect(addMapLayer.mock.calls[0][0].attributeOrder).toEqual({
      "Some Plugin Layer": ["id", "name"],
    });
  });

  test("fetchPluginDefaults loads the scaffold's hover list", async () => {
    const addMapLayer = jest.fn();
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: {
                configuration: { props: { name: "Some Plugin Layer" } },
                tablePopupType: "hover",
                hoverPopupAttributes: { test: ["name"] },
              },
            }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "Some Plugin Layer" },
          sourceProps: {
            type: "Stream Gauges (Dynamic)",
            source: "custom_layer_test",
            args: {},
            props: {},
          },
        }}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));
    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument();
    });

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    const saved = addMapLayer.mock.calls[0][0];
    expect(saved.tablePopupType).toBe("hover");
    expect(saved.hoverPopupAttributes).toEqual({
      "Some Plugin Layer": ["name"],
    });
    expect(saved).not.toHaveProperty("omittedHoverAttributes");
  });

  test("fetchPluginDefaults sets configuration without data returned", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) => {
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
            }),
            ctx.set("Content-Type", "application/json"),
          );
        },
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument();
    });

    const createLayerButton = await screen.findByLabelText(
      "Create Layer Button",
    );
    fireEvent.click(createLayerButton);

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    expect(addMapLayer).toHaveBeenLastCalledWith({
      configuration: {
        props: {
          layerId: 12345678,
          name: "Plugin Layer",
          pluginSource: {
            args: {},
            source: "custom_layer_test",
          },
          source: {
            geojson: {
              crs: {
                properties: {
                  name: "EPSG:4326",
                },
                type: "name",
              },
              features: [],
              type: "FeatureCollection",
            },
            props: {},
            type: "GeoJSON",
          },
        },
        type: "VectorLayer",
      },
    });
  });

  test("fetchPluginDefaults; API call not successful", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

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

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    expect(
      await screen.findByText(/Failed to fetch plugin defaults. Check logs./),
    ).toBeInTheDocument();
  });

  test("fetchPluginDefaults; API call not successful with message", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) => {
          return res(
            ctx.status(200),
            ctx.json({
              success: false,
              data: {
                error: "Something went wrong",
              },
            }),
            ctx.set("Content-Type", "application/json"),
          );
        },
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    expect(await screen.findByText(/Something went wrong/)).toBeInTheDocument();
  });

  test("fetchPluginDefaults; API call fails", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockRejectedValue(new Error());

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    expect(
      await screen.findByText(/Failed to fetch plugin defaults./),
    ).toBeInTheDocument();

    spy.mockRestore();
  });

  test("fetchPluginDefaults; API call fails with message", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockRejectedValue(new Error("Some error occurred"));

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    const fetchPluginDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    fireEvent.click(fetchPluginDefaultsButton);

    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();

    expect(await screen.findByText(/Some error occurred/)).toBeInTheDocument();

    spy.mockRestore();
  });

  test("fetchPluginDefaults filters source and pluginSource keys from scaffold layerProps", async () => {
    // Covers MapLayer.js line 495 — the filter callback inside
    // fetchPluginDefaults that strips `source` and `pluginSource` from the
    // scaffold's configuration.props before they become layerProps. Other
    // keys (opacity, name) pass through.
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    const layerInfo = {
      layerProps: { name: "Plugin Layer" },
      sourceProps: {
        type: "Stream Gauges (Dynamic)",
        source: "custom_layer_test",
        args: {},
        props: {},
      },
    };

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) => {
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: {
                configuration: {
                  props: {
                    name: "Scaffold Name",
                    opacity: 0.7,
                    source: { type: "GeoJSON", props: {} },
                    pluginSource: {
                      source: "custom_layer_test",
                      args: {},
                    },
                  },
                },
              },
            }),
            ctx.set("Content-Type", "application/json"),
          );
        },
      ),
    );

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                tags: ["hydrology", "gauges", "live"],
                attribution: "",
                description:
                  "Live stream gauge locations, color-coded by current flow.",
                loading_icon: true,
                restricted: false,
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));

    // Wait for the scaffold to be applied: opacity 0.7 propagates into
    // layerProps and renders in the Layer pane's property table. This proves
    // the filter at line 495 has run and setLayerProps has flushed before we
    // click Save.
    fireEvent.click(screen.getByText("Layer"));
    await waitFor(() => {
      expect(screen.getByDisplayValue("0.7")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });

    const saved = addMapLayer.mock.calls[0][0];
    // Non-source/non-pluginSource scaffold prop survived the filter.
    expect(saved.configuration.props.opacity).toBe(0.7);
    // User-set name is preserved over the scaffold's "Scaffold Name".
    expect(saved.configuration.props.name).toBe("Plugin Layer");
    // saveLayer's runtime branch overwrites source with the placeholder
    // GeoJSON FC — proving the scaffold's source object never bled into
    // layerProps and then back out via the spread.
    expect(saved.configuration.props.source.type).toBe("GeoJSON");
    expect(saved.configuration.props.source.geojson.features).toEqual([]);
    // pluginSource is rebuilt from sourceProps, not the scaffold's value.
    expect(saved.configuration.props.pluginSource).toEqual({
      source: "custom_layer_test",
      args: {},
    });
  });

  test("offers Zoom To Layer On Change once a dynamic plugin is picked", async () => {
    // A new layer has no pluginSource until it is saved, so the row has to
    // follow the source type picked on the Source tab.
    const spy = jest.spyOn(appAPI, "getVisualizationData").mockResolvedValue({
      success: true,
      data: { configuration: { props: { name: "Scaffold Name" } } },
    });

    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={jest.fn()}
        layerInfo={{}}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "custom_layer_test",
                value: "Stream Gauges (Dynamic)",
                label: "Stream Gauges (Dynamic)",
                args: {},
                type: "map_layer",
                dynamic_map_layer: true,
              },
            ],
          },
        ]}
      />,
    );
    const zoomRow = () => screen.queryByText("Zoom To Layer On Change");
    // The first row of the Zoom To Layer table; the Zoom Limit is the second.
    const zoomTable = () =>
      within(screen.getByRole("region", { name: "Zoom To Layer" }));
    const zoomCheckbox = () => zoomTable().getByLabelText("value Input 0");
    const zoomLimit = () => zoomTable().getByLabelText("value Input 1");
    // Other editor reads hit the same endpoint, so the scaffold landing is
    // what marks the defaults as applied, not a call count.
    const nameInput = () => screen.getByLabelText("Name Input");

    // No source type yet: not a dynamic layer.
    expect(await screen.findByText("Image Ratio")).toBeInTheDocument();
    expect(zoomRow()).not.toBeInTheDocument();

    // Picking the plugin fetches its defaults, as the Source tab always does.
    fireEvent.click(screen.getByText("Source"));
    selectEvent.openMenu(screen.getByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText("Stream Gauges (Dynamic)"));
    await waitFor(() => expect(nameInput()).toHaveValue("Scaffold Name"));

    fireEvent.click(screen.getByText("Layer"));
    expect(zoomRow()).toBeInTheDocument();
    fireEvent.click(zoomCheckbox());
    expect(zoomCheckbox()).toBeChecked();
    fireEvent.change(zoomLimit(), { target: { value: "13" } });
    expect(zoomLimit()).toHaveValue(13);

    // Fetch defaults replaces the layer props with the plugin's, and no plugin
    // sets either: both rows stay, unticked and blank.
    fireEvent.click(screen.getByText("Source"));
    fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));
    await waitFor(() => expect(zoomCheckbox()).not.toBeChecked());
    expect(zoomLimit()).toHaveValue(null);
    await waitFor(() =>
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText("Layer"));
    expect(zoomRow()).toBeInTheDocument();

    // A static GeoJSON layer can be fitted too, so the row stays.
    fireEvent.click(screen.getByText("Source"));
    selectEvent.openMenu(screen.getByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText("GeoJSON"));
    expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Layer"));
    expect(zoomRow()).toBeInTheDocument();

    // A WMS layer is drawn by its server, so the browser cannot fit the map to
    // it, and the row goes.
    fireEvent.click(screen.getByText("Source"));
    selectEvent.openMenu(screen.getByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText("WMS"));
    await waitFor(() =>
      expect(screen.queryByText("Upload GeoJSON file")).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText("Layer"));
    expect(zoomRow()).not.toBeInTheDocument();
    expect(screen.getByText("Image Ratio")).toBeInTheDocument();

    spy.mockRestore();
  });
});

describe("MapLayerModal Popup pane (in-memory popup config)", () => {
  // popupConfig now lives entirely in the layer's args_string and rides
  // along with the rest of the dashboard save — no separate API call,
  // no premature DB persistence. These tests assert the in-memory
  // attach (no spy on appAPI.updatePopup; that function no longer exists).

  test("renders the Custom Modal Popup tab alongside the existing tabs", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={{}}
      />,
    );

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Custom Modal Popup")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Custom Modal Popup"));
    expect(
      await screen.findByLabelText("Enable Custom Popup Modal"),
    ).not.toBeChecked();
  });

  test("saving a layer with the modal popup enabled attaches popupConfig to mapConfiguration", async () => {
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={{
          sourceProps: {
            type: "ESRI Image and Map Service",
            props: { url: "https://example.com" },
          },
          layerProps: { name: "Layer A" },
        }}
      />,
    );

    fireEvent.click(await screen.findByText("Custom Modal Popup"));
    fireEvent.click(screen.getByLabelText("Enable Custom Popup Modal"));

    fireEvent.click(await screen.findByLabelText("Create Layer Button"));

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalled();
    });
    const passedConfig = addMapLayer.mock.calls[0][0];
    expect(passedConfig.popupConfig).toBeTruthy();
    expect(passedConfig.popupConfig.mode).toBe("modal");
  });

  test("parent modal drops zIndex to 1050 while the layout editor is open", async () => {
    const existingPopupConfig = {
      mode: "modal",
      position: { leftPct: 20, topPct: 20, widthPct: 60, heightPct: 60 },
      titleTemplate: "",
      gridItems: [],
    };
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={{
          sourceProps: {
            type: "ESRI Image and Map Service",
            props: { url: "https://example.com" },
          },
          layerProps: { name: "Layer B" },
          popupConfig: existingPopupConfig,
        }}
      />,
    );

    fireEvent.click(await screen.findByText("Custom Modal Popup"));
    fireEvent.click(await screen.findByLabelText("Edit Popup Layout Button"));

    await waitFor(() => {
      const dialogs = screen.getAllByRole("dialog");
      const outer = dialogs.find((d) => d.className.includes("map-layer"));
      expect(outer.style.zIndex).toBe("1050");
    });
  });

  // Covers the `onClose: () => setShowLayoutEditor(false)` handler at
  // MapLayer.js:723. Cancel must unmount the editor, drop the parent
  // modal's zIndex back to undefined, and discard any local edits made
  // inside the editor (i.e., `popupConfig.gridItems` is unchanged).
  test("cancelling the layout editor closes it and discards in-editor edits", async () => {
    const seedGridItem = {
      i: "1",
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      source: "Text",
      args_string: "{}",
      metadata_string: "{}",
      uuid: "seed-uuid",
      id: null,
    };
    const existingPopupConfig = {
      mode: "modal",
      position: { leftPct: 20, topPct: 20, widthPct: 60, heightPct: 60 },
      titleTemplate: "",
      gridItems: [seedGridItem],
    };
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={{
          sourceProps: {
            type: "ESRI Image and Map Service",
            props: { url: "https://example.com" },
          },
          layerProps: { name: "Layer C" },
          popupConfig: existingPopupConfig,
        }}
      />,
    );

    fireEvent.click(await screen.findByText("Custom Modal Popup"));
    fireEvent.click(await screen.findByLabelText("Edit Popup Layout Button"));

    expect(
      await screen.findByLabelText("Popup Layout Editor Modal"),
    ).toBeInTheDocument();

    // Diverge the editor's local state from the seed so cancelling has
    // something concrete to discard.
    fireEvent.click(
      await screen.findByLabelText("Add Popup Visualization Button"),
    );

    fireEvent.click(screen.getByLabelText("Cancel Popup Layout Editor"));

    await waitFor(() => {
      expect(
        screen.queryByLabelText("Popup Layout Editor Modal"),
      ).not.toBeInTheDocument();
    });

    // Parent modal's style ternary returns `undefined` when neither
    // showLayoutEditor nor showingSubModal is true — inline `style` is
    // unset, so the dialog's style.zIndex reads as empty string.
    const outer = screen
      .getAllByRole("dialog")
      .find((d) => d.className.includes("map-layer"));
    expect(outer.style.zIndex).toBe("");

    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });
    const passedConfig = addMapLayer.mock.calls[0][0];
    // Cancel discards the editor-local gridItem; the seed survives.
    expect(passedConfig.popupConfig.gridItems).toEqual([seedGridItem]);
  });

  // Covers the `onSave: (nextGridItems) => { setPopupConfig(...); setShowLayoutEditor(false); }`
  // handler at MapLayer.js:725-730. Save must (a) close the editor and
  // (b) propagate the edited gridItems back into popupConfig so the
  // parent modal's saveLayer carries them along.
  test("saving the layout editor propagates edited gridItems into popupConfig", async () => {
    const existingPopupConfig = {
      mode: "modal",
      position: { leftPct: 20, topPct: 20, widthPct: 60, heightPct: 60 },
      titleTemplate: "",
      gridItems: [],
    };
    const handleModalClose = jest.fn();
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={handleModalClose}
        addMapLayer={addMapLayer}
        layerInfo={{
          sourceProps: {
            type: "ESRI Image and Map Service",
            props: { url: "https://example.com" },
          },
          layerProps: { name: "Layer D" },
          popupConfig: existingPopupConfig,
        }}
      />,
    );

    fireEvent.click(await screen.findByText("Custom Modal Popup"));
    fireEvent.click(await screen.findByLabelText("Edit Popup Layout Button"));
    expect(
      await screen.findByLabelText("Popup Layout Editor Modal"),
    ).toBeInTheDocument();

    fireEvent.click(
      await screen.findByLabelText("Add Popup Visualization Button"),
    );

    fireEvent.click(screen.getByLabelText("Save Popup Layout Editor"));

    await waitFor(() => {
      expect(
        screen.queryByLabelText("Popup Layout Editor Modal"),
      ).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => {
      expect(addMapLayer).toHaveBeenCalledTimes(1);
    });
    const passedConfig = addMapLayer.mock.calls[0][0];
    expect(passedConfig.popupConfig.gridItems).toHaveLength(1);
    const addedItem = passedConfig.popupConfig.gridItems[0];
    // Shape from buildNewGridItem in PopupLayoutEditor.js. The uuid is a
    // generated v4 string, so just assert its type rather than pinning it.
    expect(addedItem).toEqual(
      expect.objectContaining({
        i: "1",
        x: 0,
        y: 0,
        w: 20,
        h: 20,
        source: "",
        args_string: "{}",
        id: null,
      }),
    );
    // uuidv4() is exercised by buildNewGridItem; the test-file crypto
    // mock above leaves the value's exact type implementation-defined, so
    // just verify the property is present (the meaningful assertion is
    // that the editor's saved item flowed through to popupConfig).
    expect(addedItem).toHaveProperty("uuid");
  });

  test.each([
    ["an added tab", {}, "Add Popup Tab Button", ["Tab 1", "Tab 2"]],
    // Its two tabs are down to one, which is saved without the key.
    [
      "no tabs once one is left",
      { tabs: [{ id: "a", name: "Only" }] },
      "Add Popup Visualization Button",
      undefined,
    ],
  ])("saving the layout editor saves %s", async (_, saved, button, names) => {
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          sourceProps: {
            type: "ESRI Image and Map Service",
            props: { url: "https://example.com" },
          },
          layerProps: { name: "Layer E" },
          popupConfig: { mode: "modal", gridItems: [], ...saved },
        }}
      />,
    );
    fireEvent.click(await screen.findByText("Custom Modal Popup"));
    fireEvent.click(await screen.findByLabelText("Edit Popup Layout Button"));
    fireEvent.click(await screen.findByLabelText(button));
    fireEvent.click(screen.getByLabelText("Save Popup Layout Editor"));
    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    const { popupConfig } = addMapLayer.mock.calls[0][0];
    expect(popupConfig.tabs?.map(({ name }) => name)).toEqual(names);
    expect("tabs" in popupConfig).toBe(names !== undefined);
  });
});

describe("rekeyAttributeMapToLayer", () => {
  test("rekeys attribute map keys to match layer name", () => {
    const attributeMap = {
      "Old Layer Name": { attributes: ["attr1", "attr2"] },
    };
    const layerName = "New Layer Name";
    const rekeyedMap = rekeyAttributeMapToLayer(attributeMap, layerName);
    expect(rekeyedMap).toEqual({
      "New Layer Name": { attributes: ["attr1", "attr2"] },
    });
  });

  test("returns empty object if original map is empty", () => {
    const attributeMap = {};
    const layerName = "Any Layer Name";
    const rekeyedMap = rekeyAttributeMapToLayer(attributeMap, layerName);
    expect(rekeyedMap).toEqual({});
  });

  test("returns original map if no map is provided", () => {
    const layerName = "Nonexistent Layer Name";
    const rekeyedMap = rekeyAttributeMapToLayer(null, layerName);
    expect(rekeyedMap).toEqual(null);
  });

  test("returns original map if map is string instead of object", () => {
    const attributeMap = "This is not an object";
    const layerName = "Any Layer Name";
    const rekeyedMap = rekeyAttributeMapToLayer(attributeMap, layerName);
    expect(rekeyedMap).toEqual("This is not an object");
  });

  test("returns original map if target layer name is not provided", () => {
    const attributeMap = {
      "Old Layer Name": { attributes: ["attr1", "attr2"] },
    };
    const rekeyedMap = rekeyAttributeMapToLayer(attributeMap, null);
    expect(rekeyedMap).toEqual({
      "Old Layer Name": { attributes: ["attr1", "attr2"] },
    });
  });
});

describe("MapLayerModal Show on Click and Show on Hover", () => {
  const gaugeFields = {
    Gauges: [
      { name: "id", alias: "id" },
      { name: "flow", alias: "flow" },
    ],
  };

  const esriLayerInfo = (attributeProps) => ({
    layerProps: { name: "Gauges" },
    sourceProps: {
      type: "ESRI Image and Map Service",
      props: { url: "Some Url" },
    },
    attributeProps,
  });

  const mountModal = (layerInfo) => {
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
      />,
    );
    return addMapLayer;
  };

  // Opens the layer on its Attributes tab, its discovered rows on screen.
  const openDiscovered = async (attributeProps) => {
    mockedGetLayerAttributes.mockResolvedValue(gaugeFields);
    const addMapLayer = mountModal(esriLayerInfo(attributeProps));
    fireEvent.click(await screen.findByText("Attributes/Table Popup"));
    await screen.findByLabelText("Move id down");
    return addMapLayer;
  };

  const save = async (addMapLayer) => {
    fireEvent.click(screen.getByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    return addMapLayer.mock.calls[0][0];
  };

  const checkedStates = (label) =>
    screen.getAllByLabelText(label).map((checkbox) => checkbox.checked);

  // Loads into a new layer a template of the Gauges layer, carrying the given
  // popup settings.
  const loadTemplate = async (popupSettings) => {
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: {
                configuration: {
                  type: "ImageLayer",
                  props: {
                    name: "Gauges",
                    source: {
                      type: "ESRI Image and Map Service",
                      props: { url: "Some Url" },
                    },
                  },
                },
                ...popupSettings,
              },
            }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );
    mockedGetLayerAttributes.mockResolvedValue(gaugeFields);
    const addMapLayer = mountModal({});
    selectEvent.openMenu(screen.getByLabelText("Layer Templates Input"));
    fireEvent.click(await screen.findByText("Map Layer Template Example"));
    await waitFor(() =>
      expect(screen.getByLabelText("Name Input").value).toBe("Gauges"),
    );
    return addMapLayer;
  };

  test("a new discovered layer saves what it saved before hover", async () => {
    const addMapLayer = await openDiscovered(undefined);

    expect(checkedStates("Show on Click row")).toEqual([true, true]);
    expect(checkedStates("Show on Hover row")).toEqual([false, false]);

    const saved = await save(addMapLayer);
    expect(saved).not.toHaveProperty("tablePopupType");
    expect(saved).not.toHaveProperty("hoverPopupAttributes");
    expect(saved).not.toHaveProperty("omittedHoverAttributes");
    expect(saved).not.toHaveProperty("omittedPopupAttributes");
  });

  test("a hover field and a moved row save as both, with one order for both events", async () => {
    const addMapLayer = await openDiscovered(undefined);

    fireEvent.click(screen.getAllByLabelText("Show on Hover row")[1]);
    fireEvent.click(screen.getByLabelText("Move flow up"));

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("both");
    expect(saved.hoverPopupAttributes).toEqual({ Gauges: ["flow"] });
    expect(saved.attributeOrder).toEqual({ Gauges: ["flow", "id"] });
    expect(saved).not.toHaveProperty("omittedPopupAttributes");
    expect(saved).not.toHaveProperty("omittedHoverAttributes");
  });

  test("a click layer that links variables stays click with every field unchecked", async () => {
    // Covers R28, and that the modal hands the pane how the layer opened.
    const addMapLayer = await openDiscovered({
      variables: { Gauges: { id: "Gauge" } },
    });

    fireEvent.click(screen.getByLabelText("Show on Click header"));

    const saved = await save(addMapLayer);
    expect(saved).not.toHaveProperty("tablePopupType");
    expect(saved.omittedPopupAttributes).toEqual({ Gauges: ["id", "flow"] });
    expect(saved.attributeVariables).toEqual({ Gauges: { id: "Gauge" } });
  });

  test("a None layer that links variables is saved as None", async () => {
    const addMapLayer = await openDiscovered({
      variables: { Gauges: { id: "Gauge" } },
      tablePopupType: "none",
    });

    // A change to its variable link settles the type again, and still finds
    // nothing that turns click on.
    fireEvent.change(screen.getAllByLabelText("variable row")[0], {
      target: { value: "Other Gauge" },
    });

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("none");
    expect(saved).not.toHaveProperty("omittedPopupAttributes");
  });

  test("a hover layer that links variables stays hover after its variable link is edited", async () => {
    // Covers R27, and that the modal hands the pane how the layer opened. The
    // layer hides every field from its tooltip only to drive its variables.
    const addMapLayer = await openDiscovered({
      tablePopupType: "hover",
      omitted: { Gauges: ["id", "flow"] },
      variables: { Gauges: { id: "Gauge" } },
    });

    expect(checkedStates("Show on Hover row")).toEqual([false, false]);
    fireEvent.change(screen.getAllByLabelText("variable row")[0], {
      target: { value: "Other Gauge" },
    });

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("hover");
    expect(saved.hoverPopupAttributes).toEqual({ Gauges: [] });
    expect(saved.attributeVariables).toEqual({
      Gauges: { id: "Other Gauge" },
    });
    expect(saved).not.toHaveProperty("omittedPopupAttributes");
  });

  test.each([
    ["shown fields", "hoverPopupAttributes", { Gauges: ["flow"] }],
    ["hidden fields", "omittedHoverAttributes", { Gauges: ["id"] }],
  ])(
    "a template's list of hover %s is loaded with it",
    async (_, key, list) => {
      const addMapLayer = await loadTemplate({
        tablePopupType: "both",
        [key]: list,
      });

      const saved = await save(addMapLayer);
      expect(saved.tablePopupType).toBe("both");
      expect(saved[key]).toEqual(list);
    },
  );

  test("a template without hover lists saves none", async () => {
    const addMapLayer = await loadTemplate({ tablePopupType: "both" });

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("both");
    expect(saved).not.toHaveProperty("hoverPopupAttributes");
    expect(saved).not.toHaveProperty("omittedHoverAttributes");
  });

  test("a template without hover lists hovers on the fields its click table shows", async () => {
    // As a layer saved before hover had its own list does. An empty hover
    // list loaded in its place would read as one that shows nothing.
    const addMapLayer = await loadTemplate({
      tablePopupType: "hover",
      omittedPopupAttributes: { Gauges: ["id"] },
    });

    fireEvent.click(await screen.findByText("Attributes/Table Popup"));
    await screen.findByLabelText("Move id down");
    expect(checkedStates("Show on Hover row")).toEqual([false, true]);

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("hover");
    expect(saved.hoverPopupAttributes).toEqual({ Gauges: ["flow"] });
  });

  test("a template's None layer that links variables stays None in a new layer", async () => {
    // A new layer answers clicks, but loading a template replaces its popup
    // settings, so the template's type is the one the layer opened with.
    const addMapLayer = await loadTemplate({
      tablePopupType: "none",
      attributeVariables: { Gauges: { id: "Gauge" } },
    });

    fireEvent.click(await screen.findByText("Attributes/Table Popup"));
    await screen.findByLabelText("Move id down");
    fireEvent.change(screen.getAllByLabelText("variable row")[0], {
      target: { value: "Other Gauge" },
    });

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("none");
    expect(saved.attributeVariables).toEqual({
      Gauges: { id: "Other Gauge" },
    });
  });

  test("a hover layer saved before hover had its own list saves it unchanged", async () => {
    const addMapLayer = await openDiscovered({
      tablePopupType: "hover",
      omitted: { Gauges: ["id"] },
    });

    expect(checkedStates("Show on Click row")).toEqual([false, false]);
    expect(checkedStates("Show on Hover row")).toEqual([false, true]);

    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("hover");
    expect(saved.hoverPopupAttributes).toEqual({ Gauges: ["flow"] });
    expect(saved).not.toHaveProperty("omittedPopupAttributes");
  });

  test("a GeoTIFF layer with hover turned on shows every returned value on hover and on click", async () => {
    // Covers AE6.
    mockedGetLayerAttributes.mockRejectedValue(
      new Error("GeoTIFF is not currently configured to be queried"),
    );
    const addMapLayer = mountModal({
      layerProps: { name: "Depth" },
      sourceProps: { type: "GeoTIFF", props: { url: "x.tif" } },
    });
    fireEvent.click(await screen.findByText("Attributes/Table Popup"));
    expect(await screen.findByLabelText("Click Input")).toBeChecked();
    expect(screen.getByLabelText("Hover Input")).not.toBeChecked();

    fireEvent.click(screen.getByLabelText("Hover Input"));
    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("both");
    expect(saved.omittedHoverAttributes).toEqual({ Depth: [] });

    // What a pixel query on the saved layer turns up.
    const feature = {
      __wrapperLayer: saved,
      layerName: "Depth",
      attributes: { band_1: 3.2, band_2: 7 },
    };
    expect(isHoverEnabled(saved)).toBe(true);
    expect(hoverAttributeRows(feature).map(({ key }) => key)).toEqual([
      "band_1",
      "band_2",
    ]);
    const clickOmitted = saved.omittedPopupAttributes?.Depth ?? [];
    expect(isClickEnabled(saved)).toBe(true);
    expect(
      buildAttributeRows(feature.attributes, {
        isVisible: (field) => !clickOmitted.includes(field),
      }).map(({ key }) => key),
    ).toEqual(["band_1", "band_2"]);
  });

  test("a static image saves no hover list", async () => {
    const addMapLayer = mountModal({
      layerProps: { name: "Picture" },
      sourceProps: {
        type: "Static Image",
        props: {
          url: "https://example.com/image.png",
          projection: "EPSG:4326",
          imageExtent: "10, 20, 30, 40",
        },
      },
      attributeProps: {
        tablePopupType: "both",
        hover: { Picture: ["a"] },
        omittedHover: { Picture: [] },
      },
    });

    await screen.findByLabelText("Create Layer Button");
    const saved = await save(addMapLayer);
    expect(saved.tablePopupType).toBe("none");
    expect(saved).not.toHaveProperty("hoverPopupAttributes");
    expect(saved).not.toHaveProperty("omittedHoverAttributes");
  });
});

describe("renameLayerInAttributeProps", () => {
  test("renames the layer key in both hover lists", () => {
    const renamedProps = renameLayerInAttributeProps(
      {
        hover: { "Old Layer Name": ["flow_cfs"], other: [] },
        omittedHover: { "Old Layer Name": ["_internal_id"] },
        tablePopupType: "both",
      },
      "Old Layer Name",
      "New Layer Name",
    );
    expect(renamedProps.hover).toEqual({
      "New Layer Name": ["flow_cfs"],
      other: [],
    });
    expect(renamedProps.omittedHover).toEqual({
      "New Layer Name": ["_internal_id"],
    });
    expect(renamedProps.tablePopupType).toBe("both");
  });

  test("renames layer key in attributeProps", () => {
    const attributeProps = {
      variables: {
        "Old Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Old Layer Name": ["_internal_id"],
      },
      aliases: {
        "Old Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      order: {
        "Old Layer Name": ["flow_cfs", "gauge_id"],
      },
      queryable: true,
    };
    const oldName = "Old Layer Name";
    const newName = "New Layer Name";
    const renamedProps = renameLayerInAttributeProps(
      attributeProps,
      oldName,
      newName,
    );
    expect(renamedProps).toEqual({
      variables: {
        "New Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "New Layer Name": ["_internal_id"],
      },
      aliases: {
        "New Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      order: {
        "New Layer Name": ["flow_cfs", "gauge_id"],
      },
      queryable: true,
    });
  });

  test("returns original props if old layer name is not found", () => {
    const attributeProps = {
      variables: {
        "Old Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Old Layer Name": ["_internal_id"],
      },
      aliases: {
        "Old Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      queryable: true,
    };
    const oldName = "Nonexistent Layer Name";
    const newName = "New Layer Name";
    const renamedProps = renameLayerInAttributeProps(
      attributeProps,
      oldName,
      newName,
    );
    expect(renamedProps).toEqual(attributeProps);
  });

  test("returns original props if oldName or newName is not provided", () => {
    const attributeProps = {
      variables: {
        "Old Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Old Layer Name": ["_internal_id"],
      },
      aliases: {
        "Old Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      queryable: true,
    };
    const renamedProps1 = renameLayerInAttributeProps(
      attributeProps,
      null,
      "New Layer Name",
    );
    const renamedProps2 = renameLayerInAttributeProps(
      attributeProps,
      "Old Layer Name",
      null,
    );
    expect(renamedProps1).toEqual(attributeProps);
    expect(renamedProps2).toEqual(attributeProps);
  });

  test("returns original props if the new name is the same as the old name", () => {
    const attributeProps = {
      variables: {
        "Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Layer Name": ["_internal_id"],
      },
      aliases: {
        "Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      queryable: true,
    };
    const renamedProps = renameLayerInAttributeProps(
      attributeProps,
      "Layer Name",
      "Layer Name",
    );
    expect(renamedProps).toEqual(attributeProps);
  });
});

describe("normalizeAttributePropsForLayer", () => {
  test("re-keys a single-sublayer hover list, and leaves a missing one missing", () => {
    expect(
      normalizeAttributePropsForLayer(
        { hover: { "Layer Name": [] }, tablePopupType: "both" },
        "New Layer Name",
      ),
    ).toEqual({ hover: { "New Layer Name": [] }, tablePopupType: "both" });
    expect(
      normalizeAttributePropsForLayer(
        { omittedHover: { "Layer Name": ["_internal_id"] } },
        "New Layer Name",
      ).omittedHover,
    ).toEqual({ "New Layer Name": ["_internal_id"] });
    // An absent list must stay absent: an empty one would read as present.
    expect(
      normalizeAttributePropsForLayer({}, "New Layer Name").hover,
    ).toBeUndefined();
  });

  test("returns normalized attributeProps for a given layer", () => {
    const attributeProps = {
      variables: {
        "Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Layer Name": ["_internal_id"],
      },
      aliases: {
        "Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      order: {
        "Layer Name": ["flow_cfs", "gauge_id"],
      },
      queryable: true,
    };
    const layerName = "New Layer Name";
    const normalizedProps = normalizeAttributePropsForLayer(
      attributeProps,
      layerName,
    );
    expect(normalizedProps).toEqual({
      variables: {
        "New Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "New Layer Name": ["_internal_id"],
      },
      aliases: {
        "New Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      order: {
        "New Layer Name": ["flow_cfs", "gauge_id"],
      },
      queryable: true,
    });
  });

  test("returns original props if the target layer name is not provided", () => {
    const attributeProps = {
      variables: {
        "Layer Name": {
          gauge_id: "Selected Gauge",
        },
      },
      omitted: {
        "Layer Name": ["_internal_id"],
      },
      aliases: {
        "Layer Name": {
          flow_cfs: "Flow (cfs)",
        },
      },
      queryable: true,
    };
    const normalizedProps = normalizeAttributePropsForLayer(
      attributeProps,
      null,
    );
    expect(normalizedProps).toEqual(attributeProps);
  });
});

describe("getLayerType", () => {
  test("GeoTIFF short-circuits to WebGLTile before substring checks", () => {
    expect(getLayerType("GeoTIFF")).toBe("WebGLTile");
  });

  test("Zarr maps to WebGLTile (renders as a COG)", () => {
    expect(getLayerType("Zarr")).toBe("WebGLTile");
  });

  test("Vector source types map to VectorTileLayer", () => {
    expect(getLayerType("Vector Tile")).toBe("VectorTileLayer");
    expect(getLayerType("Vector")).toBe("VectorTileLayer");
  });

  test("Raster source types map to WebGLTile", () => {
    expect(getLayerType("PMTiles Raster")).toBe("WebGLTile");
    expect(getLayerType("Raster")).toBe("WebGLTile");
  });

  test("Tile source types map to TileLayer", () => {
    expect(getLayerType("Image Tile")).toBe("TileLayer");
  });

  test("Image / WMS source types map to ImageLayer", () => {
    expect(getLayerType("WMS")).toBe("ImageLayer");
    expect(getLayerType("Static Image")).toBe("ImageLayer");
    expect(getLayerType("ESRI Image and Map Service")).toBe("ImageLayer");
  });

  test("decoration source types map to VectorLayer", () => {
    expect(getLayerType("Annotations")).toBe("VectorLayer");
    expect(getLayerType("Linked Extents")).toBe("VectorLayer");
  });

  test("Unknown source types fall back to VectorLayer", () => {
    expect(getLayerType("GeoJSON")).toBe("VectorLayer");
    expect(getLayerType("KML")).toBe("VectorLayer");
  });
});

TestingComponent.propTypes = {
  showModal: PropTypes.bool,
  handleModalClose: PropTypes.func,
  addMapLayer: PropTypes.func,
  layerInfo: PropTypes.object,
  mapLayers: PropTypes.array,
  existingLayerOriginalName: PropTypes.object,
  dynamicMapLayers: PropTypes.array,
  gridItemUUID: PropTypes.string,
};

ExtentTestComponent.propTypes = {
  layerInfo: PropTypes.object,
  visualizationRefOverride: PropTypes.object,
};

describe("getLayerType — Shapefile", () => {
  it("routes Shapefile to a vector layer", () => {
    expect(getLayerType("Shapefile")).toBe("VectorLayer");
  });

  it("pins the exact label", () => {
    // getLayerType routes by substring, so a label variant would silently pick a
    // different layer class with no error. This documents that the exact string
    // is load-bearing -- and it is persisted user data besides, so renaming it
    // would cost a migration over every dashboard.
    expect(getLayerType("Shapefile Tile")).toBe("TileLayer");
    expect(getLayerType("Shapefile Vector")).toBe("VectorTileLayer");
  });
});

test("MapLayerModal keeps a reversed continuous ramp", async () => {
  const addMapLayer = jest.fn();
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={jest.fn()}
      addMapLayer={addMapLayer}
      layerInfo={{
        layerProps: { name: "Depth" },
        sourceProps: { type: "GeoTIFF", props: { url: "d.tif" } },
        style: { rampName: "turbo", rampReverse: true },
      }}
    />,
  );

  fireEvent.click(await screen.findByLabelText("Create Layer Button"));
  await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));

  const style = addMapLayer.mock.calls[0][0].configuration.style;
  expect(style.rampReverse).toBe(true);
});

test("MapLayerModal carries attribute settings across a layer rename", async () => {
  // Attribute variables, aliases and popup rows are keyed by layer name, so a
  // rename that did not carry them would silently orphan every one of them.
  const addMapLayer = jest.fn();
  render(
    <TestingComponent
      showModal={true}
      handleModalClose={jest.fn()}
      addMapLayer={addMapLayer}
      layerInfo={{
        layerProps: { name: "Old Name" },
        sourceProps: { type: "GeoTIFF", props: { url: "d.tif" } },
        attributeProps: {
          variables: { "Old Name": { field1: "Some Variable" } },
          order: { "Old Name": ["field2", "field1"] },
        },
      }}
    />,
  );

  fireEvent.change(await screen.findByLabelText("Name Input"), {
    target: { value: "Renamed Layer" },
  });
  fireEvent.click(screen.getByLabelText("Create Layer Button"));

  await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
  const saved = addMapLayer.mock.calls[0][0];
  expect(saved.attributeVariables).toEqual({
    "Renamed Layer": { field1: "Some Variable" },
  });
  expect(saved.attributeOrder).toEqual({
    "Renamed Layer": ["field2", "field1"],
  });
});

describe("MapLayerModal saves the attribute row order", () => {
  const saveWithAttributeProps = async (attributeProps) => {
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={{
          layerProps: { name: "states" },
          sourceProps: { type: "GeoTIFF", props: { url: "d.tif" } },
          attributeProps,
        }}
      />,
    );
    fireEvent.click(await screen.findByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    return addMapLayer.mock.calls[0][0];
  };

  test("writes the order map beside the aliases", async () => {
    const saved = await saveWithAttributeProps({
      aliases: { states: { a: "Alpha", b: "Beta" } },
      order: { states: ["b", "a"] },
    });
    expect(saved.attributeOrder).toEqual({ states: ["b", "a"] });
  });

  test("writes the order even when every alias is blank", async () => {
    // A blank alias shows the field name as-is, and an all-blank alias map is
    // not saved at all -- the order must not ride on that gate.
    const saved = await saveWithAttributeProps({
      aliases: { states: { a: "", b: "" } },
      order: { states: ["b", "a"] },
    });
    expect(saved.attributeAliases).toBeUndefined();
    expect(saved.attributeOrder).toEqual({ states: ["b", "a"] });
  });

  test("writes no order key when there is no order", async () => {
    const saved = await saveWithAttributeProps({
      aliases: { states: { a: "Alpha" } },
    });
    expect(saved).not.toHaveProperty("attributeOrder");
  });

  test("drops empty order lists", async () => {
    const saved = await saveWithAttributeProps({
      order: { states: [], other: ["x"] },
    });
    expect(saved.attributeOrder).toEqual({ other: ["x"] });

    cleanup();
    const savedEmpty = await saveWithAttributeProps({
      order: { states: [] },
    });
    expect(savedEmpty).not.toHaveProperty("attributeOrder");
  });
});

describe("applyRenderAsImage", () => {
  it("upgrades a vector layer when the author opts in", () => {
    expect(applyRenderAsImage("VectorLayer", { renderAsImage: true })).toBe(
      "VectorImageLayer",
    );
  });

  it("leaves the type alone without the opt-in", () => {
    expect(applyRenderAsImage("VectorLayer", { renderAsImage: false })).toBe(
      "VectorLayer",
    );
    expect(applyRenderAsImage("VectorLayer", {})).toBe("VectorLayer");
    expect(applyRenderAsImage("VectorLayer", undefined)).toBe("VectorLayer");
  });

  it("leaves types that have no image-rendered equivalent alone", () => {
    // Opting in on a raster or tile layer must not produce a class that
    // cannot draw its source.
    expect(applyRenderAsImage("WebGLTile", { renderAsImage: true })).toBe(
      "WebGLTile",
    );
    expect(applyRenderAsImage("VectorTileLayer", { renderAsImage: true })).toBe(
      "VectorTileLayer",
    );
    expect(applyRenderAsImage("ImageLayer", { renderAsImage: true })).toBe(
      "ImageLayer",
    );
  });
});

describe("MapLayerModal dynamic GeoTIFF plugin layer", () => {
  // The raster echo fixture (tests/fixtures/echo_runtime_raster_plugin.py) as
  // the plugin list reports it, and the scaffold its run() builds.
  const rasterPlugin = {
    source: "echo_runtime_raster",
    value: "Echo Runtime Raster",
    label: "Echo Runtime Raster",
    // The fixture declares {mode: "text"}; left out so the Source tab renders
    // no argument inputs, which need a data viewer context this file lacks.
    args: {},
    type: "map_layer",
    tags: [],
    description: "",
    dynamic_map_layer: true,
    dynamic_map_layer_source: "GeoTIFF",
  };
  const otherRasterPlugin = {
    ...rasterPlugin,
    source: "other_runtime_raster",
    value: "Other Runtime Raster",
    label: "Other Runtime Raster",
  };
  const geojsonPlugin = {
    source: "custom_layer_test",
    value: "Stream Gauges (Dynamic)",
    label: "Stream Gauges (Dynamic)",
    args: {},
    type: "map_layer",
    tags: [],
    description: "",
    dynamic_map_layer: true,
    dynamic_map_layer_source: "GeoJSON",
  };
  const dynamicMapLayers = [
    {
      label: "Dynamic Map Layers",
      options: [rasterPlugin, otherRasterPlugin, geojsonPlugin],
    },
  ];
  const echoScaffold = {
    configuration: {
      type: "WebGLTile",
      props: {
        name: "Echo Raster",
        source: { type: "GeoTIFF", props: {} },
        pluginSource: { source: "echo_runtime_raster", args: { mode: "" } },
      },
      style: { rampName: "viridis" },
    },
  };
  const otherScaffold = {
    configuration: {
      type: "WebGLTile",
      props: {
        name: "Rain",
        // The mask stays a source property: it says which values the file
        // publishes as data, not how they are coloured.
        source: { type: "GeoTIFF", props: { mask_below: "-9999" } },
        pluginSource: { source: "other_runtime_raster", args: {} },
      },
      style: {
        rampName: "magma",
        rampMin: "1.5",
        rampMax: "9",
        rampReverse: true,
      },
    },
  };

  const serveScaffolds = (scaffolds) =>
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        async (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({
              success: true,
              data: scaffolds[(await req.json()).source],
            }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );

  const openModal = (layerInfo, plugins = dynamicMapLayers) => {
    const addMapLayer = jest.fn();
    render(
      <TestingComponent
        showModal={true}
        handleModalClose={jest.fn()}
        addMapLayer={addMapLayer}
        layerInfo={layerInfo}
        dynamicMapLayers={plugins}
      />,
    );
    return addMapLayer;
  };

  const pickSource = async (label) => {
    fireEvent.click(screen.getByText("Source"));
    selectEvent.openMenu(screen.getByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText(label));
  };

  const save = async (addMapLayer) => {
    fireEvent.click(screen.getByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    return addMapLayer.mock.calls[0][0];
  };

  const styleTab = () => screen.getByLabelText("layer-style-tab");
  const sourceTab = () => screen.getByLabelText("layer-source-tab");
  // A saved layer reopened the way AddMapLayer reopens one. Takes the layer
  // flat -- a source with its styling -- and splits it into the source props
  // and the saved style the modal opens with.
  const savedLayerInfo = (flat, pluginSource) => {
    const { sourceProps, style } = splitLayerInfo({ type: "GeoTIFF", ...flat });
    return {
      layerProps: {
        name: "Echo Raster",
        layerId: "saved-layer-id",
        pluginSource,
      },
      sourceProps: rehydratePluginSourceProps(
        rasterPlugin,
        pluginSource,
        sourceProps,
      ),
      style,
    };
  };

  test("selecting the raster echo plugin shows its scaffold ramp and saves a URL-less WebGLTile that follows the plugin", async () => {
    serveScaffolds({ echo_runtime_raster: echoScaffold });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Echo Runtime Raster");

    await waitFor(() => {
      expect(
        within(styleTab()).getByRole("radio", { name: "Select viridis ramp" }),
      ).toHaveAttribute("aria-checked", "true");
    });
    // A dynamic raster styles like any other layer: no follow toggle.
    expect(
      within(styleTab()).queryByRole("switch", {
        name: /follow plugin styling/i,
      }),
    ).not.toBeInTheDocument();

    const saved = await save(addMapLayer);
    expect(saved).toEqual({
      configuration: {
        type: "WebGLTile",
        props: {
          name: "Echo Raster",
          layerId: 12345678,
          // No URL: each fetch names the file.
          source: { type: "GeoTIFF", props: {} },
          pluginSource: { source: "echo_runtime_raster", args: {} },
        },
        // The plugin's ramp, saved as the layer's fallback style. What it
        // compiles to depends on the file, so that is left to each fetch.
        style: { rampName: "viridis" },
      },
    });
  });

  test("a scaffold's full ramp, range, reverse and mask carry into the save", async () => {
    serveScaffolds({ other_runtime_raster: otherScaffold });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Other Runtime Raster");
    await waitFor(() => {
      // A source property, so the Source tab is where it surfaces.
      expect(
        within(sourceTab()).getByDisplayValue("-9999"),
      ).toBeInTheDocument();
    });
    expect(within(styleTab()).getByLabelText("Ramp Min")).toHaveValue("1.5");
    expect(
      within(styleTab()).getByLabelText("Reverse Color Ramp"),
    ).toBeChecked();

    const saved = await save(addMapLayer);
    expect(saved.configuration).toEqual({
      type: "WebGLTile",
      props: {
        name: "Rain",
        layerId: 12345678,
        source: { type: "GeoTIFF", props: { mask_below: "-9999" } },
        pluginSource: { source: "other_runtime_raster", args: {} },
      },
      style: {
        rampName: "magma",
        rampMin: "1.5",
        rampMax: "9",
        rampReverse: true,
      },
    });
  });

  test("Covers AE2. Changing the ramp saves the author's ramp", async () => {
    serveScaffolds({ echo_runtime_raster: echoScaffold });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Echo Runtime Raster");
    await waitFor(() => {
      expect(
        within(styleTab()).getByRole("radio", { name: "Select viridis ramp" }),
      ).toHaveAttribute("aria-checked", "true");
    });
    fireEvent.click(
      within(styleTab()).getByRole("radio", { name: "Select Blues ramp" }),
    );

    const saved = await save(addMapLayer);
    expect(saved.configuration.props.source).toEqual({
      type: "GeoTIFF",
      props: {},
    });
    expect(saved.configuration.style).toEqual({ rampName: "Blues" });
    // Nothing is recorded about whose style it is: it is the layer's.
    expect(saved.configuration.props.pluginSource).toEqual({
      source: "echo_runtime_raster",
      args: {},
    });
  });

  test("reopening a ranges layer restores its class table and saves it back", async () => {
    const classes = [
      { value: "1", color: "#aaa", label: "0.1 to 1" },
      { value: "2", color: "#bbb", label: "1 to 2" },
    ];
    const addMapLayer = openModal(
      savedLayerInfo(
        { props: {}, rampName: "Blues", styleMode: "ranges", classes },
        { source: "echo_runtime_raster", args: { mode: "happy" } },
      ),
    );

    fireEvent.click(styleTab());
    expect(
      await screen.findByRole("columnheader", { name: "Up to" }),
    ).toBeInTheDocument();
    const saved = await save(addMapLayer);
    expect(saved.configuration.style.styleMode).toBe("ranges");
    expect(saved.configuration.style.classes).toEqual(classes);
    expect(saved.configuration.props.source.props).not.toHaveProperty("url");
  });

  test("switching to another plugin reloads the ramp from its scaffold", async () => {
    serveScaffolds({ other_runtime_raster: otherScaffold });
    const addMapLayer = openModal(
      savedLayerInfo(
        { props: {}, rampName: "Blues", rampMin: "0" },
        { source: "echo_runtime_raster", args: { mode: "happy" } },
      ),
    );

    await pickSource("Other Runtime Raster");
    await waitFor(() => {
      expect(
        within(styleTab()).getByRole("radio", { name: "Select magma ramp" }),
      ).toHaveAttribute("aria-checked", "true");
    });

    const saved = await save(addMapLayer);
    expect(saved.configuration.props.pluginSource).toEqual({
      source: "other_runtime_raster",
      args: {},
    });
    expect(saved.configuration.props.source).toEqual(
      otherScaffold.configuration.props.source,
    );
    expect(saved.configuration.style).toEqual(
      otherScaffold.configuration.style,
    );
  });

  test("Fetch defaults reloads the plugin's styling into the Style tab", async () => {
    serveScaffolds({ echo_runtime_raster: echoScaffold });
    const addMapLayer = openModal(
      savedLayerInfo(
        { props: { mask_below: "0" }, rampName: "Blues", rampMax: "3" },
        { source: "echo_runtime_raster", args: { mode: "happy" } },
      ),
    );
    await waitFor(() =>
      expect(
        within(styleTab()).getByRole("radio", { name: "Select Blues ramp" }),
      ).toHaveAttribute("aria-checked", "true"),
    );

    fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));
    await waitFor(() =>
      expect(
        within(styleTab()).getByRole("radio", { name: "Select viridis ramp" }),
      ).toHaveAttribute("aria-checked", "true"),
    );

    const saved = await save(addMapLayer);
    expect(saved.configuration.props.source).toEqual({
      type: "GeoTIFF",
      props: {},
    });
    expect(saved.configuration.style).toEqual({ rampName: "viridis" });
    expect(saved.configuration.props.pluginSource).toEqual({
      source: "echo_runtime_raster",
      args: { mode: "happy" },
    });
  });

  test("takes a scaffold that describes no source at all", async () => {
    // A plugin that styles but leaves the source entirely to its fetches. The
    // editor still has to open it: the ramp loads and the source props come
    // out empty rather than the pane failing on a missing key.
    serveScaffolds({
      echo_runtime_raster: {
        configuration: {
          type: "WebGLTile",
          props: { name: "Echo Raster" },
          style: { rampName: "magma" },
        },
      },
    });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Echo Runtime Raster");
    await waitFor(() => {
      expect(
        within(styleTab()).getByRole("radio", { name: "Select magma ramp" }),
      ).toHaveAttribute("aria-checked", "true");
    });

    const saved = await save(addMapLayer);
    expect(saved.configuration.props.source).toEqual({
      type: "GeoTIFF",
      props: {},
    });
    expect(saved.configuration.style).toEqual({ rampName: "magma" });
  });

  test("a scaffold that lands after the author moved on is ignored", async () => {
    // Two plugins answering out of order. The author picks the echo plugin,
    // then picks another before the first has answered; the first scaffold
    // must not then overwrite the style the second one loaded, which would
    // leave the Style tab describing a plugin the layer is no longer bound to.
    let releaseEcho;
    const echoHeld = new Promise((resolve) => {
      releaseEcho = resolve;
    });
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        async (req, res, ctx) => {
          const { source } = await req.json();
          if (source === "echo_runtime_raster") await echoHeld;
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
              data:
                source === "echo_runtime_raster" ? echoScaffold : otherScaffold,
            }),
            ctx.set("Content-Type", "application/json"),
          );
        },
      ),
    );
    openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Echo Runtime Raster");
    await pickSource("Other Runtime Raster");
    await waitFor(() => {
      expect(
        within(styleTab()).getByRole("radio", { name: "Select magma ramp" }),
      ).toHaveAttribute("aria-checked", "true");
    });

    await act(async () => {
      releaseEcho();
      await echoHeld;
      // Let the held response work through msw and the component's await.
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    });

    // Still the plugin the author actually selected.
    expect(
      within(styleTab()).getByRole("radio", { name: "Select magma ramp" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      within(styleTab()).getByRole("radio", { name: "Select viridis ramp" }),
    ).toHaveAttribute("aria-checked", "false");
  });

  test("a dynamic plugin with no declared source type saves as GeoJSON (older backend)", async () => {
    const { dynamic_map_layer_source: _omit, ...undeclared } = rasterPlugin;
    // A backend old enough not to declare the layer type is old enough not to
    // send raster style settings either, so the scaffold carries none -- they
    // would otherwise reach the GeoJSON path, where `style` is a JSON string.
    const { style: _noStyle, ...undeclaredConfiguration } =
      echoScaffold.configuration;
    serveScaffolds({
      echo_runtime_raster: { configuration: undeclaredConfiguration },
    });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} }, [
      { label: "Dynamic Map Layers", options: [undeclared] },
    ]);

    await pickSource("Echo Runtime Raster");
    await waitFor(() =>
      expect(screen.getByLabelText("Name Input")).toHaveValue("Echo Raster"),
    );
    expect(
      within(styleTab()).queryByRole("switch", {
        name: /follow plugin styling/i,
      }),
    ).not.toBeInTheDocument();

    const saved = await save(addMapLayer);
    expect(saved.configuration.type).toBe("VectorLayer");
    expect(saved.configuration.props.source).toEqual({
      type: "GeoJSON",
      props: {},
      geojson: {
        type: "FeatureCollection",
        features: [],
        crs: { type: "name", properties: { name: "EPSG:4326" } },
      },
    });
  });

  test("regression: a declared GeoJSON plugin saves exactly the shape it did before", async () => {
    serveScaffolds({
      custom_layer_test: {
        configuration: {
          props: {
            name: "Gauges",
            opacity: 0.5,
            source: { type: "GeoJSON", props: {} },
            pluginSource: { source: "custom_layer_test", args: {} },
          },
        },
        legend: "default",
      },
    });
    const addMapLayer = openModal({ layerProps: {}, sourceProps: {} });

    await pickSource("Stream Gauges (Dynamic)");
    await waitFor(() =>
      expect(screen.getByLabelText("Name Input")).toHaveValue("Gauges"),
    );
    expect(
      within(styleTab()).queryByRole("switch", {
        name: /follow plugin styling/i,
      }),
    ).not.toBeInTheDocument();

    const saved = await save(addMapLayer);
    expect(JSON.stringify(saved)).toBe(
      JSON.stringify({
        configuration: {
          type: "VectorLayer",
          props: {
            name: "Gauges",
            opacity: 0.5,
            layerId: 12345678,
            source: {
              type: "GeoJSON",
              props: {},
              geojson: {
                type: "FeatureCollection",
                features: [],
                crs: { type: "name", properties: { name: "EPSG:4326" } },
              },
            },
            pluginSource: { source: "custom_layer_test", args: {} },
          },
        },
        legend: "default",
      }),
    );
  });
});

describe("buildRasterStyleSettings", () => {
  test("saves a ramp with only the bounds that are set", () => {
    expect(
      buildRasterStyleSettings({
        rampName: "viridis",
        rampMin: "0",
        rampMax: "",
      }),
    ).toEqual({ rampName: "viridis", rampMin: "0" });
  });

  test("saves a class table in place of the range, keeping the palette", () => {
    // The ramp name rides along so switching back to Continuous does not lose
    // the chosen palette, and it is what seeds new class colors.
    expect(
      buildRasterStyleSettings({
        styleMode: "ranges",
        classes: [
          { value: "1", color: "#aaa" },
          { value: "", color: "#bbb" },
        ],
        fallbackColor: "#999",
        rampName: "turbo",
        rampReverse: true,
        rampMin: "0",
        rampMax: "5",
      }),
    ).toEqual({
      styleMode: "ranges",
      // Half-filled rows are dropped rather than saved as class 0.
      classes: [{ value: "1", color: "#aaa" }],
      fallbackColor: "#999",
      rampName: "turbo",
      rampReverse: true,
    });
  });

  test("saves a class table that has neither a palette nor a fallback", () => {
    expect(
      buildRasterStyleSettings({
        styleMode: "categorical",
        classes: [{ value: "1", color: "#aaa" }],
      }),
    ).toEqual({
      styleMode: "categorical",
      classes: [{ value: "1", color: "#aaa" }],
    });
  });

  test.each([
    ["nothing at all", undefined],
    ["an empty style", {}],
    ["a blank ramp name", { rampName: "   " }],
    [
      "a class mode with no drawable class and no ramp to fall back on",
      { styleMode: "ranges", classes: [{ value: "", color: "#aaa" }] },
    ],
  ])("saves no settings for %s", (_label, rasterStyle) => {
    expect(buildRasterStyleSettings(rasterStyle)).toEqual({});
  });
});

describe("a dynamic layer's secret arg", () => {
  const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";
  const SECRET = "typed-layer-s3cret";
  const dynamicMapLayers = [
    {
      label: "Dynamic Map Layers",
      options: [
        {
          source: "secret_layer",
          value: "Secret Layer",
          label: "Secret Layer",
          args: { station: "text", token: "secret" },
          type: "map_layer",
          dynamic_map_layer: true,
        },
        {
          source: "plain_layer",
          value: "Plain Layer",
          label: "Plain Layer",
          args: {},
          type: "map_layer",
          dynamic_map_layer: true,
        },
      ],
    },
  ];
  const savedLayerPath = {
    tile: "map-tile-uuid",
    layer: "layer-9",
    arg: "token",
  };
  const dashboardWith = (storedSecrets) => ({
    ...userDashboard,
    tabs: [
      {
        id: 1,
        name: "Tab 1",
        gridItems: [
          {
            id: 1,
            uuid: "map-tile-uuid",
            i: "1",
            x: 0,
            y: 0,
            w: 20,
            h: 20,
            source: "Map",
            args_string: JSON.stringify({
              layers: [
                {
                  configuration: {
                    type: "VectorLayer",
                    props: {
                      name: "Live",
                      layerId: "layer-9",
                      pluginSource: {
                        source: "secret_layer",
                        args: { station: "A", token: "" },
                      },
                    },
                  },
                },
              ],
            }),
            metadata_string: "{}",
          },
        ],
      },
    ],
    storedSecrets,
  });
  const secretLayerSource = {
    type: "Secret Layer",
    source: "secret_layer",
    args: { station: "A" },
    props: {},
  };

  // What is pending, as [tile, layer, arg, set or clear]; never the value.
  const Pending = () => {
    const { pendingSecrets } = useContext(LayoutContext);
    return (
      <p data-testid="pending">
        {JSON.stringify(
          Object.values(pendingSecrets).map((entry) => [
            entry.tile,
            entry.layer,
            entry.arg,
            entry.value === null ? "clear" : "set",
          ]),
        )}
      </p>
    );
  };
  const pending = () => JSON.parse(screen.getByTestId("pending").textContent);

  // Opens the editor once the entries in `pendingAtOpen` are pending, as a
  // secret entered and kept in an earlier session of the editor is.
  const OpenWithPending = ({ pendingAtOpen, children }) => {
    const { setPendingSecret } = useContext(LayoutContext);
    const [open, setOpen] = useState(false);
    useEffect(() => {
      pendingAtOpen.forEach(setPendingSecret);
      setOpen(true);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return open ? children : null;
  };
  OpenWithPending.propTypes = {
    pendingAtOpen: PropTypes.array,
    children: PropTypes.node,
  };

  const renderEditor = async ({
    layerInfo,
    storedSecrets = [],
    pendingAtOpen = [],
  }) => {
    const dashboard = dashboardWith(storedSecrets);
    const bodies = [];
    server.use(
      rest.get(
        "http://api.test/apps/tethysdash/dashboards/get/",
        (req, res, ctx) =>
          res(ctx.status(200), ctx.json({ success: true, dashboard })),
      ),
      rest.post(DATA_URL, async (req, res, ctx) => {
        bodies.push(await req.json());
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: { configuration: { props: { name: "Live" } } },
          }),
        );
      }),
    );
    mockedGetLayerAttributes.mockResolvedValue({});
    const addMapLayer = jest.fn();
    const handleModalClose = jest.fn();
    render(
      <AppContext.Provider value={{ mapLayerTemplates: [], dynamicMapLayers }}>
        <AvailableDashboardsContext.Provider
          value={{ updateDashboard: jest.fn() }}
        >
          <DashboardLoader {...dashboard}>
            <GridItemContext.Provider value={{ gridItemUUID: "map-tile-uuid" }}>
              <OpenWithPending pendingAtOpen={pendingAtOpen}>
                <MapLayerModal
                  showModal={true}
                  handleModalClose={handleModalClose}
                  addMapLayer={addMapLayer}
                  layerInfo={layerInfo}
                />
              </OpenWithPending>
            </GridItemContext.Provider>
            <Pending />
          </DashboardLoader>
        </AvailableDashboardsContext.Provider>
      </AppContext.Provider>,
    );
    await screen.findByTestId("pending");
    return { bodies, addMapLayer, handleModalClose };
  };

  const enterSecret = async () => {
    const field = await screen.findByLabelText("Token Input");
    fireEvent.change(field, { target: { value: SECRET } });
    fireEvent.blur(field);
  };

  test("a new layer's secret is previewed, kept out of its args, and pending under the layerId it is saved with", async () => {
    const { bodies, addMapLayer } = await renderEditor({
      layerInfo: {
        layerProps: { name: "Live" },
        sourceProps: secretLayerSource,
      },
    });
    expect(
      await screen.findByPlaceholderText("Enter the secret"),
    ).toBeInTheDocument();

    await enterSecret();
    expect(pending()).toEqual([
      ["map-tile-uuid", expect.anything(), "token", "set"],
    ]);
    const [[, pendingLayerId]] = pending();

    fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));
    await waitFor(() =>
      expect(bodies.at(-1)).toEqual({
        dashboard: "user-uuid",
        tile: "map-tile-uuid",
        source: "secret_layer",
        args: { station: "A", token: SECRET },
        allArgs: true,
      }),
    );

    // Field discovery runs with it too.
    fireEvent.click(screen.getByText("Attributes/Table Popup"));
    await waitFor(() =>
      expect(mockedGetLayerAttributes).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sourceProps: expect.objectContaining({
            args: { station: "A", token: SECRET },
          }),
        }),
      ),
    );

    fireEvent.click(screen.getByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    const saved = addMapLayer.mock.calls[0][0];
    expect(saved.configuration.props.layerId).toBe(pendingLayerId);
    expect(saved.configuration.props.pluginSource).toEqual({
      source: "secret_layer",
      args: { station: "A", token: "" },
    });
    expect(JSON.stringify(saved)).not.toContain(SECRET);
    // Saving the layer keeps it pending until the dashboard is saved.
    expect(pending()).toEqual([
      ["map-tile-uuid", pendingLayerId, "token", "set"],
    ]);
  });

  test("a saved layer's stored secret shows as set, and Clear makes it a pending clear", async () => {
    await renderEditor({
      layerInfo: {
        layerProps: { name: "Live", layerId: "layer-9" },
        sourceProps: {
          ...secretLayerSource,
          args: { station: "A", token: "" },
        },
      },
      storedSecrets: [savedLayerPath],
    });

    expect(await screen.findByText("Secret set")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Clear Token"));

    expect(
      screen.getByText("The secret is cleared when you save the dashboard."),
    ).toBeInTheDocument();
    expect(pending()).toEqual([["map-tile-uuid", "layer-9", "token", "clear"]]);
  });

  const savedLayer = {
    layerProps: { name: "Live", layerId: "layer-9" },
    sourceProps: secretLayerSource,
  };
  const keptSecret = {
    ...savedLayerPath,
    source: "secret_layer",
    value: SECRET,
  };

  const switchToPlainLayer = async () => {
    // Waits: renderEditor returns once the dashboard has loaded, a render
    // before OpenWithPending mounts the editor, so a test that starts here
    // found no editor at all on a slow runner.
    selectEvent.openMenu(await screen.findByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText("Plain Layer"));
    await waitFor(() =>
      expect(screen.queryByLabelText("Token Input")).not.toBeInTheDocument(),
    );
  };

  test("closing the editor without saving discards the secret entered in it", async () => {
    const { handleModalClose } = await renderEditor({ layerInfo: savedLayer });
    await enterSecret();
    expect(pending()).toEqual([["map-tile-uuid", "layer-9", "token", "set"]]);

    fireEvent.click(screen.getByLabelText("Close Layer Modal Button"));

    expect(handleModalClose).toHaveBeenCalledTimes(1);
    expect(pending()).toEqual([]);
  });

  test("closing the editor without saving brings back a secret its Undo discarded", async () => {
    await renderEditor({ layerInfo: savedLayer, pendingAtOpen: [keptSecret] });
    expect(
      await screen.findByText(
        "New secret entered. It is saved when you save the dashboard.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Undo Token"));
    expect(pending()).toEqual([]);

    fireEvent.click(screen.getByLabelText("Close Layer Modal Button"));

    expect(pending()).toEqual([["map-tile-uuid", "layer-9", "token", "set"]]);
  });

  test("switching the layer's plugin and closing the editor keeps the secret entered before", async () => {
    await renderEditor({ layerInfo: savedLayer, pendingAtOpen: [keptSecret] });

    await switchToPlainLayer();
    expect(pending()).toEqual([["map-tile-uuid", "layer-9", "token", "set"]]);
    fireEvent.click(screen.getByLabelText("Close Layer Modal Button"));

    expect(pending()).toEqual([["map-tile-uuid", "layer-9", "token", "set"]]);
  });

  test("a secret entered for the layer's plugin is discarded when the layer is saved with another", async () => {
    const { addMapLayer } = await renderEditor({
      layerInfo: savedLayer,
      pendingAtOpen: [keptSecret],
    });

    await switchToPlainLayer();
    fireEvent.click(screen.getByLabelText("Create Layer Button"));

    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    expect(pending()).toEqual([]);
  });

  const pickSecretLayer = async () => {
    selectEvent.openMenu(screen.getByLabelText("Source Type Input"));
    fireEvent.click(await screen.findByText("Secret Layer"));
    return screen.findByLabelText("Station Input");
  };
  const NEEDS_SECRET =
    "This tile needs a secret. Enter it in the tile's settings.";
  // Moves the fake clock on, as spyOnFetchDefaults sets one up.
  const advance = (ms) =>
    act(async () => {
      jest.advanceTimersByTime(ms);
    });
  // Past the pause a picked plugin's defaults wait for its args to hold
  // still, so a fetch that was going to run has run.
  const settle = () => advance(ARGS_SETTLE_MS + 100);
  const fetched = (count) =>
    waitFor(() => expect(fetchDefaults).toHaveBeenCalledTimes(count));
  // Every data request, on a fake clock. On the Source tab those are Fetch
  // defaults' alone: the Style tab reads a dynamic layer's fields through the
  // same endpoint, but only while it is showing.
  let fetchDefaults;
  let restoreFetchDefaults = () => {};
  const spyOnFetchDefaults = () => {
    jest.useFakeTimers();
    fetchDefaults = jest.spyOn(appAPI, "getVisualizationData");
    restoreFetchDefaults = () => {
      fetchDefaults.mockRestore();
      jest.useRealTimers();
      restoreFetchDefaults = () => {};
    };
  };
  afterEach(() => restoreFetchDefaults());

  test("a picked plugin's defaults are fetched once every arg has a value, its secret included", async () => {
    spyOnFetchDefaults();
    await renderEditor({ layerInfo: {} });

    // Picked with its args blank, the plugin is not run: it would answer for
    // args not filled in yet.
    const station = await pickSecretLayer();
    fireEvent.change(station, { target: { value: "B" } });
    await settle();
    expect(fetchDefaults).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await enterSecret();
    await fetched(1);
    expect(fetchDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: "secret_layer",
        args: { station: "B", token: SECRET },
      }),
    );

    // Once loaded, never again by itself: Fetch defaults overwrites the
    // Style, Legend and Attributes tabs, so a later change is the author's to
    // fetch for.
    await waitFor(() =>
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument(),
    );
    fireEvent.change(station, { target: { value: "C" } });
    await settle();
    expect(fetchDefaults).toHaveBeenCalledTimes(1);
  });

  test("a value being typed is fetched for once it holds still, not at its first letter", async () => {
    spyOnFetchDefaults();
    await renderEditor({ layerInfo: {} });
    const station = await pickSecretLayer();
    await enterSecret();

    // Keystrokes half the pause apart: none of the gaps is a pause.
    for (const value of ["U", "US", "USGS", "USGS01"]) {
      fireEvent.change(station, { target: { value } });
      await advance(ARGS_SETTLE_MS / 2);
      expect(fetchDefaults).not.toHaveBeenCalled();
    }
    await settle();

    expect(fetchDefaults).toHaveBeenCalledTimes(1);
    expect(fetchDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({ args: { station: "USGS01", token: SECRET } }),
    );
  });

  test("the Style tab reads a plugin layer's fields only while it shows, and only after a change", async () => {
    spyOnFetchDefaults();
    // Fetch defaults' requests and the Style tab's field reads alike.
    const requests = fetchDefaults;
    await renderEditor({ layerInfo: {} });
    const station = await pickSecretLayer();
    await enterSecret();

    // Typing on the Source tab reads no fields: each keystroke used to run
    // the plugin for the Style tab, hidden behind it.
    for (const value of ["U", "US", "USGS"]) {
      fireEvent.change(station, { target: { value } });
      await advance(ARGS_SETTLE_MS / 2);
    }
    expect(requests).not.toHaveBeenCalled();
    await settle();
    await waitFor(() => expect(requests).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByText("Style"));
    await waitFor(() => expect(requests).toHaveBeenCalledTimes(2));
    expect(requests).toHaveBeenLastCalledWith(
      expect.objectContaining({
        source: "secret_layer",
        args: { station: "USGS", token: SECRET },
      }),
    );

    // Back and forth with nothing changed reads nothing more.
    fireEvent.click(screen.getByText("Source"));
    fireEvent.click(screen.getByText("Style"));
    await settle();
    expect(requests).toHaveBeenCalledTimes(2);

    // A change is read the next time the tab shows, and not before.
    fireEvent.click(screen.getByText("Source"));
    fireEvent.change(await screen.findByLabelText("Station Input"), {
      target: { value: "USGS01" },
    });
    await settle();
    expect(requests).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText("Style"));
    await waitFor(() => expect(requests).toHaveBeenCalledTimes(3));
    expect(requests).toHaveBeenLastCalledWith(
      expect.objectContaining({
        args: { station: "USGS01", token: SECRET },
      }),
    );
  });

  test("defaults that land after newer ones apply nothing", async () => {
    spyOnFetchDefaults();
    // The defaults for station B are held until those for C have landed.
    let replyForB;
    const heldForB = new Promise((resolve) => {
      replyForB = resolve;
    });
    fetchDefaults.mockImplementation(async ({ args }) => {
      if (args.station === "B") await heldForB;
      return {
        success: true,
        data: {
          configuration: { props: { name: "Live" } },
          legend: {
            title: `Station ${args.station}`,
            items: [{ label: "Gauge", color: "#000000", symbol: "circle" }],
          },
        },
      };
    });
    const { addMapLayer } = await renderEditor({
      layerInfo: { layerProps: { name: "Live" } },
    });
    const station = await pickSecretLayer();
    await enterSecret();

    fireEvent.change(station, { target: { value: "B" } });
    await settle();
    await fetched(1);
    fireEvent.change(station, { target: { value: "C" } });
    await settle();
    await fetched(2);
    await waitFor(() =>
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument(),
    );
    await act(async () => replyForB());

    fireEvent.click(screen.getByLabelText("Create Layer Button"));
    await waitFor(() => expect(addMapLayer).toHaveBeenCalledTimes(1));
    expect(addMapLayer.mock.calls[0][0].legend.title).toBe("Station C");
  });

  test("defaults that fail to load are tried again once the values change, and not before", async () => {
    spyOnFetchDefaults();
    await renderEditor({ layerInfo: {} });
    server.use(
      rest.post(DATA_URL, (req, res, ctx) =>
        res.once(
          ctx.status(200),
          ctx.json({
            success: false,
            data: { error: "Station B was not found." },
          }),
        ),
      ),
    );
    const station = await pickSecretLayer();
    await enterSecret();
    fireEvent.change(station, { target: { value: "B" } });

    expect(
      await screen.findByText(
        "Station B was not found.",
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    await settle();
    expect(fetchDefaults).toHaveBeenCalledTimes(1);

    fireEvent.change(station, { target: { value: "C" } });
    expect(
      screen.queryByText("Station B was not found."),
    ).not.toBeInTheDocument();
    await fetched(2);
    expect(fetchDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({ args: { station: "C", token: SECRET } }),
    );
  });

  test("switching plugins while defaults are owed fetches the new plugin's", async () => {
    spyOnFetchDefaults();
    await renderEditor({ layerInfo: {} });
    await pickSecretLayer();

    await switchToPlainLayer();
    await fetched(1);
    expect(fetchDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({ source: "plain_layer" }),
    );
    await settle();
    expect(fetchDefaults).toHaveBeenCalledTimes(1);
  });

  test("opening a saved layer fetches no defaults, though its args and secret are all set", async () => {
    spyOnFetchDefaults();
    await renderEditor({
      layerInfo: savedLayer,
      storedSecrets: [savedLayerPath],
    });
    expect(await screen.findByText("Secret set")).toBeInTheDocument();

    await settle();
    expect(fetchDefaults).not.toHaveBeenCalled();
  });

  test("pressing Fetch defaults settles the defaults a pick still owed", async () => {
    spyOnFetchDefaults();
    await renderEditor({ layerInfo: {} });
    const station = await pickSecretLayer();

    fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));
    await fetched(1);
    // Every arg goes from the layer editor but a blank secret.
    expect(fetchDefaults).toHaveBeenLastCalledWith(
      expect.objectContaining({ args: { station: "" } }),
    );
    fireEvent.change(station, { target: { value: "B" } });
    await enterSecret();
    await settle();

    expect(fetchDefaults).toHaveBeenCalledTimes(1);
  });

  test("a Fetch defaults alert goes once the secret or an arg it ran with changes", async () => {
    await renderEditor({ layerInfo: savedLayer });
    server.use(
      rest.post(DATA_URL, (req, res, ctx) =>
        res(
          ctx.status(200),
          ctx.json({ success: false, data: { error: NEEDS_SECRET } }),
        ),
      ),
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));
    expect(await screen.findByText(NEEDS_SECRET)).toBeInTheDocument();
    await enterSecret();
    expect(screen.queryByText(NEEDS_SECRET)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));
    expect(await screen.findByText(NEEDS_SECRET)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Station Input"), {
      target: { value: "B" },
    });
    expect(screen.queryByText(NEEDS_SECRET)).not.toBeInTheDocument();
  });

  test("a Fetch defaults reply for values changed since it was sent shows no alert", async () => {
    let reply;
    const replied = new Promise((resolve) => {
      reply = resolve;
    });
    await renderEditor({ layerInfo: savedLayer });
    server.use(
      rest.post(DATA_URL, async (req, res, ctx) => {
        await replied;
        return res(
          ctx.status(200),
          ctx.json({ success: false, data: { error: NEEDS_SECRET } }),
        );
      }),
    );

    fireEvent.click(await screen.findByLabelText("Fetch plugin defaults"));
    expect(await screen.findByText(/Fetching/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Station Input"), {
      target: { value: "B" },
    });
    reply();

    await waitFor(() =>
      expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(NEEDS_SECRET)).not.toBeInTheDocument();
  });
});
