import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import SourcePane, {
  formatPropertyLabel,
  generatePropertiesArrayWithValues,
} from "components/modals/MapLayer/SourcePane";
import selectEvent from "react-select-event";
import appAPI from "services/api/app";
import PropTypes from "prop-types";
import userEvent from "@testing-library/user-event";
import {
  AppContext,
  LayoutContext,
  VariableInputsContext,
  DataViewerModeContext,
} from "components/contexts/Contexts";
import MapContextProvider, {
  useMapContext,
} from "components/contexts/MapContext";
import { sourcePropertiesOptions } from "components/map/utilities";

// The real popover needs a positioned overlay; a stand-in exposes what the
// pane hands it and lets a test pick a color directly.
jest.mock("components/inputs/ColorPickerPopOver", () => {
  const PropTypes = jest.requireActual("prop-types");
  const MockColorPickerPopOver = ({ label, color, pickerColor, onChange }) => (
    <div>
      <span data-testid={`${label}-swatch`}>{color}</span>
      <span data-testid={`${label}-picker`}>{pickerColor}</span>
      <input
        aria-label={`${label} color input`}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
  MockColorPickerPopOver.propTypes = {
    label: PropTypes.string,
    color: PropTypes.string,
    pickerColor: PropTypes.string,
    onChange: PropTypes.func,
  };
  return MockColorPickerPopOver;
});

const ExtentDrawModeProbe = () => {
  const { extentDrawMode } = useMapContext();
  return (
    <p data-testid="extentDrawModeValue">{JSON.stringify(extentDrawMode)}</p>
  );
};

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

const TestingComponent = ({
  initialSourceProps,
  setErrorMessage,
  onRequestHideModal,
  sourcePropsSpy,
  dynamicMapLayers = [],
  onFetchPluginDefaults,
  // Keeps the layer's source without its args, as a parent replacing the
  // source wholesale can (MapLayer's template load).
  dropArgs = false,
}) => {
  const [sourceProps, setSourceProps] = useState(initialSourceProps ?? {});
  const [attributeProps, setAttributeProps] = useState({
    variables: {
      someLayer: { someField: "someVariable" },
    },
    omitted: {
      someLayer: ["someField"],
    },
  });

  // Spy wrapper so tests can observe setSourceProps calls without losing
  // the underlying state updates.
  const spyingSetSourceProps = (updater) => {
    setSourceProps((prev) => {
      let next = typeof updater === "function" ? updater(prev) : updater;
      if (dropArgs && next && "args" in next) {
        next = { ...next };
        delete next.args;
      }
      if (typeof sourcePropsSpy === "function") {
        sourcePropsSpy(next);
      }
      return next;
    });
  };

  return (
    <AppContext.Provider value={{ dynamicMapLayers: dynamicMapLayers }}>
      <MapContextProvider>
        <LayoutContext.Provider value={{ uuid: "123" }}>
          <SourcePane
            sourceProps={sourceProps}
            setSourceProps={spyingSetSourceProps}
            setAttributeProps={setAttributeProps}
            setErrorMessage={setErrorMessage}
            onRequestHideModal={onRequestHideModal}
            onFetchPluginDefaults={onFetchPluginDefaults}
          />
          <p data-testid="sourceProps">{JSON.stringify(sourceProps)}</p>
          <ExtentDrawModeProbe />
          <p data-testid="attributeVariables">
            {JSON.stringify(attributeProps.variables)}
          </p>
          <p data-testid="omittedPopupAttributes">
            {JSON.stringify(attributeProps.omitted)}
          </p>
        </LayoutContext.Provider>
      </MapContextProvider>
    </AppContext.Provider>
  );
};

test("SourcePane ImageArcGISRest", async () => {
  render(<TestingComponent />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({}),
  );
  expect(await screen.findByTestId("attributeVariables")).toHaveTextContent(
    JSON.stringify({
      someLayer: { someField: "someVariable" },
    }),
  );
  expect(await screen.findByTestId("omittedPopupAttributes")).toHaveTextContent(
    JSON.stringify({
      someLayer: ["someField"],
    }),
  );
  const sourceDropdown = screen.getByRole("combobox");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("ESRI Image and Map Service");
  fireEvent.click(sourceOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "ESRI Image and Map Service", props: {} }),
  );

  expect(screen.getByText("*Url")).toBeInTheDocument();
  expect(screen.getByText("Attributions")).toBeInTheDocument();
  expect(screen.getByText("Params - LAYERS")).toBeInTheDocument();
  expect(screen.getByText("Params - TIME")).toBeInTheDocument();
  expect(screen.getByText("Params - LAYERDEFS")).toBeInTheDocument();
  expect(screen.getByText("Params - Mosaic Rule")).toBeInTheDocument();
  expect(screen.getByText("Projection")).toBeInTheDocument();

  const inputs = screen.getAllByRole("textbox");
  expect(inputs.length).toBe(7);

  const urlInput = inputs[0];
  expect(urlInput.placeholder).toBe("ArcGIS Rest service URL");
  fireEvent.change(urlInput, { target: { value: "Some Url" } });
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "ESRI Image and Map Service",
      props: { url: "Some Url" },
    }),
  );

  const layerdefsInput = inputs[4];
  expect(layerdefsInput.placeholder).toBe(
    "Allows you to filter the features of individual layers",
  );
  fireEvent.change(layerdefsInput, {
    target: { value: "Some layerDef" },
  });
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "ESRI Image and Map Service",
      props: { url: "Some Url", params: { LAYERDEFS: "Some layerDef" } },
    }),
  );

  selectEvent.openMenu(sourceDropdown);
  const newSourceOption = await screen.findByText("WMS");
  fireEvent.click(newSourceOption);
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "WMS",
      props: { url: "Some Url" },
    }),
  );
});

