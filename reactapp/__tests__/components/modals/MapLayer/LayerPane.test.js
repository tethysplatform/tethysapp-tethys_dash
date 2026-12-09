import { useState } from "react";
import PropTypes from "prop-types";
import { render, screen, fireEvent, within } from "@testing-library/react";
import LayerPane from "components/modals/MapLayer/LayerPane";

const TestingComponent = ({
  initialLayerProps = {},
  sourceType,
  isDynamicLayer,
}) => {
  const [layerProps, setLayerProps] = useState(initialLayerProps);

  return (
    <>
      <LayerPane
        layerProps={layerProps}
        setLayerProps={setLayerProps}
        sourceType={sourceType}
        isDynamicLayer={isDynamicLayer}
      />
      <p data-testid="layerProps">{JSON.stringify(layerProps)}</p>
    </>
  );
};

TestingComponent.propTypes = {
  initialLayerProps: PropTypes.object,
  sourceType: PropTypes.string,
  isDynamicLayer: PropTypes.bool,
};

// The Layer tab's three tables, each a region named by its heading. Row
// labels ("value Input N") count from 0 in each table, so every lookup is
// made within one.
const layerTable = () =>
  within(screen.getByRole("region", { name: "Layer Properties" }));
const clicksTable = () =>
  within(screen.getByRole("region", { name: "Clicks & Snapping" }));
const zoomTable = () =>
  within(screen.getByRole("region", { name: "Zoom To Layer" }));
const queryRegion = (name) => screen.queryByRole("region", { name });
// A table's row names, top to bottom.
const rowNames = (name) =>
  within(screen.getByRole("region", { name }))
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.cells[0].textContent);

test("LayerPane", async () => {
  render(<TestingComponent />);

  expect(await screen.findByText("Name")).toBeInTheDocument();
  expect(await screen.findByText("Layer Properties")).toBeInTheDocument();

  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "some name" } });
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ name: "some name" }),
  );

  expect(await screen.findByText("Opacity")).toBeInTheDocument();
  expect(await screen.findByText("Min Resolution")).toBeInTheDocument();
  expect(await screen.findByText("Max Resolution")).toBeInTheDocument();
  expect(await screen.findByText("Min Zoom")).toBeInTheDocument();
  expect(await screen.findByText("Max Zoom")).toBeInTheDocument();

  const opacityInput = layerTable().getByLabelText("value Input 0");
  fireEvent.change(opacityInput, { target: { value: ".5" } });
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ name: "some name", opacity: ".5" }),
  );

  expect(await screen.findByText("Default Visibility")).toBeInTheDocument();
  expect(await screen.findByText("Invisible")).toBeInTheDocument();
  expect(await screen.findByText("Visible")).toBeInTheDocument();

  const visibilityToggle = await screen.findByLabelText(
    "Default Visibility Toggle",
  );
  expect(visibilityToggle.checked).toBe(true);
  fireEvent.click(visibilityToggle);
  expect(visibilityToggle.checked).toBe(false);

  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({
      name: "some name",
      opacity: ".5",
      layerVisibility: false,
    }),
  );

  fireEvent.click(visibilityToggle);

  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ name: "some name", opacity: ".5" }),
  );
});

test("LayerPane renders and edits clickTolerance, showClickTolerance, snapToFeatures, and snapSublayer", async () => {
  render(<TestingComponent />);

  // rows render with spaceAndCapitalize labels
  expect(await screen.findByText("Click Tolerance")).toBeInTheDocument();
  expect(await screen.findByText("Show Click Tolerance")).toBeInTheDocument();
  expect(await screen.findByText("Snap To Features")).toBeInTheDocument();
  expect(await screen.findByText("Snap Sublayer")).toBeInTheDocument();

  // Clicks & Snapping: minZoomQuery, clickTolerance, showClickTolerance,
  // snapToFeatures, snapSublayer.
  const clickToleranceInput = clicksTable().getByLabelText("value Input 1");
  fireEvent.change(clickToleranceInput, { target: { value: "25" } });
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ clickTolerance: "25" }),
  );

  const showClickToleranceCheckbox =
    clicksTable().getByLabelText("value Input 2");
  expect(showClickToleranceCheckbox.checked).toBe(false);
  fireEvent.click(showClickToleranceCheckbox);
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ clickTolerance: "25", showClickTolerance: true }),
  );

  const snapToFeaturesCheckbox = clicksTable().getByLabelText("value Input 3");
  expect(snapToFeaturesCheckbox.checked).toBe(false);
  fireEvent.click(snapToFeaturesCheckbox);
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({
      clickTolerance: "25",
      showClickTolerance: true,
      snapToFeatures: true,
    }),
  );

  const snapSublayerInput = clicksTable().getByLabelText("value Input 4");
  fireEvent.change(snapSublayerInput, { target: { value: "3" } });
  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({
      clickTolerance: "25",
      showClickTolerance: true,
      snapToFeatures: true,
      snapSublayer: "3",
    }),
  );
});

