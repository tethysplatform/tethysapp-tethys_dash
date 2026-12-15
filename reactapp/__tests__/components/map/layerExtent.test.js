import Feature from "ol/Feature";
import { Point } from "ol/geom";
import VectorLayer from "ol/layer/Vector";
import ImageLayer from "ol/layer/Image";
import TileLayer from "ol/layer/Tile";
import LayerGroup from "ol/layer/Group";
import VectorSource from "ol/source/Vector";
import ImageStatic from "ol/source/ImageStatic";
import ImageWMS from "ol/source/ImageWMS";
import ImageArcGISRest from "ol/source/ImageArcGISRest";
import GeoTIFFSource from "ol/source/GeoTIFF";
import XYZ from "ol/source/XYZ";
import View from "ol/View";
import Projection from "ol/proj/Projection";
import { containsCoordinate, getWidth } from "ol/extent";
import { fromLonLat, get as getProjection, transformExtent } from "ol/proj";
import {
  canZoomToLayer,
  getLayerExtent,
  zoomToLayer,
  ZOOM_TO_LAYER_MAX_ZOOM,
} from "components/map/layerExtent";
import { ensureProjection } from "components/map/projections";
import { MERCATOR_HALF_WORLD } from "components/map/utilities";
import { inView } from "ol/layer/Layer";

const mercator = getProjection("EPSG:3857");

// The current view a lazily loading vector source is asked to load for.
const frame = { extent: mercator.getExtent(), resolution: 1000 };

const vectorLayer = (coords, options = {}) =>
  new VectorLayer({
    ...options,
    source: new VectorSource({
      features: coords.map((c) => new Feature(new Point(c))),
    }),
  });

// A source that fetches its own features, as a GeoJSON URL or a Shapefile
// does: it loads only when asked, and reports back when it is done.
const lazySource = (coords, { fail = false } = {}) =>
  new VectorSource({
    loader(extent, resolution, projection, success, failure) {
      Promise.resolve().then(() => {
        if (fail) return failure();
        const features = coords.map((c) => new Feature(new Point(c)));
        this.addFeatures(features);
        success(features);
      });
    },
  });

// A layer whose source reports its georeferencing the way the Zarr loader's
// does, with a getView() of its own.
const rasterLayer = (getView) => ({
  getExtent: () => undefined,
  getSource: () => ({ getView }),
});

// A layer over a real GeoTIFF source, built without its constructor, which
// would fetch the file. Its getView() is inherited, as a real one's is, so
// only the GeoTIFF's own methods identify it.
const geotiffLayer = ({ state, view }) => {
  const proto = Object.create(GeoTIFFSource.prototype);
  proto.getState = () => state;
  proto.getView = () => view;
  const source = Object.create(proto);
  return { getExtent: () => undefined, getSource: () => source };
};

const expectExtentClose = (actual, expected) => {
  expect(actual).toHaveLength(4);
  actual.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 3));
};