test("SourcePane GeoJson then switch type", async () => {
  render(<TestingComponent />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({}),
  );
  const sourceDropdown = screen.getByRole("combobox");

  selectEvent.openMenu(sourceDropdown);
  let sourceOption = await screen.findByText("GeoJSON");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();

  const textArea = screen.getByLabelText("geojson-source-text-area");
  fireEvent.change(textArea, {
    target: { value: JSON.stringify(exampleGeoJSON) },
  });
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: JSON.stringify(exampleGeoJSON),
    }),
  );

  selectEvent.openMenu(sourceDropdown);
  sourceOption = await screen.findByText("ESRI Feature Service");
  fireEvent.click(sourceOption);

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "ESRI Feature Service",
      props: {},
    }),
  );
});

test("SourcePane GeoJson URL", async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({
    ok: true,
  });
  const mockSetErrorMessage = jest.fn();

  render(<TestingComponent setErrorMessage={mockSetErrorMessage} />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({}),
  );
  const sourceDropdown = screen.getByRole("combobox");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("GeoJSON");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("GeoJSON Source")).toBeInTheDocument();
  const UrlRadio = await screen.findByLabelText("URL");
  await userEvent.click(UrlRadio);
  expect(UrlRadio).toBeInTheDocument();

  const UrlInput = await screen.findByLabelText("URL Input");
  fireEvent.change(UrlInput, {
    target: { value: "some/url/file.json" },
  });
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "some/url/file.json",
    }),
  );
  await waitFor(() => {
    expect(mockSetErrorMessage).toHaveBeenCalledTimes(0);
  });

  const CustomRadio = await screen.findByLabelText("Custom");
  await userEvent.click(CustomRadio);
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "{}",
    }),
  );
});

// What the author types is never reclassified, so a bare name typed into the
// URL box is not downloaded as one of the dashboard's stored files: the save
// refuses it instead. A stored name the layer was saved with still downloads
// ("SourcePane Updating Error Downloading GeoJSON").
test("SourcePane does not read a name typed into the URL box as a stored file", async () => {
  const downloadSpy = jest.spyOn(appAPI, "downloadJSON");
  render(
    <TestingComponent initialSourceProps={{ type: "GeoJSON", props: {} }} />,
  );

  await userEvent.click(await screen.findByLabelText("URL"));
  fireEvent.change(await screen.findByLabelText("URL Input"), {
    target: { value: "stored_geojson_file.json" },
  });

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "stored_geojson_file.json",
    }),
  );
  expect(screen.getByLabelText("URL")).toBeChecked();
  expect(downloadSpy).not.toHaveBeenCalled();
});

// Picking another source type drops the layer's GeoJSON, so coming back to
// GeoJSON shows the boxes a new layer starts with, not a URL the layer no
// longer has.
test("SourcePane starts GeoJSON over after another source type", async () => {
  const url = "https://example.com/data/rivers.geojson";
  render(
    <TestingComponent
      initialSourceProps={{ type: "GeoJSON", props: {}, geojson: url }}
    />,
  );

  expect(await screen.findByLabelText("URL")).toBeChecked();
  expect(screen.getByLabelText("URL Input")).toHaveValue(url);

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  fireEvent.click(await screen.findByText("WMS"));
  selectEvent.openMenu(sourceDropdown);
  fireEvent.click(await screen.findByText("GeoJSON"));

  expect(await screen.findByLabelText("Custom")).toBeChecked();
  expect(screen.getByLabelText("geojson-source-text-area")).toHaveValue("{}");
  expect(screen.queryByLabelText("URL Input")).not.toBeInTheDocument();
  expect(screen.getByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "GeoJSON", props: {} }),
  );
});

test("SourcePane GeoJson URL is pass-through (no fetch, no error)", async () => {
  // URL-shaped geojson (contains "/") skips the fetch path entirely so
  // OL's VectorSource can resolve the URL directly. No setErrorMessage
  // call should ever fire for URL inputs.
  const downloadSpy = jest.spyOn(appAPI, "downloadJSON");
  const mockSetErrorMessage = jest.fn();

  render(<TestingComponent setErrorMessage={mockSetErrorMessage} />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  fireEvent.click(await screen.findByText("GeoJSON"));

  const UrlRadio = await screen.findByLabelText("URL");
  await userEvent.click(UrlRadio);

  const UrlInput = await screen.findByLabelText("URL Input");
  fireEvent.change(UrlInput, {
    target: { value: "https://some/url/file.json" },
  });

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "https://some/url/file.json",
    }),
  );
  // No fetch attempted on URL path.
  expect(downloadSpy).not.toHaveBeenCalled();
  expect(mockSetErrorMessage).not.toHaveBeenCalled();
});

test("SourcePane GeoJson File Upload", async () => {
  render(<TestingComponent />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({}),
  );
  const sourceDropdown = screen.getByRole("combobox");

  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("GeoJSON");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();

  const file = new File([JSON.stringify(exampleGeoJSON)], "test-file.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  await waitFor(async () => {
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({
        type: "GeoJSON",
        props: {},
        geojson: JSON.stringify(exampleGeoJSON),
      }),
    );
  });
});

test("SourcePane Updating Existing GeoJSON file", async () => {
  const mockDownloadJSON = jest.fn();
  jest.spyOn(appAPI, "downloadJSON").mockImplementation(mockDownloadJSON);
  mockDownloadJSON.mockResolvedValue({ success: true, data: exampleGeoJSON });

  render(
    <TestingComponent
      initialSourceProps={{
        type: "GeoJSON",
        props: {},
        geojson: "some_file.json",
      }}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "some_file.json",
    }),
  );
  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();
  await waitFor(async () => {
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({
        type: "GeoJSON",
        props: {},
        geojson: JSON.stringify(exampleGeoJSON),
      }),
    );
  });
});