test("LayerPane round-trips existing clickTolerance/showClickTolerance/snapToFeatures/snapSublayer values and preserves them when editing the name", async () => {
  render(
    <TestingComponent
      initialLayerProps={{
        name: "River Layer",
        clickTolerance: 15,
        showClickTolerance: true,
        snapToFeatures: true,
        snapSublayer: 2,
      }}
    />,
  );

  const clickToleranceInput = clicksTable().getByLabelText("value Input 1");
  expect(clickToleranceInput.value).toBe("15");

  const showClickToleranceCheckbox =
    clicksTable().getByLabelText("value Input 2");
  expect(showClickToleranceCheckbox.checked).toBe(true);

  const snapToFeaturesCheckbox = clicksTable().getByLabelText("value Input 3");
  expect(snapToFeaturesCheckbox.checked).toBe(true);

  const snapSublayerInput = clicksTable().getByLabelText("value Input 4");
  expect(snapSublayerInput.value).toBe("2");

  // editing the unrelated Name field must not clobber the other props
  const nameInput = await screen.findByLabelText("Name Input");
  fireEvent.change(nameInput, { target: { value: "Updated Name" } });

  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({
      name: "Updated Name",
      clickTolerance: 15,
      showClickTolerance: true,
      snapToFeatures: true,
      snapSublayer: 2,
    }),
  );
});

test("LayerPane clearing Click Tolerance leaves it an empty string (no coercion to 0)", async () => {
  render(<TestingComponent initialLayerProps={{ clickTolerance: 15 }} />);

  const clickToleranceInput = clicksTable().getByLabelText("value Input 1");
  expect(clickToleranceInput.value).toBe("15");

  fireEvent.change(clickToleranceInput, { target: { value: "" } });

  expect(await screen.findByTestId("layerProps")).toHaveTextContent(
    JSON.stringify({ clickTolerance: "" }),
  );
});