describe("getLayerExtent", () => {
  test("no layer has no extent", async () => {
    expect(await getLayerExtent(undefined, mercator)).toBeNull();
  });

  test("a vector layer reports its features' extent", async () => {
    const layer = vectorLayer([
      [0, 0],
      [100, 200],
    ]);
    expect(await getLayerExtent(layer, mercator)).toEqual([0, 0, 100, 200]);
  });

  test("a vector layer with no features has no extent", async () => {
    expect(await getLayerExtent(vectorLayer([]), mercator, frame)).toBeNull();
  });

  test("a vector layer that has never been drawn loads its features first", async () => {
    // Hidden, so OpenLayers has never asked its source to load.
    const layer = new VectorLayer({
      source: lazySource([
        [30, 40],
        [60, 80],
      ]),
      visible: false,
    });
    expect(await getLayerExtent(layer, mercator, frame)).toEqual([
      30, 40, 60, 80,
    ]);
  });

  test("a vector layer whose features failed to load has no extent", async () => {
    const layer = new VectorLayer({
      source: lazySource([[30, 40]], { fail: true }),
      visible: false,
    });
    expect(await getLayerExtent(layer, mercator, frame)).toBeNull();
  });

  test("an authored layer extent wins over the source", async () => {
    const layer = vectorLayer([[0, 0]]);
    layer.setExtent([10, 10, 20, 20]);
    expect(await getLayerExtent(layer, mercator)).toEqual([10, 10, 20, 20]);
  });

  test("a raster's extent is moved into the view projection", async () => {
    const layer = rasterLayer(async () => ({
      extent: [-10, -5, 10, 5],
      projection: "EPSG:4326",
    }));
    expectExtentClose(
      await getLayerExtent(layer, mercator),
      transformExtent([-10, -5, 10, 5], "EPSG:4326", "EPSG:3857"),
    );
  });

  test("a global lon/lat raster is clipped to what Web Mercator can show", async () => {
    const layer = rasterLayer(async () => ({
      extent: [-180, -90, 180, 90],
      projection: getProjection("EPSG:4326"),
    }));
    const extent = await getLayerExtent(layer, mercator);
    expect(extent.every(Number.isFinite)).toBe(true);
    expectExtentClose(extent, mercator.getExtent());
  });

  test.each([
    // Los Angeles and Denver, a box around each.
    [
      "UTM zone 11N",
      "EPSG:32611",
      [370000, 3740000, 400000, 3780000],
      [-118.25, 34.05],
    ],
    [
      "Conus Albers",
      "EPSG:5070",
      [-800000, 1800000, -700000, 1900000],
      [-104.99, 39.74],
    ],
  ])(
    "a raster in %s lands where it is on a Web Mercator map",
    async (_, code, extent, lonLat) => {
      ensureProjection(code);
      const layer = rasterLayer(async () => ({ extent, projection: code }));
      const result = await getLayerExtent(layer, mercator);
      expect(containsCoordinate(result, fromLonLat(lonLat))).toBe(true);
      expect(getWidth(result)).toBeLessThan(500000);
    },
  );

  test("a raster whose view cannot be built has no extent", async () => {
    // OpenLayers rejects the view of a GeoTIFF whose files disagree on their
    // grid.
    const layer = rasterLayer(() => Promise.reject(new Error("mismatch")));
    expect(await getLayerExtent(layer, mercator)).toBeNull();
  });

  test("a GeoTIFF reports the extent from its file's header", async () => {
    const layer = geotiffLayer({
      state: "ready",
      view: Promise.resolve({
        extent: [-10, -5, 10, 5],
        projection: getProjection("EPSG:4326"),
      }),
    });
    expect(canZoomToLayer(layer)).toBe(true);
    expectExtentClose(
      await getLayerExtent(layer, mercator),
      transformExtent([-10, -5, 10, 5], "EPSG:4326", "EPSG:3857"),
    );
  });

  test("a GeoTIFF whose file failed to open has no extent, rather than waiting forever", async () => {
    // OpenLayers moves the source to "error" and never settles its view.
    const layer = geotiffLayer({ state: "error", view: new Promise(() => {}) });
    expect(canZoomToLayer(layer)).toBe(false);
    expect(await getLayerExtent(layer, mercator)).toBeNull();
  });

  test("a static image reports its image extent", async () => {
    const layer = new ImageLayer({
      source: new ImageStatic({
        url: "https://example.com/a.png",
        imageExtent: [1, 2, 3, 4],
        projection: "EPSG:3857",
      }),
    });
    expect(await getLayerExtent(layer, mercator)).toEqual([1, 2, 3, 4]);
  });

  test("a tile layer reports its tile grid's extent", async () => {
    const layer = new TileLayer({
      source: new XYZ({ url: "https://example.com/{z}/{x}/{y}.png" }),
    });
    expectExtentClose(
      await getLayerExtent(layer, mercator),
      mercator.getExtent(),
    );
  });

  test("a server-rendered image layer has no extent", async () => {
    const layer = new ImageLayer({
      source: new ImageWMS({ url: "https://example.com/wms", params: {} }),
    });
    expect(await getLayerExtent(layer, mercator)).toBeNull();
  });

  test("an ESRI image layer has no extent, rather than waiting forever", async () => {
    // Every OL source inherits a getView() that only GeoTIFF ever resolves;
    // awaiting it on this source hung the click with nothing happening.
    const layer = new ImageLayer({
      source: new ImageArcGISRest({ url: "https://example.com/MapServer" }),
    });
    expect(canZoomToLayer(layer)).toBe(false);
    expect(await getLayerExtent(layer, mercator)).toBeNull();
  });

  test("a raster wholly beyond Web Mercator's poles has no extent", async () => {
    const layer = rasterLayer(async () => ({
      extent: [-10, 86, 10, 89],
      projection: "EPSG:4326",
    }));
    expect(await getLayerExtent(layer, mercator)).toBeNull();
  });

  test("a view projection with no valid area of its own leaves the extent unclipped", async () => {
    // Web Mercator's code and transforms, but none of its bounds: past 85°
    // north stays where the transform puts it.
    const unbounded = new Projection({ code: "EPSG:3857", units: "m" });
    const layer = rasterLayer(async () => ({
      extent: [-10, 80, 10, 89],
      projection: "EPSG:4326",
    }));
    const extent = await getLayerExtent(layer, unbounded);
    expectExtentClose(
      extent,
      transformExtent([-10, 80, 10, 89], "EPSG:4326", "EPSG:3857", 8),
    );
    expect(extent[3]).toBeGreaterThan(mercator.getExtent()[3]);
  });

  test("a layer group whose members report nothing has no extent", async () => {
    const group = new LayerGroup({
      layers: [
        vectorLayer([]),
        new ImageLayer({
          source: new ImageWMS({ url: "https://example.com/wms", params: {} }),
        }),
      ],
    });
    expect(await getLayerExtent(group, mercator)).toBeNull();
  });

  test("a layer group reports the union of its members", async () => {
    const group = new LayerGroup({
      layers: [
        vectorLayer([[0, 0]]),
        vectorLayer([[50, -50]]),
        vectorLayer([]),
      ],
    });
    expect(await getLayerExtent(group, mercator)).toEqual([0, -50, 50, 0]);
  });
});