test("SourcePane Updating Existing GeoJSON url", async () => {
  global.fetch = jest.fn().mockResolvedValueOnce({
    ok: true,
  });

  render(
    <TestingComponent
      initialSourceProps={{
        type: "GeoJSON",
        props: {},
        geojson: "some/url/some_file.json",
      }}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({}),
  );

  expect(await screen.findByText("GeoJSON Source")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "some/url/some_file.json",
    }),
  );
});

// The map and the save read any value with a "/" in it as a URL, so the
// Source tab has to open such a value on URL too, whatever it ends with. One
// ending in a query string opened on Custom, showing "{}".
test("SourcePane opens a saved GeoJSON URL with a query string and variables on URL", async () => {
  const downloadSpy = jest.spyOn(appAPI, "downloadJSON");
  // eslint-disable-next-line no-template-curly-in-string
  const url = "http://localhost:8081/${Region}.geojson?asof=${As Of}";

  render(
    <TestingComponent
      initialSourceProps={{ type: "GeoJSON", props: {}, geojson: url }}
    />,
  );

  expect(await screen.findByLabelText("URL")).toBeChecked();
  expect(screen.getByLabelText("URL Input")).toHaveValue(url);
  expect(screen.getByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "GeoJSON", props: {}, geojson: url }),
  );
  expect(downloadSpy).not.toHaveBeenCalled();
});

test("SourcePane keeps GeoJSON text that holds a URL on Custom", async () => {
  render(
    <TestingComponent initialSourceProps={{ type: "GeoJSON", props: {} }} />,
  );

  const textArea = await screen.findByLabelText("geojson-source-text-area");
  const text = JSON.stringify({
    type: "FeatureCollection",
    features: [],
    source: "https://example.com/data/gauges",
  });
  fireEvent.change(textArea, { target: { value: text } });

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "GeoJSON", props: {}, geojson: text }),
  );
  expect(screen.getByLabelText("Custom")).toBeChecked();
  expect(screen.getByLabelText("geojson-source-text-area")).toHaveValue(text);
});

// Text part-way through an edit can hold a "/" without being a URL. Switching
// to URL would unmount the box being typed in and drop the keys after it.
test("SourcePane stays on Custom while the author types a URL into it", async () => {
  render(
    <TestingComponent initialSourceProps={{ type: "GeoJSON", props: {} }} />,
  );

  const textArea = await screen.findByLabelText("geojson-source-text-area");
  await userEvent.clear(textArea);
  await userEvent.type(textArea, "https://example.com/data/gauges");

  expect(screen.getByLabelText("Custom")).toBeChecked();
  expect(screen.getByLabelText("geojson-source-text-area")).toHaveValue(
    "https://example.com/data/gauges",
  );
});

test("SourcePane stays on Custom when an edit removes the brace before a URL", async () => {
  render(
    <TestingComponent initialSourceProps={{ type: "GeoJSON", props: {} }} />,
  );

  const textArea = await screen.findByLabelText("geojson-source-text-area");
  const text = '"source": "https://example.com/data/gauges"}';
  fireEvent.change(textArea, { target: { value: text } });

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "GeoJSON", props: {}, geojson: text }),
  );
  expect(screen.getByLabelText("Custom")).toBeChecked();
  expect(screen.getByLabelText("geojson-source-text-area")).toHaveValue(text);
});

test("SourcePane Updating Existing GeoJSON object", async () => {
  const mockDownloadJSON = jest.fn();
  jest.spyOn(appAPI, "downloadJSON").mockImplementation(mockDownloadJSON);
  mockDownloadJSON.mockResolvedValue({ success: true, data: exampleGeoJSON });

  render(
    <TestingComponent
      initialSourceProps={{
        type: "GeoJSON",
        props: {},
        geojson: exampleGeoJSON,
      }}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: JSON.stringify(exampleGeoJSON),
    }),
  );
});

test("SourcePane Updating Error Downloading GeoJSON", async () => {
  const mockDownloadJSON = jest.fn();
  jest.spyOn(appAPI, "downloadJSON").mockImplementation(mockDownloadJSON);
  mockDownloadJSON.mockResolvedValue({ success: false });
  const mockSetErrorMessage = jest.fn();

  render(
    <TestingComponent
      initialSourceProps={{
        type: "GeoJSON",
        props: {},
        geojson: "some_file.json",
      }}
      setErrorMessage={mockSetErrorMessage}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "GeoJSON",
      props: {},
      geojson: "some_file.json",
    }),
  );
  expect(await screen.findByText("Upload GeoJSON file")).toBeInTheDocument();
  expect(mockSetErrorMessage).toHaveBeenCalledWith("Failed to retrieve JSON");
});

test("SourcePane Updating Existing VectorTiles", async () => {
  const mockDownloadJSON = jest.fn();
  jest.spyOn(appAPI, "downloadJSON").mockImplementation(mockDownloadJSON);
  mockDownloadJSON.mockResolvedValue({ data: exampleGeoJSON });

  render(
    <TestingComponent
      initialSourceProps={{
        type: "Vector Tile",
        props: {
          urls: ["some_url", "some_other_url"],
        },
      }}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({
      type: "Vector Tile",
      props: {
        urls: ["some_url", "some_other_url"],
      },
    }),
  );

  expect(screen.getByText("*Urls")).toBeInTheDocument();
  expect(screen.getByText("Attributions")).toBeInTheDocument();
  expect(screen.getByText("Projection")).toBeInTheDocument();

  const inputs = screen.getAllByRole("textbox");
  const urlsInput = inputs[0];
  expect(urlsInput.placeholder).toBe(
    "An comma separated list of URL templates. Must include {x}, {y} or {-y}, and {z} placeholders. A {?-?} template pattern, for example subdomain{a-f}.domain.com, may be used instead of defining each one separately in the urls option.",
  );
  expect(urlsInput.value).toBe("some_url,some_other_url");
});