describe("LayerPane property tables", () => {
  test("a GeoJSON layer shows the three tables in order, each with its rows", async () => {
    render(<TestingComponent sourceType="GeoJSON" />);

    const headings = (await screen.findAllByRole("heading")).map(
      (heading) => heading.textContent,
    );
    expect(headings).toEqual([
      "Layer Properties",
      "Clicks & Snapping",
      "Zoom To Layer",
    ]);
    expect(rowNames("Layer Properties")).toEqual([
      "Opacity",
      "Min Resolution",
      "Max Resolution",
      "Min Zoom",
      "Max Zoom",
      "Render As Image",
      "Image Ratio",
    ]);
    expect(rowNames("Clicks & Snapping")).toEqual([
      "Min Zoom Query",
      "Click Tolerance",
      "Show Click Tolerance",
      "Snap To Features",
      "Snap Sublayer",
    ]);
    expect(rowNames("Zoom To Layer")).toEqual([
      "Zoom To Layer On Change",
      "Zoom Limit",
    ]);
  });

  test.each(["Annotations", "Linked Extents"])(
    "a %s layer shows no Clicks & Snapping table and only the Zoom Limit",
    async (sourceType) => {
      render(<TestingComponent sourceType={sourceType} />);

      expect(await screen.findByText("Opacity")).toBeInTheDocument();
      expect(rowNames("Layer Properties")).toEqual([
        "Opacity",
        "Min Resolution",
        "Max Resolution",
        "Min Zoom",
        "Max Zoom",
      ]);
      expect(queryRegion("Clicks & Snapping")).not.toBeInTheDocument();
      expect(screen.queryByText("Clicks & Snapping")).not.toBeInTheDocument();
      expect(rowNames("Zoom To Layer")).toEqual(["Zoom Limit"]);
    },
  );

  test("a hidden row does not shift which prop a row edits", async () => {
    render(<TestingComponent sourceType="Annotations" />);

    // The render rows are hidden, so Max Zoom is the table's last row.
    fireEvent.change(await layerTable().findByLabelText("value Input 4"), {
      target: { value: "12" },
    });

    expect(
      layerTable().queryByLabelText("value Input 5"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("layerProps")).toHaveTextContent(
      JSON.stringify({ maxZoom: "12" }),
    );
  });

  test("each table's rows edit that table's own props", async () => {
    render(<TestingComponent sourceType="GeoJSON" />);

    // The second row of each table.
    fireEvent.change(await clicksTable().findByLabelText("value Input 1"), {
      target: { value: "25" },
    });
    fireEvent.change(layerTable().getByLabelText("value Input 1"), {
      target: { value: "0.5" },
    });
    fireEvent.change(zoomTable().getByLabelText("value Input 1"), {
      target: { value: "13" },
    });

    expect(screen.getByTestId("layerProps")).toHaveTextContent(
      JSON.stringify({
        clickTolerance: "25",
        minResolution: "0.5",
        zoomLimit: "13",
      }),
    );
  });

  test("switching source type re-derives every table's rows at once", async () => {
    // Rows, placeholders and types must change together on the same render.
    const { rerender } = render(<TestingComponent sourceType="GeoJSON" />);
    expect(await screen.findByText("Click Tolerance")).toBeInTheDocument();

    rerender(<TestingComponent sourceType="Annotations" />);
    expect(screen.queryByText("Click Tolerance")).not.toBeInTheDocument();
    expect(queryRegion("Clicks & Snapping")).not.toBeInTheDocument();
    expect(screen.getByText("Max Zoom")).toBeInTheDocument();
    expect(rowNames("Zoom To Layer")).toEqual(["Zoom Limit"]);

    rerender(<TestingComponent sourceType="WMS" />);
    expect(queryRegion("Zoom To Layer")).not.toBeInTheDocument();
    expect(screen.getByText("Click Tolerance")).toBeInTheDocument();

    rerender(<TestingComponent sourceType="GeoJSON" />);
    expect(rowNames("Zoom To Layer")).toEqual([
      "Zoom To Layer On Change",
      "Zoom Limit",
    ]);
    expect(zoomTable().getByLabelText("value Input 1")).toHaveAttribute(
      "type",
      "number",
    );
  });
});

describe("LayerPane Zoom To Layer table", () => {
  const ON_CHANGE_ROW = "value Input 0";
  const LIMIT_ROW = "value Input 1";

  test.each([
    "GeoJSON",
    "KML",
    "Shapefile",
    "GeoPackage",
    "GeoParquet",
    "GeoTIFF",
    "Zarr",
    "Static Image",
  ])(
    "offers both rows on a %s layer, whose data the browser holds",
    async (type) => {
      render(<TestingComponent sourceType={type} />);
      expect(
        await screen.findByText("Zoom To Layer On Change"),
      ).toBeInTheDocument();
      expect(zoomTable().getByLabelText(ON_CHANGE_ROW)).toHaveAttribute(
        "type",
        "checkbox",
      );
      expect(zoomTable().getByLabelText(LIMIT_ROW)).toHaveAttribute(
        "type",
        "number",
      );
    },
  );

  test.each([
    // Drawn by the server one view at a time: the magnifier cannot fit them.
    "WMS",
    "ESRI Image and Map Service",
    // Always the whole world, so no limit ever applies.
    "Image Tile",
    "Vector Tile",
    "PMTiles Vector",
    "PMTiles Raster",
    // Loads a tile at a time, so a fit finds only what is in view.
    "ESRI Feature Service",
  ])("is not shown on a %s layer", async (type) => {
    render(<TestingComponent sourceType={type} />);
    expect(await screen.findByText("Image Ratio")).toBeInTheDocument();
    expect(queryRegion("Zoom To Layer")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Zoom To Layer On Change"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Zoom Limit")).not.toBeInTheDocument();
  });

  test("is not shown before a source is picked", async () => {
    render(<TestingComponent />);
    expect(await screen.findByText("Image Ratio")).toBeInTheDocument();
    expect(queryRegion("Zoom To Layer")).not.toBeInTheDocument();
  });

  test("offers both rows on a dynamic plugin layer whatever its plugin is called", async () => {
    const { rerender } = render(
      <TestingComponent sourceType="Stream Gauges" />,
    );
    expect(await screen.findByText("Image Ratio")).toBeInTheDocument();
    expect(queryRegion("Zoom To Layer")).not.toBeInTheDocument();

    rerender(<TestingComponent sourceType="Stream Gauges" isDynamicLayer />);
    expect(rowNames("Zoom To Layer")).toEqual([
      "Zoom To Layer On Change",
      "Zoom Limit",
    ]);
  });

  test("ticking On Change writes zoomToLayerOnChange: true", async () => {
    render(<TestingComponent isDynamicLayer />);

    const checkbox = await zoomTable().findByLabelText(ON_CHANGE_ROW);
    expect(checkbox.checked).toBe(false);
    fireEvent.click(checkbox);

    expect(screen.getByTestId("layerProps")).toHaveTextContent(
      JSON.stringify({ zoomToLayerOnChange: true }),
    );
    expect(zoomTable().getByLabelText(ON_CHANGE_ROW).checked).toBe(true);
  });

  test("shows a saved tick and a saved limit", async () => {
    render(
      <TestingComponent
        isDynamicLayer
        initialLayerProps={{ zoomToLayerOnChange: true, zoomLimit: 12 }}
      />,
    );

    expect((await zoomTable().findByLabelText(ON_CHANGE_ROW)).checked).toBe(
      true,
    );
    expect(zoomTable().getByLabelText(LIMIT_ROW).value).toBe("12");
  });

  test("typing a Zoom Limit writes it, and clearing it writes an empty value", async () => {
    render(<TestingComponent sourceType="GeoJSON" />);

    const limit = await zoomTable().findByLabelText(LIMIT_ROW);
    fireEvent.change(limit, { target: { value: "13" } });
    expect(screen.getByTestId("layerProps")).toHaveTextContent(
      JSON.stringify({ zoomLimit: "13" }),
    );

    // Left empty for the save's own cleanup to drop.
    fireEvent.change(zoomTable().getByLabelText(LIMIT_ROW), {
      target: { value: "" },
    });
    expect(screen.getByTestId("layerProps")).toHaveTextContent(
      JSON.stringify({ zoomLimit: "" }),
    );
  });

  test("the Zoom Limit explains itself on hover", async () => {
    render(<TestingComponent sourceType="GeoJSON" />);

    const limit = await zoomTable().findByLabelText(LIMIT_ROW);
    expect(limit).toHaveAttribute(
      "title",
      expect.stringContaining("The closest zoom level the map goes to"),
    );
    expect(limit.title).toContain("Zoom To Layer On Change");
    expect(limit.title).toContain("Min/Max Zoom and Min/Max Resolution");
  });

  test.each([
    ["hidden", false],
    ["shown", true],
  ])(
    "the other tables edit their own keys while it is %s",
    async (_, isDynamicLayer) => {
      render(<TestingComponent isDynamicLayer={isDynamicLayer} />);

      // Image Ratio is the last Layer Properties row either way.
      const imageRatioInput =
        await layerTable().findByLabelText("value Input 6");
      expect(imageRatioInput).toHaveAttribute("type", "number");
      fireEvent.change(imageRatioInput, { target: { value: "1.5" } });
      fireEvent.click(clicksTable().getByLabelText("value Input 3"));

      expect(screen.getByTestId("layerProps")).toHaveTextContent(
        JSON.stringify({ imageRatio: "1.5", snapToFeatures: true }),
      );
      expect(queryRegion("Zoom To Layer") !== null).toBe(isDynamicLayer);
    },
  );
});
