import { unByKey } from "ol/Observable";
import { wrapX } from "ol/coordinate";
import {
  containsCoordinate,
  createEmpty,
  extend,
  getCenter,
  getIntersection,
  isEmpty,
} from "ol/extent";
import { get as getProjection, transformExtent } from "ol/proj";
import { coerceOptionalNumber } from "components/map/utilities";

// How far "zoom to layer" goes in when the layer sets no Zoom Limit of its own.
// A single point, or a layer of one tiny feature, has an extent with no area,
// and fitting that unbounded lands on the view's deepest zoom -- a blank tile
// with the point somewhere in it. 16 is the deepest the ESRI Canvas basemaps
// (Light/Dark Gray) have tiles for; the basemap's own source cannot say so,
// since its generic tile grid claims 42 levels, and past 16 those basemaps draw
// only "Map data not yet available".
export const ZOOM_TO_LAYER_MAX_ZOOM = 16;

// Pixels left clear around the fitted extent, so features on the edge of the
// layer are not drawn under the map's border or its floating controls.
export const ZOOM_TO_LAYER_PADDING = 24;

const ZOOM_TO_LAYER_DURATION = 250;

// How far inside each of the layer's own zoom bounds a zoom to it lands.
// OpenLayers recomputes the zoom from a resolution, so a fit to a Max Zoom of
// 14.5 lands at 14.500000000000002, where a layer drawn up to 14.5 is hidden.
// A millionth of a zoom level is far above that drift and too small to see.
const VISIBLE_ZOOM_MARGIN = 1e-6;

const isGroup = (layer) => typeof layer?.getLayers === "function";

// Every OpenLayers source inherits a `getView()` whose promise only a subclass
// ever resolves -- in OL itself only GeoTIFF does -- so on a tile or image
// source it never settles, and awaiting it hangs the click. Trust it only from
// a GeoTIFF (recognised by a method only it has, since the class is loaded
// lazily) or from the Zarr loader, which sets its own on the instance.
const reportsView = (source) =>
  typeof source.determineTransformMatrix === "function" ||
  Object.prototype.hasOwnProperty.call(source, "getView");

// A GeoTIFF that cannot open its file says so only through its state: it never
// rejects its view promise, so awaiting that on a failed file hangs too.
const failedToOpen = (source) => source.getState?.() === "error";

/**
 * Whether a layer has any way of reporting where it is. Checked synchronously
 * so the panel can disable the button rather than offer one that does nothing:
 * an image WMS or ArcGIS layer is drawn from a server that is asked for one
 * viewport at a time, so the browser never learns its extent.
 *
 * Duck-typed rather than `instanceof`, because layer and source classes are
 * loaded lazily through moduleMap.
 */
export function canZoomToLayer(layer) {
  if (!layer) return false;
  if (isGroup(layer)) {
    return layer.getLayers().getArray().some(canZoomToLayer);
  }
  if (layer.getExtent?.()) return true;
  const source = layer.getSource?.();
  if (!source || failedToOpen(source)) return false;
  return (
    reportsView(source) ||
    typeof source.getImageExtent === "function" ||
    typeof source.getFeatures === "function" ||
    !!source.getTileGrid?.()?.getExtent?.()
  );
}

// An extent in the source's projection, moved into the view's and cut to the
// part the view projection can express -- a global EPSG:4326 raster reaches
// far past Web Mercator's poles. The cut is made in view coordinates, where
// that valid area is defined. Carried the other way, into a projected source
// CRS such as UTM or Albers, Web Mercator's world is four corners on the
// antimeridian, which land on a sliver no real raster overlaps.
function toViewProjection(extent, sourceProjection, viewProjection) {
  if (!extent || isEmpty(extent)) return null;
  const from = sourceProjection ? getProjection(sourceProjection) : null;
  let result = extent;
  if (from && from.getCode() !== viewProjection.getCode()) {
    // Points along each edge as well as the corners: a projected CRS's
    // straight edge is a curve in another, and can bow past its corners.
    result = transformExtent(extent, from, viewProjection, 8);
    const viewValid = viewProjection.getExtent?.();
    if (viewValid) result = getIntersection(result, viewValid);
  }
  return result.every(Number.isFinite) && !isEmpty(result) ? result : null;
}