describe("generatePropertiesArrayWithValues", () => {
  test("generates properties array empty values", () => {
    const sourceProperties = {
      required: {},
      optional: {},
    };
    const existingPropertyValues = {};

    const { properties, placeholders, types } =
      generatePropertiesArrayWithValues(
        sourceProperties,
        existingPropertyValues,
      );

    expect(properties).toEqual([]);
    expect(placeholders).toEqual([]);
    expect(types).toEqual([]);
  });

  test("generates properties array from bad properties", () => {
    const sourceProperties = {
      optional: {},
    };
    const existingPropertyValues = {};

    const { properties, placeholders, types } =
      generatePropertiesArrayWithValues(
        sourceProperties,
        existingPropertyValues,
      );

    expect(properties).toEqual([]);
    expect(placeholders).toEqual([]);
    expect(types).toEqual([]);
  });

  test("generates properties array from undefined existingPropertyValues", () => {
    const sourceProperties =
      sourcePropertiesOptions["ESRI Image and Map Service"];
    const existingPropertyValues = undefined;

    const { properties, placeholders, types } =
      generatePropertiesArrayWithValues(
        sourceProperties,
        existingPropertyValues,
      );

    expect(properties).toEqual([
      {
        property: "*url",
        value: "",
      },
      {
        property: "crossOrigin",
        value: "",
      },
      {
        property: "attributions",
        value: "",
      },
      {
        property: "params - LAYERS",
        value: "",
      },
      {
        property: "params - TIME",
        value: "",
      },
      {
        property: "params - LAYERDEFS",
        value: "",
      },
      {
        property: "params - mosaicRule",
        value: "",
      },
      {
        property: "projection",
        value: "",
      },
    ]);
    expect(placeholders).toEqual([
      {
        value: "ArcGIS Rest service URL",
      },
      {
        value:
          "Force CORS on this layer's requests so it can be captured in the dashboard thumbnail. Normally detected automatically, so leave this unchecked unless the layer still renders blank in thumbnails. Only enable if the server sends Access-Control-Allow-Origin - if it does not, the layer will fail to load entirely.",
      },
      {
        value: "Attributions",
      },
      {
        value: "[show|hide|include|exclude]:layerId1,layerId2",
      },
      {
        value: "<startTime>, <endTime> or <timeInstant>",
      },
      {
        value: "Allows you to filter the features of individual layers",
      },
      {
        value: "Specifies how image service should handle mosaics",
      },
      {
        value: "EPSG:<Code>",
      },
    ]);
    expect(types).toEqual([
      "text",
      "checkbox",
      "text",
      "text",
      "text",
      "text",
      "text",
      "text",
    ]);
  });

  test("generates properties array from existingPropertyValues", () => {
    const sourceProperties =
      sourcePropertiesOptions["ESRI Image and Map Service"];
    const existingPropertyValues = {
      url: "some_url",
    };

    const { properties, placeholders, types } =
      generatePropertiesArrayWithValues(
        sourceProperties,
        existingPropertyValues,
      );

    expect(properties).toEqual([
      {
        property: "*url",
        value: "some_url",
      },
      {
        property: "crossOrigin",
        value: "",
      },
      {
        property: "attributions",
        value: "",
      },
      {
        property: "params - LAYERS",
        value: "",
      },
      {
        property: "params - TIME",
        value: "",
      },
      {
        property: "params - LAYERDEFS",
        value: "",
      },
      {
        property: "params - mosaicRule",
        value: "",
      },
      {
        property: "projection",
        value: "",
      },
    ]);
    expect(placeholders).toEqual([
      {
        value: "ArcGIS Rest service URL",
      },
      {
        value:
          "Force CORS on this layer's requests so it can be captured in the dashboard thumbnail. Normally detected automatically, so leave this unchecked unless the layer still renders blank in thumbnails. Only enable if the server sends Access-Control-Allow-Origin - if it does not, the layer will fail to load entirely.",
      },
      {
        value: "Attributions",
      },
      {
        value: "[show|hide|include|exclude]:layerId1,layerId2",
      },
      {
        value: "<startTime>, <endTime> or <timeInstant>",
      },
      {
        value: "Allows you to filter the features of individual layers",
      },
      {
        value: "Specifies how image service should handle mosaics",
      },
      {
        value: "EPSG:<Code>",
      },
    ]);
    expect(types).toEqual([
      "text",
      "checkbox",
      "text",
      "text",
      "text",
      "text",
      "text",
      "text",
    ]);
  });
});