describe("canZoomToLayer", () => {
  test("offers vector, raster and static image layers", () => {
    expect(canZoomToLayer(vectorLayer([]))).toBe(true);
    expect(canZoomToLayer(rasterLayer(jest.fn()))).toBe(true);
    expect(
      canZoomToLayer(
        new ImageLayer({
          source: new ImageStatic({
            url: "https://example.com/a.png",
            imageExtent: [1, 2, 3, 4],
          }),
        }),
      ),
    ).toBe(true);
  });

  test("offers a layer with an extent of its own, whatever its source", () => {
    const layer = new ImageLayer({
      extent: [0, 0, 10, 10],
      source: new ImageWMS({ url: "https://example.com/wms", params: {} }),
    });
    expect(canZoomToLayer(layer)).toBe(true);
  });

  test("offers a layer group when any of its members can be zoomed to", () => {
    const wmsLayer = () =>
      new ImageLayer({
        source: new ImageWMS({ url: "https://example.com/wms", params: {} }),
      });
    expect(
      canZoomToLayer(
        new LayerGroup({ layers: [wmsLayer(), vectorLayer([[0, 0]])] }),
      ),
    ).toBe(true);
    expect(
      canZoomToLayer(new LayerGroup({ layers: [wmsLayer(), wmsLayer()] })),
    ).toBe(false);
  });

  test("declines layers with no way to report an extent", () => {
    expect(canZoomToLayer(undefined)).toBe(false);
    // A runtime raster between fetches is taken down to a null source.
    expect(canZoomToLayer({ getSource: () => null })).toBe(false);
    expect(
      canZoomToLayer(
        new ImageLayer({
          source: new ImageWMS({ url: "https://example.com/wms", params: {} }),
        }),
      ),
    ).toBe(false);
    // A bare object, as older callers mock layers.
    expect(canZoomToLayer({ get: () => "x" })).toBe(false);
  });
});

