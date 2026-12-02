import Map from "ol/Map.js";
import ImageLayer from "ol/layer/Image.js";
import TileLayer from "ol/layer/Tile.js";
import VectorLayer from "ol/layer/Vector.js";
import LayerGroup from "ol/layer/Group.js";
import ImageArcGISRest from "ol/source/ImageArcGISRest.js";
import ImageWMS from "ol/source/ImageWMS.js";
import TileWMS from "ol/source/TileWMS.js";
import XYZ from "ol/source/XYZ.js";
import VectorSource from "ol/source/Vector.js";

import {
  REFRESH_PARAM,
  refreshServiceLayers,
} from "components/map/refreshServiceLayers";

const SERVICE = "https://example.com/arcgis/rest/services/radar/MapServer";

// jsdom has no ResizeObserver, which an OpenLayers Map constructs.
beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterAll(() => {
  delete global.ResizeObserver;
});

let now;
beforeEach(() => {
  now = 1000;
  jest.spyOn(Date, "now").mockImplementation(() => now);
});
afterEach(() => {
  jest.restoreAllMocks();
});

const mapOf = (...layers) => new Map({ layers });

it.each([
  [
    "an ESRI image service",
    () => new ImageLayer({ source: new ImageArcGISRest({ url: SERVICE }) }),
  ],
  [
    "a WMS image",
    () =>
      new ImageLayer({
        source: new ImageWMS({ url: SERVICE, params: { LAYERS: "radar" } }),
      }),
  ],
  [
    "a WMS tile layer",
    () =>
      new TileLayer({
        source: new TileWMS({ url: SERVICE, params: { LAYERS: "radar" } }),
      }),
  ],
])("gives %s a new request on each refresh", (_name, makeLayer) => {
  const layer = makeLayer();
  const map = mapOf(layer);

  refreshServiceLayers(map);
  const first = layer.getSource().getParams()[REFRESH_PARAM];
  now = 61000;
  refreshServiceLayers(map);

  expect(first).toBe(1000);
  expect(layer.getSource().getParams()[REFRESH_PARAM]).toBe(61000);
});

it("keeps the service's own params", () => {
  const source = new ImageWMS({ url: SERVICE, params: { LAYERS: "radar" } });

  refreshServiceLayers(mapOf(new ImageLayer({ source })));

  expect(source.getParams()).toEqual({
    LAYERS: "radar",
    [REFRESH_PARAM]: 1000,
  });
});

it.each([
  [
    "base map tiles",
    () =>
      new TileLayer({
        source: new XYZ({ url: "https://tiles.example.com/{z}/{x}/{y}.png" }),
      }),
  ],
  ["a vector layer", () => new VectorLayer({ source: new VectorSource() })],
])("leaves %s alone", (_name, makeLayer) => {
  const layer = makeLayer();
  const changed = jest.spyOn(layer.getSource(), "changed");

  refreshServiceLayers(mapOf(layer));

  expect(changed).not.toHaveBeenCalled();
});

it("reaches service layers inside a layer group", () => {
  const source = new ImageArcGISRest({ url: SERVICE });

  refreshServiceLayers(
    mapOf(new LayerGroup({ layers: [new ImageLayer({ source })] })),
  );

  expect(source.getParams()[REFRESH_PARAM]).toBe(1000);
});

it("does nothing before the map exists", () => {
  expect(() => refreshServiceLayers(null)).not.toThrow();
});