describe("SourcePane Dynamic Map Layer", () => {
  test("a dynamic raster layer offers a mask field; a GeoJSON one does not", async () => {
    // The plugin owns the file, so the Source tab offers none of its props --
    // except the mask, which says which of the file's values count as data.
    // That is the author's call about their map, not the plugin's about its
    // file, so it has to be editable here or nowhere.
    const plugin = (declared) => [
      {
        label: "Dynamic Map Layers",
        options: [
          {
            source: "raster_plugin",
            value: "Flood Depth",
            label: "Flood Depth",
            args: {},
            type: "map_layer",
            dynamic_map_layer: true,
            dynamic_map_layer_source: declared,
          },
        ],
      },
    ];

    const { unmount } = render(
      <TestingComponent
        initialSourceProps={{ source: "raster_plugin", type: "map_layer" }}
        dynamicMapLayers={plugin("GeoTIFF")}
      />,
    );
    expect(await screen.findByLabelText("Mask Below")).toBeInTheDocument();
    unmount();

    render(
      <TestingComponent
        initialSourceProps={{ source: "raster_plugin", type: "map_layer" }}
        dynamicMapLayers={plugin("GeoJSON")}
      />,
    );
    await screen.findByLabelText("Fetch plugin defaults");
    expect(screen.queryByLabelText("Mask Below")).not.toBeInTheDocument();
  });

  test("editing the mask on a dynamic raster writes it to the source props", async () => {
    const sourcePropsSpy = jest.fn();
    render(
      <TestingComponent
        sourcePropsSpy={sourcePropsSpy}
        initialSourceProps={{ source: "raster_plugin", type: "map_layer" }}
        dynamicMapLayers={[
          {
            label: "Dynamic Map Layers",
            options: [
              {
                source: "raster_plugin",
                value: "Flood Depth",
                label: "Flood Depth",
                args: {},
                type: "map_layer",
                dynamic_map_layer: true,
                dynamic_map_layer_source: "GeoTIFF",
              },
            ],
          },
        ]}
      />,
    );

    fireEvent.change(await screen.findByLabelText("Mask Below"), {
      target: { value: "-9999" },
    });

    await waitFor(() => {
      const last = sourcePropsSpy.mock.calls.at(-1)[0];
      expect(last.props.mask_below).toBe("-9999");
    });

    // Clearing it removes the key rather than saving an empty string.
    fireEvent.change(screen.getByLabelText("Mask Below"), {
      target: { value: "" },
    });
    await waitFor(() => {
      const last = sourcePropsSpy.mock.calls.at(-1)[0];
      expect(last.props).not.toHaveProperty("mask_below");
    });
  });

  test("Dynamic Map Layer option appears in source-type dropdown", async () => {
    const sourcePropsSpy = jest.fn();

    render(
      <TestingComponent
        sourcePropsSpy={sourcePropsSpy}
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

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");

    selectEvent.openMenu(sourceDropdown);
    const sourceOption = await screen.findByText("Stream Gauges (Dynamic)");
    fireEvent.click(sourceOption);

    expect(
      await screen.findByText("This plugin takes no arguments."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Fetch plugin defaults")).toBeInTheDocument();

    expect(sourcePropsSpy).toHaveBeenCalledWith({
      source: "custom_layer_test",
      value: "Stream Gauges (Dynamic)",
      label: "Stream Gauges (Dynamic)",
      args: {},
      type: "Stream Gauges (Dynamic)",
      tags: ["hydrology", "gauges", "live"],
      attribution: "",
      description: "Live stream gauge locations, color-coded by current flow.",
      loading_icon: true,
      restricted: false,
      dynamic_map_layer: true,
      props: {},
    });
  });

  test("Dynamic Map Layer initial and existing", async () => {
    const sourcePropsSpy = jest.fn();
    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            initialSourceProps={{
              type: "Stream Gauges (Dynamic)",
              source: "custom_layer_test",
              props: {},
            }}
            dynamicMapLayers={[
              {
                label: "Dynamic Map Layers",
                options: [
                  {
                    source: "custom_layer_test",
                    value: "Stream Gauges (Dynamic)",
                    label: "Stream Gauges (Dynamic)",
                    args: { test: "text" },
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
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");

    selectEvent.openMenu(sourceDropdown);
    const sourceOption = await screen.findByText("Stream Gauges (Dynamic)");
    fireEvent.click(sourceOption);

    const argInput = await screen.findByLabelText("Test Input");
    expect(argInput).toBeInTheDocument();
    expect(screen.getByLabelText("Fetch plugin defaults")).toBeInTheDocument();

    fireEvent.change(argInput, { target: { value: "updated text" } });

    expect(sourcePropsSpy).toHaveBeenCalledWith({
      source: "custom_layer_test",
      args: { test: "updated text" },
      type: "Stream Gauges (Dynamic)",
      props: {},
    });

    fireEvent.change(argInput, { target: { value: "another updated text" } });

    expect(sourcePropsSpy).toHaveBeenCalledWith({
      source: "custom_layer_test",
      args: { test: "another updated text" },
      type: "Stream Gauges (Dynamic)",
      props: {},
    });
  });

  test("Dynamic Map Layer initial and nonexisting", async () => {
    const sourcePropsSpy = jest.fn();
    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            initialSourceProps={{
              type: "Stream Gauges (Dynamic)",
              source: "custom_layer_test",
              args: { test: "some text" },
              props: {},
            }}
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );

    const sourceDropdown = screen.getByRole("combobox");
    await selectEvent.select(sourceDropdown, "Stream Gauges (Dynamic)");

    expect(
      await screen.findByText(
        /This layer was configured with the dynamic map-layer plugin/,
      ),
    ).toBeInTheDocument();

    expect(
      await screen.findByText(/but it is no longer installed on this server/),
    ).toBeInTheDocument();

    expect(sourcePropsSpy).toHaveBeenCalledTimes(0);
  });

  test("Dynamic Map Layer initial and nonexisting 2", async () => {
    const sourcePropsSpy = jest.fn();
    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            initialSourceProps={{
              source: "custom_layer_test",
              args: { test: "some text" },
              props: {},
            }}
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");
    await selectEvent.select(sourceDropdown, "custom_layer_test");

    expect(
      await screen.findByText(
        /This layer was configured with the dynamic map-layer plugin/,
      ),
    ).toBeInTheDocument();

    expect(
      await screen.findByText(/but it is no longer installed on this server/),
    ).toBeInTheDocument();

    expect(sourcePropsSpy).toHaveBeenCalledTimes(0);
  });

  test("Dynamic Map Layer initial and success fetch defaults", async () => {
    const sourcePropsSpy = jest.fn();
    const onFetchPluginDefaults = jest.fn().mockResolvedValue({
      success: true,
    });

    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            onFetchPluginDefaults={onFetchPluginDefaults}
            initialSourceProps={{
              type: "Stream Gauges (Dynamic)",
              source: "custom_layer_test",
              props: {},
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
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");

    selectEvent.openMenu(sourceDropdown);
    const sourceOption = await screen.findByText("Stream Gauges (Dynamic)");
    fireEvent.click(sourceOption);

    const fetchDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    expect(fetchDefaultsButton).toBeInTheDocument();
    fireEvent.click(fetchDefaultsButton);

    expect(sourcePropsSpy).toHaveBeenCalledTimes(0);
  });

  test("Dynamic Map Layer initial and failed fetch defaults", async () => {
    const sourcePropsSpy = jest.fn();
    const onFetchPluginDefaults = jest.fn().mockResolvedValue({
      success: false,
    });

    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            onFetchPluginDefaults={onFetchPluginDefaults}
            initialSourceProps={{
              type: "Stream Gauges (Dynamic)",
              source: "custom_layer_test",
              props: {},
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
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");

    selectEvent.openMenu(sourceDropdown);
    const sourceOption = await screen.findByText("Stream Gauges (Dynamic)");
    fireEvent.click(sourceOption);

    const fetchDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    expect(fetchDefaultsButton).toBeInTheDocument();
    fireEvent.click(fetchDefaultsButton);

    expect(
      await screen.findByText(/Failed to fetch plugin defaults/),
    ).toBeInTheDocument();

    expect(sourcePropsSpy).toHaveBeenCalledTimes(0);
  });

  test("Dynamic Map Layer initial and failed fetch defaults with message", async () => {
    const sourcePropsSpy = jest.fn();
    const onFetchPluginDefaults = jest.fn().mockResolvedValue({
      success: false,
      error: "Custom error message",
    });

    render(
      <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
        <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
          <TestingComponent
            sourcePropsSpy={sourcePropsSpy}
            onFetchPluginDefaults={onFetchPluginDefaults}
            initialSourceProps={{
              type: "Stream Gauges (Dynamic)",
              value: "custom_layer_test",
              props: {},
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
          />
        </DataViewerModeContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(await screen.findByText("Source Type")).toBeInTheDocument();
    expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
      JSON.stringify({}),
    );
    const sourceDropdown = screen.getByRole("combobox");

    selectEvent.openMenu(sourceDropdown);
    const sourceOption = await screen.findByText("Stream Gauges (Dynamic)");
    fireEvent.click(sourceOption);

    const fetchDefaultsButton = await screen.findByLabelText(
      "Fetch plugin defaults",
    );
    expect(fetchDefaultsButton).toBeInTheDocument();
    fireEvent.click(fetchDefaultsButton);

    expect(await screen.findByText(/Custom error message/)).toBeInTheDocument();

    expect(sourcePropsSpy).toHaveBeenCalledTimes(0);
  });

  describe("a plugin that declares no args", () => {
    const noArgsLayers = [
      {
        label: "Dynamic Map Layers",
        options: [
          {
            source: "no_args_layer",
            value: "No Args Layer",
            label: "No Args Layer",
            type: "map_layer",
            dynamic_map_layer: true,
          },
        ],
      },
    ];

    const pickNoArgsLayer = async (props) => {
      render(
        <VariableInputsContext.Provider value={{ variableInputValues: {} }}>
          <DataViewerModeContext.Provider value={{ inDataViewerMode: true }}>
            <TestingComponent dynamicMapLayers={noArgsLayers} {...props} />
          </DataViewerModeContext.Provider>
        </VariableInputsContext.Provider>,
      );
      selectEvent.openMenu(screen.getByRole("combobox"));
      fireEvent.click(await screen.findByText("No Args Layer"));
      expect(
        await screen.findByText("This plugin takes no arguments."),
      ).toBeInTheDocument();
    };

    test.each([
      ["keeps them", false],
      ["is replaced without them", true],
    ])(
      "loads its defaults at once, with no args, when its source %s",
      async (_, dropArgs) => {
        const onFetchPluginDefaults = jest
          .fn()
          .mockResolvedValue({ success: true });

        await pickNoArgsLayer({ onFetchPluginDefaults, dropArgs });

        await waitFor(() =>
          expect(onFetchPluginDefaults).toHaveBeenCalledWith(
            "no_args_layer",
            {},
            expect.any(Function),
          ),
        );
      },
    );

    test("loads nothing without a way to load defaults", async () => {
      await pickNoArgsLayer({});

      fireEvent.click(screen.getByLabelText("Fetch plugin defaults"));

      expect(screen.getByLabelText("Fetch plugin defaults")).toHaveTextContent(
        "Fetch defaults",
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});

test("SourcePane Static Image fields", async () => {
  render(<TestingComponent onRequestHideModal={jest.fn()} />);

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Static Image");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(screen.getByText("*Url")).toBeInTheDocument();
  expect(screen.getByText("*Projection")).toBeInTheDocument();
  expect(screen.getByText("*Image Extent")).toBeInTheDocument();
  expect(screen.getByText("Attributions")).toBeInTheDocument();

  expect(await screen.findByTestId("sourceProps")).toHaveTextContent(
    JSON.stringify({ type: "Static Image", props: {} }),
  );
});

test("SourcePane Static Image Draw Extent button calls onRequestHideModal", async () => {
  const mockOnRequestHideModal = jest.fn();
  render(<TestingComponent onRequestHideModal={mockOnRequestHideModal} />);

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Static Image");
  fireEvent.click(sourceOption);

  // Fill in URL first
  const inputs = await screen.findAllByRole("textbox");
  const urlInput = inputs[0];
  fireEvent.change(urlInput, {
    target: { value: "https://example.com/image.png" },
  });

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  expect(drawButton).toBeInTheDocument();
  fireEvent.click(drawButton);

  expect(mockOnRequestHideModal).toHaveBeenCalledTimes(1);
});

test("SourcePane Static Image Draw Extent requires URL", async () => {
  const mockSetErrorMessage = jest.fn();
  render(
    <TestingComponent
      setErrorMessage={mockSetErrorMessage}
      onRequestHideModal={jest.fn()}
    />,
  );

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Static Image");
  fireEvent.click(sourceOption);

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  expect(mockSetErrorMessage).toHaveBeenCalledWith(
    "Please enter an image URL before drawing the extent.",
  );
});

test("SourcePane Static Image existing values", async () => {
  render(
    <TestingComponent
      initialSourceProps={{
        type: "Static Image",
        props: {
          url: "https://example.com/image.png",
          projection: "EPSG:3857",
          imageExtent: "-100, 30, -90, 40",
        },
      }}
      onRequestHideModal={jest.fn()}
    />,
  );

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  expect(screen.getByText("*Url")).toBeInTheDocument();
  expect(screen.getByText("*Projection")).toBeInTheDocument();
  expect(screen.getByText("*Image Extent")).toBeInTheDocument();

  const inputs = await screen.findAllByRole("textbox");
  const urlInput = inputs[0];
  const projectionInput = inputs[1];
  const imageExtentInput = inputs[2];

  expect(urlInput.value).toBe("https://example.com/image.png");
  expect(projectionInput.value).toBe("EPSG:3857");
  expect(imageExtentInput.value).toBe("-100, 30, -90, 40");
});

test("SourcePane Static Image Draw Extent parses existing imageExtent", async () => {
  const mockOnRequestHideModal = jest.fn();
  render(
    <TestingComponent
      initialSourceProps={{
        type: "Static Image",
        props: {
          url: "https://example.com/image.png",
          projection: "EPSG:3857",
          imageExtent: "-100.5, 30.2, -90.1, 40.8",
        },
      }}
      onRequestHideModal={mockOnRequestHideModal}
    />,
  );

  await waitFor(() => {
    expect(screen.getByText("*Image Extent")).toBeInTheDocument();
  });

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  expect(mockOnRequestHideModal).toHaveBeenCalledTimes(1);
});

test("SourcePane GeoTIFF option appears in source-type dropdown", async () => {
  render(<TestingComponent />);

  expect(await screen.findByText("Source Type")).toBeInTheDocument();
  const sourceDropdown = screen.getByRole("combobox");

  selectEvent.openMenu(sourceDropdown);
  expect(await screen.findByText("GeoTIFF")).toBeInTheDocument();
});

test("SourcePane switching from GeoTIFF to WMS renders InputTable", async () => {
  render(<TestingComponent />);

  const sourceDropdown = screen.getByRole("combobox");

  // Select GeoTIFF first — its own fields appear in the shared table.
  selectEvent.openMenu(sourceDropdown);
  const geoTIFFOption = await screen.findByText("GeoTIFF");
  fireEvent.click(geoTIFFOption);
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(screen.getByText("Mask Below")).toBeInTheDocument();

  // Switch to WMS
  selectEvent.openMenu(sourceDropdown);
  const wmsOption = await screen.findByText("WMS");
  fireEvent.click(wmsOption);

  // Table is rebuilt for WMS, with no stale GeoTIFF fields.
  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(screen.queryByText("Mask Below")).not.toBeInTheDocument();
});

test("SourcePane GeoTIFF renders the shared InputTable with its own fields", async () => {
  // GeoTIFF now uses the same required/optional properties table as every other
  // source type, instead of a bespoke sources list plus sub-modal.
  render(<TestingComponent initialSourceProps={{ type: "GeoTIFF" }} />);

  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(screen.getByText("*Url")).toBeInTheDocument();
  expect(screen.getByText("Projection")).toBeInTheDocument();
  // nodata is not authored — it comes from the raster's own tag.
  expect(screen.queryByText("nodata")).not.toBeInTheDocument();
  expect(screen.getByText("Mask Below")).toBeInTheDocument();
  // The sources sub-modal is gone.
  expect(
    screen.queryByRole("button", { name: "Add source" }),
  ).not.toBeInTheDocument();
});

test("SourcePane GeoTIFF regression: KML still renders InputTable", async () => {
  render(<TestingComponent />);

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("KML");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(
    screen.queryByText("Add at least one source to render this layer"),
  ).not.toBeInTheDocument();
});

test("SourcePane GeoTIFF regression: Vector Tile still renders InputTable", async () => {
  render(<TestingComponent />);

  const sourceDropdown = screen.getByRole("combobox");
  selectEvent.openMenu(sourceDropdown);
  const sourceOption = await screen.findByText("Vector Tile");
  fireEvent.click(sourceOption);

  expect(await screen.findByText("Source Properties")).toBeInTheDocument();
  expect(screen.getByText("*Urls")).toBeInTheDocument();
  expect(
    screen.queryByText("Add at least one source to render this layer"),
  ).not.toBeInTheDocument();
});

test("SourcePane Static Image Draw Extent handles invalid imageExtent gracefully", async () => {
  const mockOnRequestHideModal = jest.fn();
  render(
    <TestingComponent
      initialSourceProps={{
        type: "Static Image",
        props: {
          url: "https://example.com/image.png",
          projection: "EPSG:3857",
          imageExtent: "not, a, valid",
        },
      }}
      onRequestHideModal={mockOnRequestHideModal}
    />,
  );

  await waitFor(() => {
    expect(screen.getByText("*Image Extent")).toBeInTheDocument();
  });

  const drawButton = await screen.findByLabelText("Draw Extent on Map Button");
  fireEvent.click(drawButton);

  // Should still proceed (initialExtent stays null) without error
  expect(mockOnRequestHideModal).toHaveBeenCalledTimes(1);
});

TestingComponent.propTypes = {
  initialSourceProps: PropTypes.object,
  setErrorMessage: PropTypes.func,
  onRequestHideModal: PropTypes.func,
  sourcePropsSpy: PropTypes.func,
  dynamicMapLayers: PropTypes.array,
  onFetchPluginDefaults: PropTypes.func,
  dropArgs: PropTypes.bool,
};

describe("SourcePane Static Image aspect lock and border", () => {
  const staticImage = (props = {}) => ({
    type: "Static Image",
    props: {
      url: "https://example.com/image.png",
      projection: "EPSG:3857",
      imageExtent: "-100, 30, -90, 40",
      ...props,
    },
  });

  // Row order follows the Static Image registry: url, projection,
  // imageExtent, crossOrigin, attributions, then these three.
  const KEEP_ASPECT_ROW = "value Input 5";
  const BORDER_COLOR_ROW = "value Input 6";
  const BORDER_WIDTH_ROW = "value Input 7";

  const currentProps = () =>
    JSON.parse(screen.getByTestId("sourceProps").textContent).props;

  const renderStaticImage = (props) =>
    render(
      <TestingComponent
        initialSourceProps={staticImage(props)}
        onRequestHideModal={jest.fn()}
      />,
    );

  test("the three settings are rows in the source properties table", async () => {
    renderStaticImage();
    expect(await screen.findByText("Keep Aspect Ratio")).toBeInTheDocument();
    expect(screen.getByText("Border Color")).toBeInTheDocument();
    expect(screen.getByText("Border Width")).toBeInTheDocument();
    expect(screen.getByLabelText(KEEP_ASPECT_ROW)).toHaveAttribute(
      "type",
      "checkbox",
    );
    expect(screen.getByLabelText(BORDER_WIDTH_ROW)).toHaveAttribute(
      "type",
      "number",
    );
    // Nothing is written until the author sets something.
    expect(currentProps()).not.toHaveProperty("keepAspectRatio");
    expect(currentProps()).not.toHaveProperty("borderColor");
    expect(currentProps()).not.toHaveProperty("borderWidth");
  });

  test("the aspect lock saves only while checked", async () => {
    renderStaticImage();
    const checkbox = await screen.findByLabelText(KEEP_ASPECT_ROW);
    fireEvent.click(checkbox);
    expect(currentProps().keepAspectRatio).toBe(true);
    fireEvent.click(checkbox);
    expect(currentProps()).not.toHaveProperty("keepAspectRatio");
  });

  test("a saved aspect lock shows checked", async () => {
    renderStaticImage({ keepAspectRatio: true });
    expect(await screen.findByLabelText(KEEP_ASPECT_ROW)).toBeChecked();
  });

  test("with no border saved the swatch is transparent and the picker opens opaque", async () => {
    renderStaticImage();
    expect(
      await screen.findByTestId(`${BORDER_COLOR_ROW}-swatch`),
    ).toHaveTextContent("transparent");
    expect(screen.getByTestId(`${BORDER_COLOR_ROW}-picker`)).toHaveTextContent(
      "#000000",
    );
  });

  test("picking a color saves it and a transparent color removes it", async () => {
    renderStaticImage();
    const input = await screen.findByLabelText(
      `${BORDER_COLOR_ROW} color input`,
    );
    fireEvent.change(input, { target: { value: "#ff0000" } });
    expect(currentProps().borderColor).toBe("#ff0000");

    fireEvent.change(input, { target: { value: "#ff000000" } });
    expect(currentProps()).not.toHaveProperty("borderColor");
  });

  test("a border width saves, and clearing it removes it", async () => {
    renderStaticImage();
    const width = await screen.findByLabelText(BORDER_WIDTH_ROW);
    fireEvent.change(width, { target: { value: "4" } });
    expect(Number(currentProps().borderWidth)).toBe(4);

    fireEvent.change(width, { target: { value: "" } });
    expect(currentProps()).not.toHaveProperty("borderWidth");
  });

  test("saved settings load into their rows and survive other edits", async () => {
    renderStaticImage({
      keepAspectRatio: true,
      borderColor: "#00ff00",
      borderWidth: 3,
    });
    expect(await screen.findByLabelText(BORDER_WIDTH_ROW)).toHaveValue(3);
    expect(screen.getByTestId(`${BORDER_COLOR_ROW}-swatch`)).toHaveTextContent(
      "#00ff00",
    );

    fireEvent.change(screen.getByLabelText("value Input 0"), {
      target: { value: "https://example.com/other.png" },
    });
    expect(currentProps()).toMatchObject({
      url: "https://example.com/other.png",
      keepAspectRatio: true,
      borderColor: "#00ff00",
      borderWidth: 3,
    });
  });

  test("changing the source type clears them", async () => {
    renderStaticImage({ borderColor: "#00ff00", borderWidth: 3 });
    selectEvent.openMenu(screen.getByRole("combobox"));
    fireEvent.click(await screen.findByText("GeoJSON"));
    await waitFor(() => {
      expect(currentProps()).not.toHaveProperty("borderColor");
    });
    expect(currentProps()).not.toHaveProperty("borderWidth");
  });

  test("Draw Extent on Map hands the lock and border to the extent editor", async () => {
    renderStaticImage({
      keepAspectRatio: true,
      borderColor: "#00ff00",
      borderWidth: 3,
    });
    fireEvent.click(await screen.findByLabelText("Draw Extent on Map Button"));
    expect(
      JSON.parse(screen.getByTestId("extentDrawModeValue").textContent),
    ).toMatchObject({
      keepAspectRatio: true,
      borderColor: "#00ff00",
      borderWidth: 3,
    });
  });
});

describe("formatPropertyLabel", () => {
  test("spaces and capitalizes a property name", () => {
    expect(formatPropertyLabel("crossOrigin")).toBe("Cross Origin");
    expect(formatPropertyLabel("mask_below")).toBe("Mask Below");
  });

  test("keeps the required marker", () => {
    expect(formatPropertyLabel("*imageExtent")).toBe("*Image Extent");
  });

  test("formats each part of a nested property", () => {
    expect(formatPropertyLabel("params - LAYERS")).toBe("Params - LAYERS");
    expect(formatPropertyLabel("params - mosaicRule")).toBe(
      "Params - Mosaic Rule",
    );
  });
});

test("a formatted label still saves under its raw key", async () => {
  render(
    <TestingComponent
      initialSourceProps={{
        type: "Static Image",
        props: { url: "https://example.com/a.png" },
      }}
      onRequestHideModal={jest.fn()}
    />,
  );
  expect(await screen.findByText("*Image Extent")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("value Input 2"), {
    target: { value: "1, 2, 3, 4" },
  });
  expect(
    JSON.parse(screen.getByTestId("sourceProps").textContent).props,
  ).toMatchObject({ imageExtent: "1, 2, 3, 4" });
});