// A vector source that fetches its own features -- a GeoJSON or KML URL, a
// Shapefile, an ESRI Feature Service -- does so only when its layer is drawn,
// and a layer that is hidden or outside its zoom range never is. Ask it for
// what drawing it in the current view would load, which is nothing for one
// that already holds that or was given its features outright, and wait for
// the load to end. A tiled ESRI service loads the view a tile at a time, so
// it is fitted to the first tile that arrives.
async function loadAsIfDrawn(source, frame, projection) {
  source.loadFeatures?.(frame.extent, frame.resolution, projection);
  // OpenLayers keeps `loading` only for a loader that reports back when it
  // finishes; any other cannot be waited on.
  if (!source.loading) return;
  await new Promise((resolve) => {
    const keys = source.once(["featuresloadend", "featuresloaderror"], () => {
      unByKey(keys);
      resolve();
    });
  });
}

/**
 * Where a layer is, as an extent in the map's view projection, or null when
 * the layer cannot say -- a vector layer holding no features, a raster whose
 * file failed to open, or a server-rendered image layer.
 *
 * Async because a GeoTIFF reads its georeferencing from the file's header, and
 * only reports it once that has arrived (Zarr sources expose the same
 * `getView()` shim), and because a vector layer that has never been drawn may
 * first have to load its features. `frame` is the view's current
 * `{extent, resolution}`, which that load is for; without it, a vector layer
 * reports only what it already holds.
 */
export async function getLayerExtent(layer, viewProjection, frame) {
  if (!layer) return null;

  if (isGroup(layer)) {
    const extents = await Promise.all(
      layer
        .getLayers()
        .getArray()
        .map((child) => getLayerExtent(child, viewProjection, frame)),
    );
    const union = extents
      .filter(Boolean)
      .reduce((acc, e) => extend(acc, e), createEmpty());
    return isEmpty(union) ? null : union;
  }

  // An authored layer extent is already in view coordinates, and is the
  // narrowest thing the layer can draw into.
  const layerExtent = layer.getExtent?.();
  if (layerExtent) return toViewProjection(layerExtent, null, viewProjection);

  const source = layer.getSource?.();
  if (!source || failedToOpen(source)) return null;

  if (reportsView(source)) {
    try {
      const { extent, projection } = await source.getView();
      return toViewProjection(extent, projection, viewProjection);
    } catch {
      return null;
    }
  }

  if (typeof source.getImageExtent === "function") {
    return toViewProjection(
      source.getImageExtent(),
      source.getProjection?.(),
      viewProjection,
    );
  }

  // Vector features are parsed into the view projection as they load.
  if (typeof source.getFeatures === "function") {
    if (frame) await loadAsIfDrawn(source, frame, viewProjection);
    return toViewProjection(source.getExtent(), null, viewProjection);
  }

  const tileGridExtent = source.getTileGrid?.()?.getExtent?.();
  if (tileGridExtent) {
    return toViewProjection(
      tileGridExtent,
      source.getProjection?.(),
      viewProjection,
    );
  }

  return null;
}

// The zooms at which a layer is drawn, as [low, high], each bound moved inward
// by the margin. OpenLayers draws a layer at a zoom above its Min Zoom and at
// or below its Max Zoom, at a resolution below its Max Resolution and at or
// above its Min Resolution. Read with optional calls and converted, because a
// layer can be a stand-in without the getters, or carry the text the editor
// saved; OpenLayers' infinite defaults convert to no bound. A range with
// nothing in it is ignored, because no zoom shows that layer.
function visibleZoomRange(layer, view) {
  const zoomFor = (resolution) =>
    resolution > 0 ? view.getZoomForResolution(resolution) : undefined;
  const minZoom = coerceOptionalNumber(layer.getMinZoom?.());
  const maxZoom = coerceOptionalNumber(layer.getMaxZoom?.());
  const minResolution = coerceOptionalNumber(layer.getMinResolution?.());
  const maxResolution = coerceOptionalNumber(layer.getMaxResolution?.());
  const low =
    Math.max(minZoom ?? -Infinity, zoomFor(maxResolution) ?? -Infinity) +
    VISIBLE_ZOOM_MARGIN;
  const high =
    Math.min(maxZoom ?? Infinity, zoomFor(minResolution) ?? Infinity) -
    VISIBLE_ZOOM_MARGIN;
  return low > high ? [-Infinity, Infinity] : [low, high];
}