describe("zoomToLayer", () => {
  const makeMap = (view, size = [400, 300]) => ({
    getView: () => view,
    getSize: () => size,
  });

  test("fits the view to the layer, capped for a lone point", async () => {
    const view = new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    });
    const fit = jest.spyOn(view, "fit");
    const moved = await zoomToLayer(makeMap(view), vectorLayer([[5, 5]]));
    expect(moved).toBe(true);
    expect(fit).toHaveBeenCalledWith(
      [5, 5, 5, 5],
      expect.objectContaining({
        size: [400, 300],
        maxZoom: ZOOM_TO_LAYER_MAX_ZOOM,
        padding: [24, 24, 24, 24],
      }),
    );
  });

  test("loads a hidden layer's features, then fits to them", async () => {
    const view = new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    });
    const fit = jest.spyOn(view, "fit");
    const layer = new VectorLayer({
      source: lazySource([
        [1000, 2000],
        [3000, 4000],
      ]),
      visible: false,
    });
    expect(await zoomToLayer(makeMap(view), layer)).toBe(true);
    expect(fit).toHaveBeenCalledWith(
      [1000, 2000, 3000, 4000],
      expect.anything(),
    );
  });

  test("narrows the margin on a map too small for it", async () => {
    const view = new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    });
    const fit = jest.spyOn(view, "fit");
    await zoomToLayer(makeMap(view, [60, 200]), vectorLayer([[5, 5]]));
    expect(fit).toHaveBeenCalledWith(
      [5, 5, 5, 5],
      expect.objectContaining({ padding: [15, 15, 15, 15] }),
    );
  });

  test("does nothing when the layer has no extent", async () => {
    const view = new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    });
    const fit = jest.spyOn(view, "fit");
    expect(await zoomToLayer(makeMap(view), vectorLayer([]))).toBe(false);
    expect(fit).not.toHaveBeenCalled();
  });

  test("does nothing without a map or a view", async () => {
    const layer = vectorLayer([[1, 1]]);
    expect(await zoomToLayer(undefined, layer)).toBe(false);
    expect(await zoomToLayer({ getView: () => undefined }, layer)).toBe(false);
  });

  test("does nothing before the map is sized", async () => {
    const view = new View({ projection: "EPSG:3857" });
    const fit = jest.spyOn(view, "fit");
    expect(
      await zoomToLayer(makeMap(view, [0, 0]), vectorLayer([[1, 1]])),
    ).toBe(false);
    expect(fit).not.toHaveBeenCalled();
  });

  test("gives up when the view is replaced again during the re-read", async () => {
    // Every read finds a newer view, so no extent is ever read against the
    // view it would be fitted to.
    const fit = jest.spyOn(View.prototype, "fit");
    const map = {
      getView: () =>
        new View({ projection: "EPSG:3857", center: [0, 0], zoom: 2 }),
      getSize: () => [400, 300],
    };
    const layer = rasterLayer(async () => ({
      extent: [-10, -5, 10, 5],
      projection: "EPSG:4326",
    }));

    expect(await zoomToLayer(map, layer)).toBe(false);
    expect(fit).not.toHaveBeenCalled();
    fit.mockRestore();
  });

  test("re-reads the extent when the view is replaced mid-read", async () => {
    // A new saved extent calls setView while a raster's header is still
    // arriving; that extent was read against the old view.
    const oldView = new View({
      projection: "EPSG:3857",
      center: [0, 0],
      zoom: 2,
    });
    const newView = new View({
      projection: "EPSG:4326",
      center: [0, 0],
      zoom: 2,
    });
    const map = { getView: jest.fn(), getSize: () => [400, 300] };
    map.getView
      .mockReturnValueOnce(oldView) // read before the header arrives
      .mockReturnValue(newView); // ...and the view has changed since
    const fitOld = jest.spyOn(oldView, "fit");
    const fitNew = jest.spyOn(newView, "fit");
    const layer = rasterLayer(async () => ({
      extent: [-10, -5, 10, 5],
      projection: "EPSG:4326",
    }));

    expect(await zoomToLayer(map, layer)).toBe(true);
    expect(fitOld).not.toHaveBeenCalled();
    expect(fitNew).toHaveBeenCalledWith([-10, -5, 10, 5], expect.anything());
  });

  describe("Zoom Limit and the layer's visible range", () => {
    // Fit and animate without their 250 ms, so a test can read where the view
    // lands. Both remain spies on the real methods.
    const landImmediately = (view) => ({
      fit: jest
        .spyOn(view, "fit")
        .mockImplementation((extent, options) =>
          View.prototype.fit.call(view, extent, { ...options, duration: 0 }),
        ),
      animate: jest
        .spyOn(view, "animate")
        .mockImplementation((options) =>
          View.prototype.animate.call(view, { ...options, duration: 0 }),
        ),
    });
    const newView = (options = {}) =>
      new View({
        projection: "EPSG:3857",
        center: [0, 0],
        zoom: 2,
        ...options,
      });
    // Whether OpenLayers draws the layer where the view landed.
    const drawnAt = (layer, view) =>
      inView(layer.getLayerState(), {
        resolution: view.getResolution(),
        zoom: view.getZoom(),
      });
    // Fits at about zoom 3.8 on the 400x300 test map.
    const wide = [
      [-2e6, -1e6],
      [2e6, 1e6],
    ];

    test("a lone point stops at its Zoom Limit", async () => {
      const view = newView();
      const { fit } = landImmediately(view);
      await zoomToLayer(
        makeMap(view),
        vectorLayer([[5, 5]], { zoomLimit: 13 }),
      );
      expect(fit).toHaveBeenCalledWith(
        [5, 5, 5, 5],
        expect.objectContaining({ maxZoom: 13 }),
      );
      expect(view.getZoom()).toBeCloseTo(13, 6);
    });

    test("a layer that fits further out still fits its whole extent", async () => {
      const view = newView();
      const { fit } = landImmediately(view);
      await zoomToLayer(makeMap(view), vectorLayer(wide, { zoomLimit: 13 }));
      expect(fit).toHaveBeenCalledWith(
        [-2e6, -1e6, 2e6, 1e6],
        expect.objectContaining({ maxZoom: 13 }),
      );
      expect(view.getZoom()).toBeLessThan(4);
    });

    test("a limit saved as text the build left unconverted still applies", async () => {
      const view = newView();
      const fit = jest.spyOn(view, "fit");
      // A stand-in for a layer whose props never went through the build.
      const layer = vectorLayer([[5, 5]]);
      layer.set("zoomLimit", "13.0");
      await zoomToLayer(makeMap(view), layer);
      expect(fit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ maxZoom: 13 }),
      );
    });

    test("a limit past the view's own maximum stops at the view's", async () => {
      const view = newView({ maxZoom: 18 });
      const fit = jest.spyOn(view, "fit");
      await zoomToLayer(
        makeMap(view),
        vectorLayer([[5, 5]], { zoomLimit: 20 }),
      );
      expect(fit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ maxZoom: 18 }),
      );
    });

    test("the layer's Max Zoom wins over a closer Zoom Limit", async () => {
      const view = newView();
      landImmediately(view);
      const layer = vectorLayer([[5, 5]], { maxZoom: 12, zoomLimit: 14 });
      await zoomToLayer(makeMap(view), layer);
      expect(view.getZoom()).toBeLessThanOrEqual(12);
      expect(view.getZoom()).toBeCloseTo(12, 5);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a fractional Max Zoom does not hide the layer it was fitted to", async () => {
      // Fitted straight to 14.5, OpenLayers lands at 14.500000000000002.
      const view = newView();
      landImmediately(view);
      const layer = vectorLayer([[5, 5]], { maxZoom: 14.5 });
      await zoomToLayer(makeMap(view), layer);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a Min Resolution stops the zoom where the layer is still drawn", async () => {
      const view = newView();
      landImmediately(view);
      const layer = vectorLayer([[5, 5]], { minResolution: 10 });
      await zoomToLayer(makeMap(view), layer);
      expect(view.getResolution()).toBeGreaterThanOrEqual(10);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a Min Zoom past the fit zooms in where the map already is", async () => {
      const view = newView({ center: [500000, 200000] });
      const { fit, animate } = landImmediately(view);
      const layer = vectorLayer(wide, { minZoom: 10 });
      await zoomToLayer(makeMap(view), layer);
      expect(fit).not.toHaveBeenCalled();
      expect(animate).toHaveBeenCalledWith(
        expect.objectContaining({ center: [500000, 200000] }),
      );
      expect(view.getZoom()).toBeGreaterThan(10);
      expect(view.getZoom()).toBeCloseTo(10, 5);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a Min Zoom past the fit centres on the layer when the map is elsewhere", async () => {
      const view = newView({ center: [8e6, 8e6] });
      const { animate } = landImmediately(view);
      const layer = vectorLayer(wide, { minZoom: 10 });
      await zoomToLayer(makeMap(view), layer);
      expect(animate).toHaveBeenCalledWith(
        expect.objectContaining({ center: [0, 0] }),
      );
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a map panned a world east zooms in place, not a world back", async () => {
      const east = [500000 + 2 * MERCATOR_HALF_WORLD, 200000];
      const view = newView({ center: east });
      const { animate } = landImmediately(view);
      await zoomToLayer(makeMap(view), vectorLayer(wide, { minZoom: 10 }));
      expect(animate).toHaveBeenCalledWith(
        expect.objectContaining({ center: east }),
      );
    });

    test("a Max Resolution past the fit zooms in to where the layer is drawn", async () => {
      const view = newView();
      const { animate } = landImmediately(view);
      const layer = vectorLayer(wide, { maxResolution: 1000 });
      await zoomToLayer(makeMap(view), layer);
      expect(animate).toHaveBeenCalled();
      expect(view.getResolution()).toBeLessThan(1000);
      expect(view.getResolution()).toBeCloseTo(1000, 1);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("the layer's Min Zoom wins over a further-out Zoom Limit", async () => {
      const view = newView();
      const { fit } = landImmediately(view);
      const layer = vectorLayer([[5, 5]], { zoomLimit: 8, minZoom: 10 });
      await zoomToLayer(makeMap(view), layer);
      expect(fit).toHaveBeenCalled();
      expect(view.getZoom()).toBeGreaterThan(10);
      expect(view.getZoom()).toBeCloseTo(10, 5);
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a visible range with nothing in it is ignored", async () => {
      // Drawn above 14 and at or below 10: never drawn, so it cannot steer.
      const view = newView();
      const fit = jest.spyOn(view, "fit");
      const animate = jest.spyOn(view, "animate");
      await zoomToLayer(
        makeMap(view),
        vectorLayer([[5, 5]], { minZoom: 14, maxZoom: 10 }),
      );
      expect(fit).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ maxZoom: ZOOM_TO_LAYER_MAX_ZOOM }),
      );
      expect(animate).not.toHaveBeenCalled();
    });

    test("a rotated map is judged at the zoom it really fits at", async () => {
      // Turned 45 degrees, `wide` fits at about 3.2 instead of 3.8. A Min Zoom
      // between the two needs the zoom-in; judged unrotated, the fit would
      // land at 3.2 and hide the layer.
      const view = newView({ rotation: Math.PI / 4 });
      const { animate } = landImmediately(view);
      const layer = vectorLayer(wide, { minZoom: 3.5 });
      await zoomToLayer(makeMap(view), layer);
      expect(animate).toHaveBeenCalled();
      expect(drawnAt(layer, view)).toBe(true);
    });

    test("a rotated map that already fits inside the range just fits", async () => {
      const view = newView({ rotation: Math.PI / 4 });
      const { fit, animate } = landImmediately(view);
      const layer = vectorLayer(wide, { minZoom: 3 });
      await zoomToLayer(makeMap(view), layer);
      expect(fit).toHaveBeenCalled();
      expect(animate).not.toHaveBeenCalled();
      expect(drawnAt(layer, view)).toBe(true);
    });
  });

  test("does not fit once the caller says the fit is no longer wanted", async () => {
    const view = new View({ projection: "EPSG:3857", center: [0, 0], zoom: 2 });
    const fit = jest.spyOn(view, "fit");
    let headerArrives;
    const layer = rasterLayer(
      () =>
        new Promise((resolve) => {
          headerArrives = () =>
            resolve({ extent: [-10, -5, 10, 5], projection: "EPSG:4326" });
        }),
    );
    let current = true;
    const zooming = zoomToLayer(makeMap(view), layer, {
      isCurrent: () => current,
    });

    // Something newer replaced the layer while its header was on its way.
    current = false;
    headerArrives();

    expect(await zooming).toBe(false);
    expect(fit).not.toHaveBeenCalled();
  });
});