// The zoom at which `view.fit` shows the whole extent, worked out as it does:
// the extent's corners turned into the view's rotation, fitted to the size less
// the padding, and the coarser of the two axes' resolutions. An extent with no
// area, a single point, fits at any zoom.
function fittedZoom(view, extent, size, pad) {
  const rotation = view.getRotation?.() ?? 0;
  const cos = Math.cos(rotation);
  const sin = Math.sin(-rotation);
  const corners = [
    [extent[0], extent[1]],
    [extent[0], extent[3]],
    [extent[2], extent[1]],
    [extent[2], extent[3]],
  ];
  const xs = corners.map(([x, y]) => x * cos - y * sin);
  const ys = corners.map(([x, y]) => x * sin + y * cos);
  const resolution = Math.max(
    (Math.max(...xs) - Math.min(...xs)) / (size[0] - 2 * pad),
    (Math.max(...ys) - Math.min(...ys)) / (size[1] - 2 * pad),
  );
  return resolution > 0 ? view.getZoomForResolution(resolution) : Infinity;
}

// Where the map centres when the layer's own Min Zoom or Max Resolution makes
// it zoom closer than the layer fits, leaving part of the layer off-screen.
// When the view's centre is already within the layer's extent it zooms in
// where it is, so it keeps what the user was looking at, and otherwise it
// centres on the extent. The check also tries the centre moved into the first
// world, for a map panned across the date line, but the centre kept is the
// view's own, so the map does not slide a world sideways. The view has a
// centre: `zoomToLayer` has already asked it for its extent, which needs one.
function zoomInCenter(view, extent) {
  const center = view.getCenter();
  const inFirstWorld = wrapX([...center], view.getProjection());
  return containsCoordinate(extent, center) ||
    containsCoordinate(extent, inFirstWorld)
    ? center
    : getCenter(extent);
}

/**
 * Fit a map's view to a layer. Resolves to whether it moved: false when the
 * layer has no extent to fit to, the map has not been sized yet, or
 * `isCurrent` says the fit is no longer wanted.
 *
 * The fit goes no closer than the layer's `zoomLimit` (ZOOM_TO_LAYER_MAX_ZOOM
 * when it sets none) or the view's own maximum, and then into the range of
 * zooms the layer is drawn at, which wins over the limit. Both are read off
 * the layer, so every caller gets them.
 *
 * `isCurrent` is asked once the layer's extent has arrived, which can take as
 * long as reading its features or a raster's header. A caller fitting a layer
 * that something newer may replace in that time passes it, so the older fit
 * never lands over the newer one.
 */
export async function zoomToLayer(
  map,
  layer,
  { isCurrent = () => true, retried = false } = {},
) {
  const view = map?.getView?.();
  if (!view) return false;
  const size = map.getSize?.();
  if (!size || !(size[0] > 0) || !(size[1] > 0)) return false;

  const extent = await getLayerExtent(layer, view.getProjection(), {
    extent: view.calculateExtent(size),
    resolution: view.getResolution(),
  });
  if (!extent || !isCurrent()) return false;
  // A new saved extent replaces the view outright, and can do so while a
  // GeoTIFF header is still arriving above; the extent was read against the
  // old view, so read it again against the new one.
  if (map.getView() !== view) {
    return retried
      ? false
      : zoomToLayer(map, layer, { isCurrent, retried: true });
  }

  // The padding is per side, so on a map narrower than twice of it the fit
  // would have nothing left to fit into.
  const pad = Math.min(
    ZOOM_TO_LAYER_PADDING,
    Math.floor(Math.min(size[0], size[1]) / 4),
  );
  const fit = (maxZoom) =>
    view.fit(extent, {
      size,
      padding: [pad, pad, pad, pad],
      maxZoom,
      duration: ZOOM_TO_LAYER_DURATION,
    });

  const ceiling = Math.min(
    view.getMaxZoom(),
    coerceOptionalNumber(layer.get?.("zoomLimit")) ?? ZOOM_TO_LAYER_MAX_ZOOM,
  );
  const [low, high] = visibleZoomRange(layer, view);

  // Nothing can make the map go closer than the fit, so a lower cap is all
  // the layer's range asks for.
  if (low === -Infinity) {
    fit(Math.min(ceiling, high));
    return true;
  }

  const fitted = fittedZoom(view, extent, size, pad);
  const target = Math.min(Math.max(Math.min(fitted, ceiling), low), high);
  if (target <= fitted) {
    fit(target);
  } else {
    view.animate({
      zoom: target,
      center: zoomInCenter(view, extent),
      duration: ZOOM_TO_LAYER_DURATION,
    });
  }
  return true;
}
