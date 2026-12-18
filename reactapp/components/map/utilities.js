import PropTypes from "prop-types";
import { convertXML } from "simple-xml-to-json";
import { transform } from "ol/proj";
import Feature from "ol/Feature";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import {
  Circle as CircleGeometry,
  LineString,
  MultiPolygon,
  Polygon,
  Point,
} from "ol/geom";
import { createEmpty, extend, getCenter } from "ol/extent";
import { Stroke, Style, Circle } from "ol/style";
import Icon from "ol/style/Icon";
import { toGeometry } from "ol/render/Feature";
import GeoJSONFormat from "ol/format/GeoJSON";
import appAPI from "services/api/app";
import { downloadLayerFile } from "components/map/layerFileCache";
import JSON5 from "json5";
import { PMTiles } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import Protobuf from "pbf";
import {
  ANNOTATION_SOURCE_TYPE,
  DECORATION_LAYER_KEY,
  LINKED_EXTENT_SOURCE_TYPE,
} from "components/map/decorationTypes";
import {
  HIGHLIGHT_STROKE_COLOR,
  MAP_SELECTION_LABELS,
  MARKER_PIN_COLOR,
} from "components/map/mapSelection";

// Source types whose features live in a client-side OL VectorSource (vs
// server-rendered services queried remotely).
// Source types whose features live in a client-side vector source, so a click or
// a snap can read them straight off the map rather than querying a service.
// A type missing from here does not error -- the snap path falls through to the
// feature-service query, which returns nothing -- so the failure is silent.
export const CLIENT_VECTOR_SOURCE_TYPES = [
  "GeoJSON",
  "ESRI Feature Service",
  "GeoPackage",
  "Shapefile",
  "GeoParquet",
];

// Source types whose query result is a pixel readout rather than a feature. Used
// both by the ramp/nodata paths here and by proximity ranking (components/map/
// ranking.js), which ranks them behind anything carrying real geometry since
// their coordinates are the click itself.
export const RASTER_SOURCE_TYPES = ["GeoTIFF", "Zarr"];

// Layer types whose features are drawn client-side from a vector source.
//
// In OpenLayers, VectorImageLayer is a sibling of VectorLayer rather than a
// subclass, so nothing keying on the class catches both -- and the layer
// preservation branches key on this config type string anyway. A vector type
// missing from this list falls through to the non-vector branch, where a
// runtime plugin layer loses its identity match and gets rebuilt on every
// reconcile instead of having its features swapped in place.
export const VECTOR_LAYER_TYPES = ["VectorLayer", "VectorImageLayer"];

export function isVectorLayerType(type) {
  return VECTOR_LAYER_TYPES.includes(type);
}

// Coerce an optional numeric layer prop: GUI inputs emit strings, so accept
// any numeric value but treat null/undefined/blank/non-numeric as unset.
export function coerceOptionalNumber(value) {
  if (value === null || value === undefined) return undefined;
  const str = String(value).trim();
  if (str === "") return undefined;
  const num = Number(str);
  return Number.isFinite(num) ? num : undefined;
}

// The numeric layer props OpenLayers has setters for, each with the setter and
// OpenLayers' own default. A prop cleared in the editor resets to that default:
// `undefined` is not one, and a Max Zoom of undefined hides the layer at every
// zoom.
const OL_NUMERIC_LAYER_PROPS = [
  ["opacity", "setOpacity", 1],
  ["minResolution", "setMinResolution", 0],
  ["maxResolution", "setMaxResolution", Infinity],
  ["minZoom", "setMinZoom", -Infinity],
  ["maxZoom", "setMaxZoom", Infinity],
];

// Every layer prop that has to reach the layer as a number. The editor saves
// number rows as text, and the build's own conversion keeps a string such as
// "0.80" or "14.0" as text, because it converts only values that print back
// the same. OpenLayers refuses to build a layer whose opacity is not a number,
// and `zoomToLayer` reads `zoomLimit` off the layer.
const NUMERIC_LAYER_PROP_KEYS = [
  ...OL_NUMERIC_LAYER_PROPS.map(([key]) => key),
  "zoomLimit",
];

// A copy of a layer's props with its numeric props converted. One that does
// not parse is left out, so the layer gets OpenLayers' default for it.
export function coerceNumericLayerProps(props) {
  const result = { ...props };
  for (const key of NUMERIC_LAYER_PROP_KEYS) {
    if (!(key in result)) continue;
    const value = coerceOptionalNumber(result[key]);
    if (value === undefined) delete result[key];
    else result[key] = value;
  }
  return result;
}

// Same contract for boolean layer props: GUI inputs emit strings, and the
// string "false" is truthy, so a plain `?? false` on a text field is wrong.
export function coerceOptionalBoolean(value) {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "boolean") return value;
  const str = String(value).trim().toLowerCase();
  if (str === "") return undefined;
  if (["true", "1", "yes"].includes(str)) return true;
  if (["false", "0", "no"].includes(str)) return false;
  return undefined;
}

// The source argument registry. Each argument carries a `placeholder` -- the
// property walker in SourcePane treats an argument object without one as a
// nested parameter group, so anything added alongside must sit next to a
// placeholder or the argument stops rendering as a field at all.
//
// An argument whose valid values only exist inside the data (a Zarr array, a
// GeoPackage table, a GeoParquet column) also carries `discover`. That is inert
// data on purpose: a route identifier, the sibling arguments its key depends
// on, and the separator a multi-valued argument joins with. The functions that
// actually read those routes live with the discovery hook, because the
// GeoPackage/GeoParquet/Zarr readers import this module -- putting a fetcher
// here would close that loop and drag the SQLite/wasm chain into every module
// that imports the registry. `type` says how the row renders ("select" for one
// value, "multiselect" for several), matching the per-row `types` channel the
// walker already forwards.
export const sourcePropertiesOptions = {
  "ESRI Image and Map Service": {
    required: {
      url: {
        placeholder: "ArcGIS Rest service URL",
      },
    },
    optional: {
      crossOrigin: {
        type: "checkbox",
        placeholder:
          "Force CORS on this layer's requests so it can be captured in the dashboard thumbnail. Normally detected automatically, so leave this unchecked unless the layer still renders blank in thumbnails. Only enable if the server sends Access-Control-Allow-Origin - if it does not, the layer will fail to load entirely.",
      },
      attributions: {
        placeholder: "Attributions",
      },
      params: {
        LAYERS: {
          placeholder: "[show|hide|include|exclude]:layerId1,layerId2",
        },
        TIME: {
          placeholder: "<startTime>, <endTime> or <timeInstant>",
        },
        LAYERDEFS: {
          placeholder: "Allows you to filter the features of individual layers",
        },
        mosaicRule: {
          placeholder: "Specifies how image service should handle mosaics",
        },
      },
      projection: {
        placeholder: "EPSG:<Code>",
      },
    },
  },
  WMS: {
    required: {
      url: {
        placeholder: "WMS service URL",
      },
      params: {
        LAYERS: {
          placeholder: "<workspace>:<layerName>,<workspace>:<layerName>",
        },
      },
    },
    optional: {
      crossOrigin: {
        type: "checkbox",
        placeholder:
          "Force CORS on this layer's requests so it can be captured in the dashboard thumbnail. Normally detected automatically, so leave this unchecked unless the layer still renders blank in thumbnails. Only enable if the server sends Access-Control-Allow-Origin - if it does not, the layer will fail to load entirely.",
      },
      attributions: {
        placeholder: "Attributions",
      },
      params: {
        STYLES: {
          placeholder: "SLD (Styled Layer Descriptor) Name",
        },
        TIME: {
          placeholder: "yyyy-MM-ddThh:mm:ss.SSSZ",
        },
      },
      projection: {
        placeholder: "EPSG:<Code>",
      },
    },
  },
  KML: {
    required: {
      url: {
        placeholder: "KML URL",
      },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      projection: {
        placeholder: "EPSG:<Code>",
      },
    },
  },
  "Image Tile": {
    required: {
      url: {
        placeholder: "Image Tile URL",
      },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      projection: {
        placeholder: "EPSG:<Code>",
      },
    },
  },
  GeoJSON: {
    required: {},
    optional: {},
  },
  // Outlines where the other maps in this map's linked extent group are
  // looking. Nothing to configure on the Source tab.
  [LINKED_EXTENT_SOURCE_TYPE]: {
    required: {},
    optional: {},
  },
  // No longer offered for a new layer (annotations are groups edited in the
  // map's visualization editor); kept so an older Annotations layer, which
  // only a popup layout's map can still hold, opens in the layer editor.
  [ANNOTATION_SOURCE_TYPE]: {
    required: {},
    optional: {},
  },
  Shapefile: {
    required: {
      url: {
        placeholder:
          "URL of a zipped shapefile (.zip) or of its .shp component",
      },
    },
    optional: {
      // Used only when the source carries no .prj. Accepts a WKT or proj4
      // definition as well as a code, because a .prj-less shapefile in an
      // uncommon CRS has no other way to be placed.
      projection: { placeholder: "EPSG:<Code>, or a WKT/proj4 definition" },
      attributions: { placeholder: "Attributions" },
    },
  },
  GeoTIFF: {
    required: {
      url: { placeholder: "Cloud Optimized GeoTIFF URL" },
    },
    optional: {
      projection: { placeholder: "EPSG:<Code>" },
      mask_below: { placeholder: "Mask values at or below this" },
    },
  },
  Zarr: {
    required: {
      url: { placeholder: "Zarr store URL (https or s3, CORS-enabled)" },
      variable: {
        placeholder: "Variable / array name (e.g. depth)",
        type: "select",
        discover: { route: "zarrArrays" },
      },
    },
    optional: {
      index: {
        // eslint-disable-next-line no-template-curly-in-string
        placeholder: "Slice index or a variable, e.g. ${Storm}",
        type: "select",
        // Slice positions are a property of the chosen array, not of the store,
        // so the key this reads under has to fold in `variable`. Naming the
        // dependency here is what lets the key rule stay generic instead of
        // hardcoding that slices follow arrays.
        discover: { route: "zarrSlices", dependsOn: ["variable"] },
      },
      mask_below: { placeholder: "Mask values at or below this" },
      interpolate: {
        placeholder: "Smooth cell values when zoomed in (true/false)",
      },
    },
  },
  GeoPackage: {
    required: {
      url: { placeholder: "GeoPackage file URL (https or s3)" },
      layer: {
        placeholder: "Table (layer) name",
        type: "select",
        discover: { route: "geopackageTables" },
      },
    },
    optional: {},
  },
  GeoParquet: {
    required: {
      url: { placeholder: "GeoParquet file URL (https or s3)" },
    },
    optional: {
      columns: {
        placeholder:
          "Attribute columns to read, comma separated (all if blank)",
        // The only multi-valued discoverable argument: the reader takes a
        // comma-separated list, so the separator travels with the declaration
        // rather than being sniffed out of whatever the author typed.
        type: "multiselect",
        discover: { route: "geoparquetColumns", separator: "," },
      },
      bbox: {
        placeholder: "Clip to minx,miny,maxx,maxy (in the file's own CRS)",
      },
      maxFeatures: { placeholder: "Stop after this many rows" },
    },
  },
  "Vector Tile": {
    required: {
      urls: {
        placeholder:
          "An comma separated list of URL templates. Must include {x}, {y} or {-y}, and {z} placeholders. A {?-?} template pattern, for example subdomain{a-f}.domain.com, may be used instead of defining each one separately in the urls option.",
      },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      projection: {
        placeholder: "EPSG:<Code>",
      },
    },
  },
  "ESRI Feature Service": {
    required: {
      url: {
        placeholder: "ArcGIS Feature Service URL",
      },
      layer: { type: "number", placeholder: "the integer for the layer index" },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      params: {
        TIME: {
          placeholder: "<startTime>, <endTime> or <timeInstant>",
        },
        WHERE: {
          placeholder: "WHERE clause for the query filter",
        },
      },
    },
  },
  "PMTiles Vector": {
    required: {
      url: { placeholder: "PMTiles Vector URL" },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      tileSize: {
        placeholder: "Tile Size (e.g., 256, 512)",
      },
    },
  },
  "PMTiles Raster": {
    required: {
      url: { placeholder: "PMTiles Raster URL" },
    },
    optional: {
      attributions: {
        placeholder: "Attributions",
      },
      tileSize: {
        placeholder: "Tile Size (e.g., 256, 512)",
      },
    },
  },
  "Static Image": {
    required: {
      url: { placeholder: "https://example.com/image.png" },
      projection: { placeholder: "EPSG:4326" },
      imageExtent: { placeholder: "minX,minY,maxX,maxY" },
    },
    optional: {
      crossOrigin: {
        type: "checkbox",
        placeholder:
          "Force CORS on this layer's requests so it can be captured in the dashboard thumbnail. Normally detected automatically, so leave this unchecked unless the layer still renders blank in thumbnails. Only enable if the server sends Access-Control-Allow-Origin - if it does not, the layer will fail to load entirely.",
      },
      attributions: {
        placeholder: "Attributions",
      },
      keepAspectRatio: {
        type: "checkbox",
        placeholder:
          "Keep the image's own proportions while placing it with Draw Extent on Map. Affects placement only, not how the layer renders.",
      },
      borderColor: {
        type: "color",
        placeholder:
          "Color of a border drawn just inside the image's edge. Transparent (the default) draws no border.",
      },
      borderWidth: {
        type: "number",
        placeholder: "Border width in pixels, 1-50 (default 2)",
      },
    },
  },
};

export const layerPropertiesOptions = {
  opacity: {
    group: "properties",
    type: "number",
    placeholder: "Opacity (0, 1)",
  },
  minResolution: {
    group: "properties",
    type: "number",
    placeholder:
      "The minimum resolution (inclusive) at which this layer will be visible.",
  },
  maxResolution: {
    group: "properties",
    type: "number",
    placeholder:
      "The maximum resolution (exclusive) below which this layer will be visible.",
  },
  minZoom: {
    group: "properties",
    type: "number",
    placeholder:
      "The minimum view zoom level (exclusive) above which this layer will be visible.",
  },
  maxZoom: {
    group: "properties",
    type: "number",
    placeholder:
      "The maximum view zoom level (inclusive) at which this layer will be visible.",
  },
  minZoomQuery: {
    group: "clicks",
    type: "number",
    placeholder:
      "The minimum view zoom level (inclusive) at which this layer can be queried. If the mp is clicked beyond the zoom level, then the map will zoom into the minZoomQuery value",
  },
  clickTolerance: {
    group: "clicks",
    type: "number",
    placeholder:
      "Pixel tolerance for ESRI Image and Map Service identify (click) requests (default 10) and for GeoJSON / ESRI Feature Service / Shapefile feature queries (default 0). Also sets the snap radius when Snap To Features is on (default 15).",
  },
  showClickTolerance: {
    group: "clicks",
    type: "checkbox",
    placeholder:
      "Outline the area each click searched on this layer with a dashed circle around the clicked point, sized by Click Tolerance. Nothing is drawn for a tolerance of 0, or for layer types Click Tolerance does not apply to.",
  },
  snapToFeatures: {
    group: "clicks",
    type: "checkbox",
    placeholder:
      "Snap hover/click to the nearest feature of this layer (ESRI Map Service, GeoJSON, ESRI Feature Service, or Shapefile).",
  },
  snapSublayer: {
    group: "clicks",
    type: "number",
    placeholder:
      "MapServer sublayer used for snapping feature queries. Defaults to the first id in the LAYERS 'show:N' source param, else 0.",
  },
  renderAsImage: {
    group: "properties",
    type: "checkbox",
    placeholder:
      "Draw this layer to an intermediate canvas and re-blit it while panning, instead of redrawing every feature each frame. Much smoother on layers with many features. Features blur slightly while zooming and hit detection becomes approximate, so clicks and hover resolve less precisely.",
  },
  imageRatio: {
    group: "properties",
    type: "number",
    placeholder:
      "Vector Image Layer only: canvas size relative to the viewport (default 1; ~1.5 keeps edges clean while panning). Editing this rebuilds the layer -- OpenLayers only accepts it at construction.",
  },
  // Offered only where it can work: on a dynamic plugin layer, or a source in
  // ZOOM_ON_CHANGE_SOURCE_TYPES (see LayerPane).
  zoomToLayerOnChange: {
    group: "zoom",
    type: "checkbox",
    placeholder:
      "Zoom the map to fit this layer when the dashboard opens and whenever a variable input its source uses changes. Refreshing or editing the layer never moves the map.",
  },
  // Offered where the Layers control's magnifier can fit the layer: a dynamic
  // plugin layer, or a source in ZOOM_LIMIT_SOURCE_TYPES (see LayerPane).
  // `zoomToLayer` reads it off the OpenLayers layer.
  zoomLimit: {
    group: "zoom",
    type: "number",
    placeholder:
      "The closest zoom level the map goes to when it zooms to this layer, from the Layers control's magnifier or Zoom To Layer On Change. Layers still fit their whole extent and still follow their own Min/Max Zoom and Min/Max Resolution.",
  },
};

// The Layer tab's tables, in the order they are shown. Every
// `layerPropertiesOptions` entry names one of these as its `group`.
export const LAYER_PROPERTY_GROUPS = [
  { id: "properties", title: "Layer Properties" },
  { id: "clicks", title: "Clicks & Snapping" },
  { id: "zoom", title: "Zoom To Layer" },
];

/**
 * The static source types zoomToLayerOnChange is offered on: the ones whose
 * data the browser holds, so it can say where the layer is. A WMS or ESRI
 * image service is drawn by the server one view at a time, a tile source's
 * extent is its tile grid (usually the whole world), and an ESRI Feature
 * Service loads a tile at a time, so a fit would only find the first tile in
 * view. A dynamic plugin layer is offered it whatever its type.
 */
export const ZOOM_ON_CHANGE_SOURCE_TYPES = [
  "GeoJSON",
  "KML",
  "Shapefile",
  "GeoPackage",
  "GeoParquet",
  "GeoTIFF",
  "Zarr",
  "Static Image",
];

/**
 * The static source types the Zoom Limit is offered on: those Zoom To Layer On
 * Change is, plus the decoration layers, whose features the browser builds
 * itself, so the magnifier can fit them. Tile sources always fit the whole
 * world, so no limit ever applies, and an ESRI Feature Service fits only the
 * tiles in view. A dynamic plugin layer is offered it whatever its type.
 */
export const ZOOM_LIMIT_SOURCE_TYPES = [
  ...ZOOM_ON_CHANGE_SOURCE_TYPES,
  ANNOTATION_SOURCE_TYPE,
  LINKED_EXTENT_SOURCE_TYPE,
];

/**
 * Swap the features on a preserved OpenLayers VectorLayer in place.
 *
 * Used by the runtimeLayerFetcher (Unit 5) when a dynamic_map_layer plugin
 * returns new features: clear the existing VectorSource and add the parsed
 * FeatureCollection, keeping the same OL layer instance so popup/highlight
 * state survives the refresh.
 *
 * Accepts:
 *   olLayer: the preserved ol/layer/Vector instance
 *   featureCollection: a GeoJSON FeatureCollection dict (or null/empty for
 *     the empty-success state — source is cleared, no features added)
 *   mapProjection: the map's projection code (e.g., "EPSG:3857") used as
 *     featureProjection when parsing. dataProjection is read from the
 *     FeatureCollection's crs (defaulting to EPSG:4326 when absent).
 *
 * The caller is responsible for dismissing any popup anchored to the
 * outgoing features before invoking this helper (see Unit 7).
 */
export function swapVectorLayerFeatures(
  olLayer,
  featureCollection,
  mapProjection,
) {
  const source = olLayer?.getSource?.();
  if (!source || typeof source.clear !== "function") {
    return;
  }

  // The rule-style function caches a Style per combination of the feature
  // values its rules read, so every entry is about features that are on their
  // way out. A preserved layer keeps its style function across refetches --
  // updateOlLayerProps never syncs style -- so without this the cache grows
  // with each refresh for the life of the page.
  const style = olLayer.getStyle?.();
  if (typeof style?.resetStyleCache === "function") {
    style.resetStyleCache();
  }

  source.clear();

  if (
    !featureCollection ||
    !Array.isArray(featureCollection.features) ||
    featureCollection.features.length === 0
  ) {
    return;
  }

  source.addFeatures(readFeatureCollection(featureCollection, mapProjection));
}

/**
 * Parse a GeoJSON FeatureCollection into OpenLayers features.
 *
 * `dataProjection` comes from the collection's own `crs`, defaulting to
 * EPSG:4326 when it carries none, and `featureProjection` is the map's -- so the
 * caller decides which projection the features land in, at the moment it calls.
 *
 * Shared by the swap above and by the shapefile source's loader. The loader must
 * not call `swapVectorLayerFeatures` itself: that clears every feature already
 * on the source, whereas a loader is additive inside its success callback.
 * (Clearing a source does not reset OpenLayers' loaded-extent bookkeeping
 * either, so it is not a retry primitive -- `refresh()` is.)
 *
 * @param {object} featureCollection A GeoJSON FeatureCollection.
 * @param {string} mapProjection Projection code to read the features into.
 * @returns {Array<import("ol/Feature.js").default>}
 */
export function readFeatureCollection(featureCollection, mapProjection) {
  const crsName = featureCollection?.crs?.properties?.name;
  return new GeoJSONFormat().readFeatures(featureCollection, {
    dataProjection: crsName || "EPSG:4326",
    featureProjection: mapProjection,
  });
}

/**
 * Apply cosmetic prop changes to a preserved OpenLayers layer instance.
 *
 * Used by the shouldKeep identity branch when a dynamic_map_layer's config
 * changes in non-feature ways (opacity, name, zoom bounds, visibility).
 * Avoids tearing down the layer just for a cosmetic edit, which would
 * discard the features painted by the runtime fetcher.
 *
 * Applies the props OL has first-class setters for, plus `zoomLimit`, which
 * `zoomToLayer` reads off the layer. Other props (e.g., source config) trigger
 * a rebuild via the normal reconciliation path since they can't be safely
 * mutated in place.
 *
 * The numeric props are converted, because the editor saves them as text, and
 * one the new props leave out or that does not parse goes back to OpenLayers'
 * default. `newProps` is the layer's whole saved props, so a missing value is
 * one the author cleared.
 */
export function updateOlLayerProps(olLayer, newProps) {
  if (!olLayer || !newProps) return;

  if (typeof newProps.name === "string") {
    olLayer.set("name", newProps.name);
  }
  for (const [key, setter, defaultValue] of OL_NUMERIC_LAYER_PROPS) {
    olLayer[setter](coerceOptionalNumber(newProps[key]) ?? defaultValue);
  }
  const zoomLimit = coerceOptionalNumber(newProps.zoomLimit);
  if (zoomLimit === undefined) {
    olLayer.unset("zoomLimit");
  } else {
    olLayer.set("zoomLimit", zoomLimit);
  }
  // Stacking order. `zIndex` is stamped from the layer's position in the
  // dashboard's `layers` array, so reordering layers in the editor changes
  // nothing else about a layer -- which is exactly the case that reaches here
  // on a preserved OL instance. Without this the reorder was a silent no-op:
  // rebuilt layers picked up their new position and preserved ones kept the
  // old one, so the two disagreed and whichever was rebuilt won.
  if (typeof newProps.zIndex === "number") {
    olLayer.setZIndex(newProps.zIndex);
  }
  // Keep the pluginSource / layerId tags in sync so identity lookups work
  // after an edit that preserved identity but touched other fields.
  if (newProps.layerId) {
    olLayer.set("layerId", newProps.layerId);
  }
  if (newProps.pluginSource) {
    olLayer.set("pluginSource", newProps.pluginSource);
  }
}

// `extraFeatures` share the pin's layer, and so its lifetime: the click
// tolerance rings (createClickToleranceFeatures). With `pin: false` (the Map
// Selection setting hides the clicked location) the layer carries only those,
// so a ring still marks how far the click searched.
export function createMarkerLayer(
  coordinate,
  extraFeatures = [],
  { pin = true } = {},
) {
  const markPath = `
      M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9
      c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z
    `;
  const svgIcon = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="40" height="40">
        <path d="${markPath}" fill="${MARKER_PIN_COLOR}" stroke="white" stroke-width="1"/>
      </svg>
    `;
  const svgURI = "data:image/svg+xml;base64," + btoa(svgIcon);
  const marker = new Feature({
    type: "marker",
    geometry: new Point(coordinate),
  });
  marker.setStyle(
    new Style({
      image: new Icon({
        src: svgURI,
        anchor: [0.5, 1], // Align the bottom-center of the icon to the point
      }),
    }),
  );
  // Above the data layers, which are stamped zIndex 0..N by position, so a
  // filled polygon cannot cover the pin or its tolerance rings; below the
  // selection highlight (100) and the snap preview (101).
  const markerLayer = new VectorLayer({
    source: new VectorSource({
      features: pin ? [marker, ...extraFeatures] : extraFeatures,
    }),
    name: "Marker",
    // What the layer control calls it; the name stays as the map's own key.
    title: MAP_SELECTION_LABELS.clickedLocation,
    zIndex: 99,
  });

  return markerLayer;
}

// A white casing under a dashed blue line, like the marker's outlined pin, so
// the ring reads over light and dark basemaps alike. Outline only, leaving
// what the click found untinted inside it. The negative zIndex draws it
// beneath the pin it shares a layer with.
const clickToleranceStyle = [
  new Style({ stroke: new Stroke({ color: "white", width: 4 }), zIndex: -1 }),
  new Style({
    stroke: new Stroke({ color: MARKER_PIN_COLOR, width: 2, lineDash: [6, 4] }),
    zIndex: -1,
  }),
];

// Rings marking how far a click searched, one per distinct pixel radius. Each
// is sized on the ground at the click's resolution, so after a zoom it still
// covers the area that click searched. A radius of 0 searched a single pixel
// and draws nothing.
export function createClickToleranceFeatures(coordinate, radii, resolution) {
  return [...new Set(radii)]
    .filter((radius) => radius > 0)
    .map((radius) => {
      const ring = new Feature({
        geometry: new CircleGeometry(coordinate, radius * resolution),
      });
      ring.setStyle(clickToleranceStyle);
      return ring;
    });
}

export function createHighlightLayer() {
  const stroke = new Stroke({
    color: HIGHLIGHT_STROKE_COLOR,
    width: 3,
  });
  const highlightLayer = new VectorLayer({
    source: new VectorSource({}),
    style: new Style({
      stroke: stroke,
      image: new Circle({
        stroke: stroke,
        radius: 5,
      }),
    }),
    zIndex: 100,
    name: "Highlighted Layer",
    title: MAP_SELECTION_LABELS.selectedFeature,
  });

  return highlightLayer;
}

/**
 * Build OL `Feature`s from a queried feature's geometry, accepting both the
 * ESRI shapes (`paths`, `rings`, `x`/`y`) and the GeoJSON shapes
 * (`type` + `coordinates`) that the layer query paths return.
 *
 * Coordinates are used as-is: the callers' sources carry no projection, so the
 * geometry is already in view coordinates.
 *
 * @returns {Array} OL Features, or `[]` when there is no usable geometry.
 */
export function buildHighlightFeatures(geometries) {
  if (!geometries || typeof geometries !== "object") return [];

  let features;
  if ("paths" in geometries || geometries?.type === "MultiLineString") {
    const paths = geometries.paths || geometries.coordinates;
    features = paths.map((path) => {
      return new Feature({
        geometry: new LineString(path),
        name: "Polyline",
      });
    });
  } else if (geometries?.type === "LineString") {
    features = [
      new Feature({
        geometry: new LineString(geometries.coordinates),
        name: "LineString",
      }),
    ];
  } else if ("rings" in geometries || geometries?.type === "MultiPolygon") {
    const paths = geometries.rings || geometries.coordinates;
    features = [
      new Feature({
        geometry: new MultiPolygon(paths),
        name: "MultiPolygon",
      }),
    ];
  } else if (geometries?.type === "Polygon") {
    features = [
      new Feature({
        geometry: new Polygon(geometries.coordinates),
        name: "Polygon",
      }),
    ];
  } else {
    let geometry;
    if ("x" in geometries) {
      geometry = new Point([geometries.x, geometries.y]);
    } else {
      geometry = new Point(geometries.coordinates);
    }
    features = [
      new Feature({
        name: "Point",
        geometry: geometry,
      }),
    ];
  }

  return features;
}

export function addHighlightFeatures(highlightLayer, geometries) {
  const features = buildHighlightFeatures(geometries);
  if (features.length === 0) return;
  highlightLayer.getSource().addFeatures(features);
}

/**
 * The map coordinate a popup should be anchored to for a queried feature —
 * the point itself for a point, the extent center for anything larger. Shares
 * `buildHighlightFeatures`' geometry handling so the popup anchor and the
 * highlight can never disagree about how a shape is read.
 *
 * @returns {Array|undefined} `[x, y]` in view coordinates, or `undefined` when
 *   the geometry is missing or unusable (callers pass that straight to
 *   `Overlay.setPosition`, which hides the overlay).
 */
export function getGeometryAnchor(geometries) {
  const features = buildHighlightFeatures(geometries);
  if (features.length === 0) return undefined;

  const extent = createEmpty();
  features.forEach((feature) =>
    extend(extent, feature.getGeometry().getExtent()),
  );
  const center = getCenter(extent);
  // An empty extent yields Infinities; a malformed coordinate yields NaN.
  // Either would place the overlay off-map, so treat both as "no anchor".
  return center.every((n) => Number.isFinite(n)) ? center : undefined;
}

// Half the circumference of the Earth at the equator in EPSG:3857 meters.
// Valid X for EPSG:3857 lies in [-MERCATOR_HALF_WORLD, MERCATOR_HALF_WORLD].
export const MERCATOR_HALF_WORLD = 20037508.342789244;

// Normalize an EPSG:3857 X coordinate into the valid world range. OpenLayers
// renders past the antimeridian by wrapping tiles, but `view.calculateExtent()`
// returns the raw unwrapped value, which breaks BBOX-based image requests to
// ArcGIS/WMS services.
export function wrapMercatorX(x) {
  // Short-circuit in-range values so identity inputs round-trip exactly,
  // avoiding floating-point drift from the modulo arithmetic.
  if (x >= -MERCATOR_HALF_WORLD && x < MERCATOR_HALF_WORLD) return x;
  const world = MERCATOR_HALF_WORLD * 2;
  return (
    ((((x + MERCATOR_HALF_WORLD) % world) + world) % world) -
    MERCATOR_HALF_WORLD
  );
}

// Convert an EPSG:3857 X (meters) to longitude in degrees. Linear in spherical
// Web Mercator: X = R * lon_radians, with R chosen so ±half-world maps to ±180°.
export function mercatorXToLongitude(x) {
  return (x / MERCATOR_HALF_WORLD) * 180;
}

// Build a Well-Known Text string for a Web Mercator projection whose origin is
// rotated so the given longitude maps to X=0. ArcGIS MapServer accepts this in
// the `bboxSR` and `imageSR` query parameters, letting us request an in-range
// BBOX even when the view straddles the antimeridian. Mirrors the WKT shape
// produced by ESRI's own client (e.g., maps.water.noaa.gov panning requests).
export function buildShiftedMercatorWKT(centralMeridianDegrees) {
  return (
    'PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",' +
    'GEOGCS["GCS_WGS_1984",' +
    'DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],' +
    'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],' +
    'PROJECTION["Mercator_Auxiliary_Sphere"],' +
    'PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],' +
    `PARAMETER["Central_Meridian",${centralMeridianDegrees}],` +
    'PARAMETER["Standard_Parallel_1",0.0],' +
    'PARAMETER["Auxiliary_Sphere_Type",0.0],UNIT["Meter",1.0]]'
  );
}

// Rewrite an ArcGIS MapServer /export URL so its BBOX stays in valid EPSG:3857
// range. OpenLayers' ImageArcGISRest source builds the URL from
// `view.calculateExtent()`, which can fall outside ±MERCATOR_HALF_WORLD when
// the user pans past the antimeridian — the server then queries empty ocean
// and returns a blank tile. We shift the spatial reference's central meridian
// to the view's wrapped center longitude and re-express BBOX relative to that
// origin, so the request is always in valid range. Pure URL-in URL-out — must
// never throw, since it runs inside an OL `imageLoadFunction`.
export function rewriteArcGISExportUrlForAntimeridian(src) {
  let url;
  try {
    url = new URL(src);
  } catch {
    return src;
  }
  const params = url.searchParams;
  const bboxKey = ["BBOX", "bbox"].find((k) => params.has(k));
  if (!bboxKey) return src;

  const parts = params.get(bboxKey).split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return src;
  const [minX, minY, maxX, maxY] = parts;

  // Common case: bbox already in-range. Skip the rewrite entirely.
  if (
    minX >= -MERCATOR_HALF_WORLD &&
    maxX <= MERCATOR_HALF_WORLD &&
    minX <= maxX
  ) {
    return src;
  }

  const centerX = (minX + maxX) / 2;
  const wrappedCenterX = wrapMercatorX(centerX);
  const centerLon = mercatorXToLongitude(wrappedCenterX);
  const halfWidth = (maxX - minX) / 2;
  const wkt = buildShiftedMercatorWKT(centerLon);

  params.set(bboxKey, [-halfWidth, minY, halfWidth, maxY].join(","));
  for (const key of ["BBOXSR", "bboxSR", "IMAGESR", "imageSR"]) {
    if (params.has(key)) params.set(key, JSON.stringify({ wkt }));
  }
  // If the URL didn't have explicit SR params yet, set the canonical casing.
  if (!params.has("BBOXSR") && !params.has("bboxSR")) {
    params.set("BBOXSR", JSON.stringify({ wkt }));
  }
  if (!params.has("IMAGESR") && !params.has("imageSR")) {
    params.set("IMAGESR", JSON.stringify({ wkt }));
  }
  return url.toString();
}

// Translate an EPSG:3857 extent and a point inside it by whole world-widths so
// the extent's center lands in valid range. ArcGIS `/identify` doesn't
// auto-wrap out-of-range coordinates (despite `sr=3857`), so a click on a
// panned-past-antimeridian view returns no features. Shifting both `mapExtent`
// and `geometry` by the same offset preserves the relative click position and
// produces a request the server handles correctly without needing a custom SR.
// Returns the original inputs when the extent center is already in range.
export function shiftEPSG3857ExtentAndPoint(extent, point) {
  const centerX = (extent[0] + extent[2]) / 2;
  if (centerX >= -MERCATOR_HALF_WORLD && centerX < MERCATOR_HALF_WORLD) {
    return { extent, point };
  }
  const shift = wrapMercatorX(centerX) - centerX;
  return {
    extent: [extent[0] + shift, extent[1], extent[2] + shift, extent[3]],
    point: [point[0] + shift, point[1]],
  };
}

export function transformCoordinates(coords, sourceProj, destProj) {
  // check to see if the coords values are an array (nested coords) or a number
  if (Array.isArray(coords[0])) {
    // run function again to transform nested values
    return coords.map((coord) =>
      transformCoordinates(coord, sourceProj, destProj),
    );
  } else if (
    coords.length === 2 &&
    typeof coords[0] === "number" &&
    typeof coords[1] === "number"
  ) {
    // if the coords values are numbers, then transform to the new projection
    return transform(coords, sourceProj, destProj);
  } else {
    throw new Error("Invalid coordinate structure");
  }
}

// Pixel radius a click query on this layer searches within. 0 for the source
// types that query a single pixel, which is also a client vector layer's
// default (an exact hit). That default is restated as the `hitTolerance` in
// getGeoJSONLayerFeatures rather than read from here: its GeometryCollection
// threshold needs to see an unset tolerance as unset, not as 0.
//
// `snapPx` is a snap radius the click already searched the layer within and
// found nothing in. It stands in for the tolerance on the types a tolerance
// applies to, and it is never the smaller of the two: a snap radius is the
// same clickTolerance, defaulting to 15.
export function clickQueryTolerance(layerInfo, snapPx) {
  const tolerance =
    snapPx ??
    coerceOptionalNumber(layerInfo.configuration.props.clickTolerance);
  const sourceType = layerInfo.configuration.props.source?.type;
  if (sourceType === "ESRI Image and Map Service") return tolerance ?? 10;
  if (CLIENT_VECTOR_SOURCE_TYPES.includes(sourceType)) return tolerance ?? 0;
  return 0;
}

// Whether a click on this layer zooms the map in to its minZoomQuery instead
// of querying it.
export function zoomsInsteadOfQuerying(layerInfo, map) {
  return (
    layerInfo.configuration?.props?.minZoomQuery >= map.getView().getZoom()
  );
}

export async function queryLayerFeatures(layerInfo, map, coordinate, pixel) {
  // setup constants
  let features;
  const sourceUrl = layerInfo.configuration.props.source.props?.url ?? "";
  const sourceParams = layerInfo.configuration.props.source.props.params;
  const sourceType = layerInfo.configuration.props.source.type;
  const LayerName = layerInfo.configuration.props.name;

  if (zoomsInsteadOfQuerying(layerInfo, map)) {
    map.getView().setCenter(coordinate);
    map
      .getView()
      .setZoom(parseFloat(layerInfo.configuration.props.minZoomQuery) + 0.1);
    features = "zoomed";
  } else {
    // make the appropriate request based on the source type
    if (sourceType === "ESRI Image and Map Service") {
      features = await getESRILayerFeatures(
        sourceUrl,
        sourceParams,
        map,
        coordinate,
        clickQueryTolerance(layerInfo),
      );
    } else if (sourceType === "WMS") {
      features = await getImageWMSLayerFeatures(
        sourceUrl,
        sourceParams,
        map,
        pixel,
      );
    } else if (CLIENT_VECTOR_SOURCE_TYPES.includes(sourceType)) {
      const clickTolerance = coerceOptionalNumber(
        layerInfo.configuration.props.clickTolerance,
      );
      features = await getGeoJSONLayerFeatures(
        map,
        pixel,
        coordinate,
        LayerName,
        clickTolerance,
      );
    } else if (sourceType === "PMTiles Vector") {
      features = getVectorTileLayerFeatures(map, pixel, LayerName);
    } else if (sourceType === "KML") {
      features = getKMLLayerFeatures(map, pixel, coordinate, LayerName);
    } else if (RASTER_SOURCE_TYPES.includes(sourceType)) {
      features = getGeoTIFFPixelValues(
        map,
        pixel,
        LayerName,
        layerInfo,
        coordinate,
      );
    } else {
      throw Error(`${sourceType} is not currently configured to be queried`);
    }
  }

  return features;
}

async function getKMLLayerFeatures(map, pixel, coordinate, LayerName) {
  let features = await getGeoJSONLayerFeatures(
    map,
    pixel,
    coordinate,
    LayerName,
  );

  // Remove styleUrl and description, and filter out features with no other attributes
  features = features.map((feature) => {
    const attrs = { ...feature.attributes };
    delete attrs.styleUrl;
    delete attrs.description;
    return {
      ...feature,
      attributes: attrs,
    };
  });

  return features;
}

function getGeoTIFFPixelValues(map, pixel, LayerName, layerInfo, coordinate) {
  const targetLayer = map
    .getLayers()
    .getArray()
    .find((layer) => layer.get("name") === LayerName);

  if (!targetLayer || typeof targetLayer.getData !== "function") return [];

  const data = targetLayer.getData(pixel);
  if (!data || data.length === 0) return [];

  // OL appends an alpha band whenever a nodata value is in play, and that band
  // is a mask rather than data. Both raster types always end up with one: a Zarr
  // COG carries the -9999 sentinel, and a GeoTIFF gets the author's value, the
  // file's own tag, or the NaN default (see resolveNodata in ModuleLoader).
  const sourceType = layerInfo?.configuration?.props?.source?.type;
  const anySourceHasNodata = RASTER_SOURCE_TYPES.includes(sourceType);

  if (anySourceHasNodata && data.length >= 2 && data[data.length - 1] === 0) {
    return [
      {
        layerName: LayerName,
        attributes: { "Band 1": "No data" },
        geometry: { type: "Point", coordinates: coordinate },
      },
    ];
  }

  const attributes = {};
  // Always one band short: queryLayerFeatures routes only GeoTIFF and Zarr
  // here, and both always carry a nodata value, so the appended alpha band
  // is always present.
  const bandCount = data.length - 1;
  for (let i = 0; i < bandCount; i++) {
    attributes[`Band ${i + 1}`] = data[i];
  }

  return [
    {
      layerName: LayerName,
      attributes,
      geometry: {
        type: "Point",
        coordinates: coordinate,
      },
    },
  ];
}

function getVectorTileLayerFeatures(map, pixel, LayerName) {
  const features = [];
  map.forEachFeatureAtPixel(
    pixel,
    function (feature) {
      if (!feature) return;
      let featureLayerName = feature.get("layer");
      features.push({
        layerName: featureLayerName,
        attributes: feature.getProperties(),
        geometry: {
          type: toGeometry(feature).getType(),
          coordinates: toGeometry(feature).getCoordinates(),
        },
      });
    },
    // Only this layer's tiles. The click marker, its tolerance rings and the
    // highlight are plain Features, which toGeometry throws on; Annotations
    // and Linked Extents outlines are author-placed, not data, and are ruled
    // out by their tag since layer names are not kept unique.
    {
      layerFilter: (layer) =>
        layer.get?.("name") === LayerName && !layer.get?.(DECORATION_LAYER_KEY),
    },
  );
  return features;
}

async function getESRILayerFeatures(
  sourceUrl,
  sourceParams,
  map,
  coordinate,
  // The caller (queryLayerFeatures) owns the default via clickQueryTolerance.
  tolerance,
) {
  // setup fetch request with params
  const featureQueryUrl = sourceUrl + "/identify";
  const view = map.getView();
  const projectionCode = view.getProjection().getCode();
  const rawExtent = view.calculateExtent();
  const { extent, point } =
    projectionCode === "EPSG:3857"
      ? shiftEPSG3857ExtentAndPoint(rawExtent, coordinate)
      : { extent: rawExtent, point: coordinate };
  const params = new URLSearchParams({
    f: "json",
    tolerance, // Pixel tolerance (per-layer via clickTolerance prop, default 10)
    returnGeometry: true,
    geometryType: "esriGeometryPoint",
    sr: projectionCode.split(":")[1],
    geometry: point.join(","),
    mapExtent: extent.join(","),
    returnFieldName: true,
    imageDisplay: map.getSize().concat(view.getResolution()).join(", "),
    layers: sourceParams?.LAYERS?.startsWith("show:")
      ? `visible:${sourceParams.LAYERS.slice(5)}`
      : "visible",
  });

  let featureQueryJson;
  try {
    const featureQuery = await fetch(`${featureQueryUrl}?${params.toString()}`);
    featureQueryJson = await featureQuery.json();
  } catch (error) {
    console.error("Identify request failed:", error);
    return null;
  }

  return featureQueryJson.results;
}

async function getImageWMSLayerFeatures(sourceUrl, sourceParams, map, pixel) {
  // make all source params lowercase just to make sure there are no issues grabbing keys with capitalization
  const lowercaseSourceParams = Object.keys(sourceParams).reduce((acc, key) => {
    acc[key.toLowerCase()] = sourceParams[key];
    return acc;
  }, {});

  // get map information for the request
  const [mapWidth, mapHeight] = map.getSize();
  const mapSRS = map.getView().getProjection().getCode();

  let featureQueryJson;
  try {
    // setup fetch request with params
    const params = new URLSearchParams({
      SERVICE: "WMS",
      INFO_FORMAT: "application/json",
      LAYERS: lowercaseSourceParams.layers,
      QUERY_LAYERS: lowercaseSourceParams.layers,
      X: pixel[0],
      Y: pixel[1],
      SRS: mapSRS,
      BBOX: map.getView().calculateExtent().join(","),
      HEIGHT: mapHeight,
      WIDTH: mapWidth,
      REQUEST: "GetFeatureInfo",
      VERSION: "1.1.1",
    });
    const featureQuery = await fetch(`${sourceUrl}?${params.toString()}`);
    featureQueryJson = await featureQuery.json();
  } catch (error) {
    console.error("Identify request failed:", error);
    return null;
  }

  // setup constants for feature handling
  const features = [];
  const featuresSRSRaw =
    featureQueryJson.crs.properties.name.match(/crs:(.*)/)[1];
  const featuresSRSFormatted = featuresSRSRaw.replace("::", ":");

  // loop through all the clicked features
  for (const feature of featureQueryJson.features) {
    // transform coordinates to map spatial reference if needed
    let transformedCoords = feature.geometry.coordinates;
    if (mapSRS !== featuresSRSFormatted) {
      transformedCoords = transformCoordinates(
        transformedCoords,
        featuresSRSFormatted,
        mapSRS,
      );
    }
    const updatedGeometry = {
      ...feature.geometry,
      ...{ coordinates: transformedCoords },
    };

    // add clicked features to features array
    features.push({
      layerName: feature.id.split(".")[0],
      attributes: feature.properties,
      geometry: updatedGeometry,
    });
  }

  return features;
}

async function getGeoJSONLayerFeatures(
  map,
  pixel,
  coordinate,
  LayerName,
  tolerance,
) {
  const features = [];

  // loop through the feature layers that are found at the clicked pixel
  map.forEachFeatureAtPixel(
    pixel,
    function (feature, layer) {
      // dont get any features that are highlights or markers
      if (layer.get("name") !== LayerName) {
        return;
      }

      if (feature) {
        let clickedGeometries = [];
        const { geometry, ...properties } = feature.getProperties();

        // if a feature is a collection of geometries, then check each individual item in the collection and check if it was clicked
        if (
          geometry.getType() === "GeometryCollection" ||
          geometry.getType() === "MultiGeometry"
        ) {
          const resolution = map.getView().getResolution();

          // loop through each individual geometry in the collection
          geometry.getGeometries().forEach((geom) => {
            const type = geom.getType();

            // if the geometry is a point or string (not a polygon) then see how close the click was to the feature
            if (
              type === "Point" ||
              type === "LineString" ||
              type === "MultiLineString"
            ) {
              // get the closest feature point to the clicked coordinate
              const closestPoint = geom.getClosestPoint(coordinate);

              // calculate the distance from the closest point to the clicked coordinate and convert from coordinate unit to pixel
              const distance =
                Math.sqrt(
                  Math.pow(closestPoint[0] - coordinate[0], 2) +
                    Math.pow(closestPoint[1] - coordinate[1], 2),
                ) / resolution;

              // if the closest point distance is less than the threshold, count it as being clicked
              const threshold = tolerance ?? 10; // pixel threshold
              if (distance < threshold) {
                clickedGeometries.push(geom);
              }
            } else {
              // check to see if the geometry intersects with the coordinate
              if (geom.intersectsCoordinate(coordinate)) {
                clickedGeometries.push(geom);
              }
            }
          });
        } else {
          clickedGeometries.push(geometry);
        }

        // for each geometry that was clicked or within a threshold of clicking, add it feature and attributes
        if (clickedGeometries.length > 0) {
          clickedGeometries.forEach((clickedGeometry) => {
            features.push({
              layerName: layer.getProperties().name,
              attributes: properties,
              geometry: {
                type: clickedGeometry.getType(),
                coordinates: clickedGeometry.getCoordinates(),
              },
            });
          });
        }
      }
    },
    { hitTolerance: tolerance ?? 0 },
  );

  return features;
}

export async function getStyleFields({
  sourceProps,
  layerProps,
  dashboard_uuid,
  tileUUID,
  isDynamicMapLayer = false,
}) {
  let fields = [];
  // Shapefile is deliberately absent: both panes take their fields from the
  // author-triggered read in the Source tab (see useShapefileDiscovery) and
  // return before reaching this function, because a discovery pass here would
  // download and parse the whole archive for every source change it read.
  if (isDynamicMapLayer || sourceProps.type === "PMTiles Vector") {
    const attributes = await getLayerAttributes({
      sourceProps,
      layerName: layerProps?.name ?? "",
      dashboard_uuid,
      tileUUID,
      layerId: layerProps?.layerId,
      isDynamicMapLayer,
    });
    fields = [
      ...new Set(
        Object.values(attributes).flatMap((attrs) => attrs.map((f) => f.name)),
      ),
    ];
  } else if (sourceProps.type === "GeoJSON") {
    try {
      const geojson = await loadGeoJSON(sourceProps.geojson, dashboard_uuid);
      fields = [
        ...new Set(
          (geojson.features ?? []).flatMap((feature) =>
            Object.keys(feature.properties ?? {}),
          ),
        ),
      ];
    } catch (e) {
      return fields;
    }
  } else if (sourceProps.type === "ESRI Feature Service") {
    const attributes = await getArcGISFeatureServiceLayerAttributes(
      sourceProps.props.url,
      sourceProps.props.layer,
      layerProps.name,
    );
    fields = [
      ...new Set(
        Object.values(attributes).flatMap((attrs) => attrs.map((f) => f.name)),
      ),
    ];
  } else if (
    sourceProps.type === "GeoParquet" ||
    sourceProps.type === "GeoPackage"
  ) {
    // Imported here rather than at the top: twenty-odd modules import this
    // file, and a static ModuleLoader import would pull its readers -- and the
    // sqlite/wasm and parquet chains behind them -- into every one of them.
    //
    // Both readers memoize per url and evict rejections, which is what makes
    // them safe to call for every source change: a url that fails is not
    // kept, and a good one is read once. That is the concern the Shapefile
    // note above describes.
    try {
      const { listGeoParquetColumns, listGeoPackageFields } =
        await import("components/map/ModuleLoader");
      fields =
        sourceProps.type === "GeoParquet"
          ? await listGeoParquetColumns(sourceProps.props?.url)
          : await listGeoPackageFields(
              sourceProps.props?.url,
              sourceProps.props?.layer,
            );
    } catch (e) {
      return fields;
    }
  }
  return fields;
}

/**
 * The attributes a layer's features carry, by sublayer name. A dynamic layer's
 * come from its plugin's scaffold, in a request naming `dashboard_uuid`, the
 * Map tile (`tileUUID`) and the layer's `layerId`, which a layer not saved yet
 * does not have.
 */
export async function getLayerAttributes({
  sourceProps,
  layerName,
  dashboard_uuid,
  tileUUID,
  layerId,
  isDynamicMapLayer,
}) {
  // setup constants
  let attributes;
  const sourceProperties = sourceProps.props;
  const sourceType = sourceProps.type;
  const sourceParams = sourceProperties?.params ?? {};
  const sourceUrl = sourceProperties?.url ?? "";
  const sourceGeoJSON = sourceProps?.geojson ?? {};
  const layerNumber = sourceProperties?.layer;

  if (isDynamicMapLayer) {
    const apiResponse = await appAPI.getVisualizationData({
      dashboard: dashboard_uuid,
      tile: tileUUID,
      layer: layerId,
      source: sourceProps.source,
      args: sourceProps.args ?? {},
      // Only the layer editor reads a plugin's attributes, and runs the
      // editor's args as sent.
      allArgs: true,
    });
    if (!apiResponse?.success) {
      throw new Error(
        apiResponse?.data?.error ?? "Failed to fetch plugin attributes.",
      );
    }
    const scaffold = apiResponse.data ?? {};
    const scaffoldAliases = scaffold.attributeAliases ?? {};
    const scaffoldVariables = scaffold.attributeVariables ?? {};
    const scaffoldOmitted = scaffold.omittedPopupAttributes ?? {};
    const scaffoldLayerNames = new Set([
      ...Object.keys(scaffoldAliases),
      ...Object.keys(scaffoldVariables),
      ...Object.keys(scaffoldOmitted),
    ]);
    if (scaffoldLayerNames.size === 0) {
      scaffoldLayerNames.add(layerName);
    }
    attributes = {};
    for (const name of scaffoldLayerNames) {
      const aliasesForLayer = scaffoldAliases[name] ?? {};
      const fieldNames = new Set([
        ...Object.keys(aliasesForLayer),
        ...Object.keys(scaffoldVariables[name] ?? {}),
        ...(scaffoldOmitted[name] ?? []),
      ]);
      attributes[name] = Array.from(fieldNames).map((field) => ({
        name: field,
        alias: aliasesForLayer[field] ?? field,
      }));
    }
  } else if (sourceType === "ESRI Image and Map Service") {
    attributes = await getImageArcGISRestLayerAttributes(
      sourceUrl,
      sourceParams,
    );
  } else if (sourceType === "WMS") {
    attributes = await getImageWMSLayerAttributes(sourceUrl, sourceParams);
  } else if (sourceType === "GeoJSON") {
    attributes = await getGeoJSONLayerAttributes(
      sourceGeoJSON,
      layerName,
      dashboard_uuid,
    );
  } else if (sourceType === "ESRI Feature Service") {
    attributes = await getArcGISFeatureServiceLayerAttributes(
      sourceUrl,
      layerNumber,
      layerName,
    );
  } else if (sourceType === "KML") {
    attributes = await getKMLLayerAttributes(sourceUrl, layerName);
  } else if (sourceType === "PMTiles Vector") {
    attributes = await getPMTilesVectorLayerAttributes(sourceUrl);
  } else {
    throw Error(`${sourceType} is not currently configured to be queried`);
  }

  return attributes;
}

async function getPMTilesVectorLayerAttributes(sourceUrl) {
  // Default to tile 0/0/0 if not specified, or allow passing tile coordinates as needed
  const z = 0,
    x = 0,
    y = 0;
  const pmtiles = new PMTiles(sourceUrl);
  const { data } = await pmtiles.getZxy(z, x, y);
  const tile = new VectorTile(new Protobuf(data));
  const sourceAttributes = {};
  const layerNames = Object.keys(tile.layers);
  for (const lyrName of layerNames) {
    const layer = tile.layers[lyrName];
    const attributesSet = new Set();
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      Object.keys(feature.properties).forEach((attr) => {
        attributesSet.add(attr);
      });
    }
    const attributes = Array.from(attributesSet).map((attr) => ({
      name: attr,
      alias: attr,
    }));
    sourceAttributes[lyrName] = attributes;
  }
  return sourceAttributes;
}

async function getKMLLayerAttributes(sourceUrl, layerName) {
  const parser = new DOMParser();
  const kmlTextResponse = await fetch(sourceUrl);
  const kmlText = await kmlTextResponse.text();
  const xmlDoc = parser.parseFromString(kmlText, "application/xml");

  const invalidTags = [
    "Point",
    "LineString",
    "Polygon",
    "MultiGeometry",
    "MultiLineString",
    "MultiPolygon",
    "GeometryCollection",
    "styleUrl",
    "description",
  ];

  const placemarks = xmlDoc.getElementsByTagName("Placemark");
  const attributes = new Set();
  for (let i = 0; i < placemarks.length; i++) {
    const placemark = placemarks[i];
    for (let j = 0; j < placemark.children.length; j++) {
      const child = placemark.children[j];
      const tag = child.tagName;
      if (!invalidTags.includes(tag)) {
        attributes.add(tag);
      }
    }
  }
  return {
    [layerName]: Array.from(attributes).map((attr) => ({
      name: attr,
      alias: attr,
    })),
  };
}

async function getImageArcGISRestLayerAttributes(sourceUrl, sourceParams) {
  // setup fetch request with params
  const sourceURLParams = new URLSearchParams({
    f: "json",
  });
  const sourceInfoUrl = `${sourceUrl}?${sourceURLParams.toString()}`;

  // Fetch data and parse json
  const sourceInfoResponse = await fetch(sourceInfoUrl);
  const sourceInfoJSON = await sourceInfoResponse.json();

  // Filter layers based on sourceParams.LAYERS directive (show/hide/include/exclude)
  const sourceAttributes = {};
  const allLayers = sourceInfoJSON.layers;
  let visibleLayers;

  if (sourceParams?.LAYERS) {
    const [directive, ids] = sourceParams.LAYERS.split(":");
    const layerIds = ids.split(",").map(Number);

    if (directive === "show") {
      visibleLayers = allLayers.filter((l) => layerIds.includes(l.id));
    } else if (directive === "hide") {
      visibleLayers = allLayers.filter((l) => !layerIds.includes(l.id));
    } else if (directive === "include") {
      visibleLayers = allLayers.filter(
        (l) => l.defaultVisibility || layerIds.includes(l.id),
      );
    } else if (directive === "exclude") {
      visibleLayers = allLayers.filter(
        (l) => l.defaultVisibility && !layerIds.includes(l.id),
      );
    } else {
      visibleLayers = allLayers.filter((l) => l.defaultVisibility);
    }
  } else {
    visibleLayers = allLayers.filter((l) => l.defaultVisibility);
  }

  // for each visible layer, make a new request to get layer specific attributes
  for (const layer of visibleLayers) {
    // Fetch data and parse json
    let specificLayerInfoUrl = `${sourceUrl}/${layer.id}?${sourceURLParams.toString()}`;
    let specificLayerInfoResponse = await fetch(specificLayerInfoUrl);
    let specificLayerInfoJson = await specificLayerInfoResponse.json();

    // loop through layer fields and append to sourceAttributes object
    let specificLayerFieds = [];
    for (const field of specificLayerInfoJson.fields ?? []) {
      specificLayerFieds.push({ name: field.name, alias: field.alias });
    }
    sourceAttributes[layer.name] = specificLayerFieds;
  }

  return sourceAttributes;
}

export async function getArcGISFeatureServiceLayerAttributes(
  sourceUrl,
  layerNumber,
  layerName,
) {
  sourceUrl += sourceUrl.endsWith("/") ? layerNumber : `/${layerNumber}`;

  // setup fetch request with params
  const sourceURLParams = new URLSearchParams({
    f: "json",
  });
  const sourceInfoUrl = `${sourceUrl}?${sourceURLParams.toString()}`;

  // Fetch data and parse json
  const sourceInfoResponse = await fetch(sourceInfoUrl);
  const sourceInfoJSON = await sourceInfoResponse.json();

  // setup constants, get an array of layer names
  let layerFields = [];
  for (const field of sourceInfoJSON.fields) {
    layerFields.push({ name: field.name, alias: field.alias });
  }
  const sourceAttributes = { [layerName]: layerFields };
  return sourceAttributes;
}

async function getImageWMSLayerAttributes(sourceUrl, sourceParams) {
  // Normalize source params to lowercase
  const lowercaseLayerParams = Object.keys(sourceParams).reduce((acc, key) => {
    acc[key.toLowerCase()] = sourceParams[key];
    return acc;
  }, {});

  const layerNames = lowercaseLayerParams.layers
    ?.split(",")
    .map((l) => l.trim());
  if (!layerNames || layerNames.length === 0) {
    throw new Error("No layers specified in source parameters.");
  }

  const sourceAttributes = {};

  for (const layerName of layerNames) {
    const sourceURLParams = new URLSearchParams({
      service: "WFS",
      request: "describeFeatureType",
      typename: layerName,
    });
    const sourceInfoUrl = `${sourceUrl}?${sourceURLParams.toString()}`;

    let sourceInfoResponse;
    try {
      sourceInfoResponse = await fetch(sourceInfoUrl);
    } catch (e) {
      throw new Error(
        `Failed to fetch attribute data for layer '${layerName}'. Check if the layer exists.`,
      );
    }

    const sourceInfoText = await sourceInfoResponse.text();
    if (sourceInfoText.includes("ExceptionReport")) {
      throw new Error(
        `WFS DescribeFeatureType request failed for layer '${layerName}'. Ensure WFS is enabled and the layer name is correct.`,
      );
    }

    const sourceInfoJSON = convertXML(sourceInfoText);
    const schema = sourceInfoJSON["xsd:schema"];

    if (!schema || !Array.isArray(schema.children)) {
      throw new Error(
        `Unexpected DescribeFeatureType format for layer '${layerName}'.`,
      );
    }

    const allLayersInfo = schema.children.filter((obj) =>
      Reflect.has(obj, "xsd:complexType"),
    );

    for (const { "xsd:complexType": layerInfo } of allLayersInfo) {
      const layerTypeName = layerInfo.name?.replace("Type", "") || layerName;
      const fields =
        layerInfo.children?.[0]?.["xsd:complexContent"]?.children?.[0]?.[
          "xsd:extension"
        ]?.children?.[0]?.["xsd:sequence"]?.children;

      if (!Array.isArray(fields)) {
        continue;
      }

      const attributes = fields
        .map((obj) => {
          const element = obj["xsd:element"];
          const name = element?.name;
          return name ? { name, alias: name } : null;
        })
        .filter(Boolean);

      sourceAttributes[layerTypeName] = attributes;
    }
  }

  return sourceAttributes;
}

async function getGeoJSONLayerAttributes(
  sourceGeoJSON,
  layerName,
  dashboard_uuid,
) {
  // setup constants
  const sourceAttributes = {};
  const attributes = [];

  // get the geojson features
  const geoJSON = await loadGeoJSON(sourceGeoJSON, dashboard_uuid);

  const sourceFeatures = geoJSON?.features ?? [];

  // for each feature, get an array of all the available properties/fields and then flatten into a single array
  const propertyKeys = sourceFeatures
    .map((feature) =>
      feature.properties ? Object.keys(feature.properties) : [],
    )
    .flat();

  // remove any duplicate fields and then add to the sourceAttributes object
  const uniquePropertyKeys = [...new Set(propertyKeys)];
  for (const uniquePropertyKey of uniquePropertyKeys) {
    attributes.push({
      name: uniquePropertyKey,
      alias: uniquePropertyKey,
    });
  }
  sourceAttributes[layerName] = attributes;

  return sourceAttributes;
}

async function loadStyle(style, layerName, dashboard_uuid, keep_urls) {
  if (typeof style !== "object") {
    if (style.includes("/")) {
      if (keep_urls) return style;
      const response = await fetch(style);
      if (!response.ok) {
        console.error(`Failed to load the style for ${layerName} layer`);
        return undefined;
      }
      return JSON5.parse(await response.text());
    } else {
      const styleJSONResponse = await downloadLayerFile({
        filename: style,
        dashboard_uuid,
      });
      if (!styleJSONResponse.success) {
        console.error(`Failed to load the style for ${layerName} layer`);
        return undefined;
      }
      return styleJSONResponse.data;
    }
  }
  return style;
}

export async function loadGeoJSON(geojson, dashboard_uuid, keep_urls = false) {
  if (typeof geojson === "object") return geojson;
  if (geojson.trim().startsWith("{")) {
    return JSON5.parse(geojson);
  }
  if (geojson.includes("/")) {
    if (keep_urls) return geojson;
    const response = await fetch(geojson);
    if (!response.ok) throw Error(`Failed to fetch: ${response.statusText}`);
    geojson = JSON5.parse(await response.text());
  } else {
    const geoJSONResponse = await downloadLayerFile({
      filename: geojson,
      dashboard_uuid,
    });
    if (!geoJSONResponse.success) throw Error(geoJSONResponse.message);
    geojson = geoJSONResponse.data;
  }
  const crs = checkForCRS(geojson);
  if (!crs)
    throw Error(
      "GeoJSON does include a crs key and CRS could not be inferred from the data. Must be a valid geojson.",
    );
  geojson.crs = geojson.crs || {};
  geojson.crs.properties = geojson.crs.properties || {};
  geojson.crs.properties.name = crs;
  return geojson;
}

/**
 * What a GeoJSON-driven plugin layer holds as its source's data. Its features
 * come from the plugin at run time, so this only gives the source a valid, empty
 * starting point. A new object each time, since layer preparation writes into
 * the config it is handed.
 */
export const dynamicLayerPlaceholderGeoJSON = () => ({
  type: "FeatureCollection",
  features: [],
  crs: { type: "name", properties: { name: "EPSG:4326" } },
});

export async function loadLayerJSONs(
  mapLayer,
  dashboard_uuid,
  keep_urls = false,
) {
  // Load style if needed
  if (mapLayer?.configuration?.style) {
    const style = await loadStyle(
      mapLayer.configuration.style,
      mapLayer.configuration.props?.name,
      dashboard_uuid,
      keep_urls,
    );
    if (style !== undefined) {
      mapLayer.configuration.style = style;
    } else {
      delete mapLayer.configuration.style;
    }
  }

  // Load GeoJSON if needed
  const source = mapLayer?.configuration?.props?.source;
  if (source?.type === "GeoJSON" && mapLayer.configuration.props.pluginSource) {
    // A plugin layer's features come from the plugin at run time, so whatever
    // its source saved -- the inline placeholder, or a file an older import
    // stored it as -- is never read. The placeholder goes back in rather than
    // the saved value being left alone, because the loader would request a
    // leftover filename as a URL.
    source.geojson = dynamicLayerPlaceholderGeoJSON();
  } else if (source?.type === "GeoJSON" && source?.geojson) {
    const geo = source.geojson;
    const isUrlGeoJSON =
      typeof geo === "string" &&
      geo.trim() !== "" &&
      geo.includes("/") &&
      !geo.trim().startsWith("{");

    // URL-based GeoJSON: leave the URL on source.geojson. ModuleLoader's
    // VectorSource will pass it to OL's GeoJSON format via `url:` so OL
    // fetches + parses directly into features — no intermediate JS object
    // tree, and layer fetches parallelize instead of serializing through
    // this await loop. For inline JSON bodies and saved workspace
    // filenames, keep the existing fetch/parse path.
    if (!isUrlGeoJSON) {
      let geojson;
      try {
        geojson = await loadGeoJSON(geo, dashboard_uuid, keep_urls);
      } catch (e) {
        delete mapLayer.configuration.props.source.geojson;
        return {
          success: false,
          message: `Failed to fetch: ${e.message}`,
        };
      }
      mapLayer.configuration.props.source.geojson = geojson;
    }
  }

  return { success: true };
}

export function checkForCRS(geojson) {
  // 1. Check for explicit CRS
  if (geojson?.crs?.properties?.name) {
    return geojson.crs.properties.name;
  }

  // 2. Determine the first geometry to inspect
  let geometry = null;

  if (geojson.type === "FeatureCollection" && geojson.features?.length) {
    geometry = geojson.features[0].geometry;
  } else if (geojson.type === "Feature") {
    geometry = geojson.geometry;
  } else if (geojson.type && geojson.coordinates) {
    geometry = geojson; // A single geometry object
  }

  if (!geometry) return null;

  // 3. Extract first coordinate pair
  const coord = getFirstCoordinate(geometry);
  if (!coord) return null;

  const [x, y] = coord;

  // 4. Guess CRS
  const is4326 = Math.abs(x) <= 180 && Math.abs(y) <= 90;
  const is3857 = Math.abs(x) > 180 || Math.abs(y) > 90;

  if (is4326) return "EPSG:4326";
  if (is3857) return "EPSG:3857";
}

function getFirstCoordinate(geometry) {
  const coords = geometry.coordinates;

  function findCoord(arr) {
    if (typeof arr[0] === "number" && typeof arr[1] === "number") {
      return arr;
    } else if (Array.isArray(arr[0])) {
      return findCoord(arr[0]);
    }
    return null;
  }

  return findCoord(coords);
}

export async function saveLayerJSON({ stringJSON, check_crs, dashboard_uuid }) {
  let parsedJSON;
  if (stringJSON.startsWith('"') && stringJSON.endsWith('"')) {
    stringJSON = stringJSON.slice(1, -1);
  }
  // If it looks like a JSON string (starts with `{` or `[`), parse it directly
  const trimmed = stringJSON.trim();
  const looksLikeJson = trimmed.startsWith("{") || trimmed.startsWith("[");

  try {
    let jsonText;

    if (looksLikeJson) {
      jsonText = trimmed;
    } else {
      // Otherwise, assume it's a URL or path to a remote file
      const response = await fetch(stringJSON);
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.statusText}`);
      }
      jsonText = await response.text();
    }

    parsedJSON = JSON5.parse(jsonText);
  } catch (err) {
    console.log("Failed to parse JSON or fetch file:", err);
    return {
      success: false,
      message: "Invalid JSON or failed to fetch/parse the file.",
    };
  }

  if (check_crs) {
    if (!checkForCRS(parsedJSON)) {
      return {
        success: false,
        message:
          "GeoJSON does include a crs key and CRS could not be inferred from the data. Must be a valid geojson.",
      };
    }
  }

  if (looksLikeJson) {
    // The server names the file, and answers with the name.
    const JSONInfo = {
      data: JSON.stringify(parsedJSON),
      dashboard_uuid,
    };
    const apiResponse = await appAPI.uploadJSON(JSONInfo);

    return apiResponse;
  } else {
    return { success: true, filename: stringJSON };
  }
}

// layer attribute variable for the layer, structure is {layerName: {"field1": "Variable Name 1"}}
export const attributeVariablesPropType = PropTypes.objectOf(
  PropTypes.objectOf(PropTypes.string),
);

// layer attributes to be omitted in the popups, structure is {layerName: ["field1", "field2"]}
export const omittedPopupAttributesPropType = PropTypes.objectOf(
  PropTypes.arrayOf(PropTypes.string),
);

// the author's row order for each layer's attributes, structure is {layerName: ["field2", "field1"]}
export const attributeOrderPropType = PropTypes.objectOf(
  PropTypes.arrayOf(PropTypes.string),
);

// the only fields the hover tooltip shows, structure is {layerName: ["field1", "field2"]}
export const hoverPopupAttributesPropType = PropTypes.objectOf(
  PropTypes.arrayOf(PropTypes.string),
);

const LAYER_ATTRIBUTE_MAP_KEYS = {
  aliases: "attributeAliases",
  variables: "attributeVariables",
  omitted: "omittedPopupAttributes",
  order: "attributeOrder",
};

/**
 * Merges each layer's attribute maps into one map per kind, keyed by sublayer
 * name, for the click table and the variable-input write-back to look up by
 * the clicked feature's layer. Hover keeps no merged set: it reads each
 * feature's own layer (see `hoverAttributeRows`).
 *
 * @param {object[]} layers Saved layer configs.
 * @returns {{aliases: object, variables: object, omitted: object, order: object}}
 */
export function collectLayerAttributeMaps(layers) {
  const maps = {};
  for (const [kind, configKey] of Object.entries(LAYER_ATTRIBUTE_MAP_KEYS)) {
    maps[kind] = {};
    for (const layer of layers) {
      const layerMap = layer[configKey];
      if (layerMap && typeof layerMap === "object") {
        Object.assign(maps[kind], layerMap);
      }
    }
  }
  return maps;
}

export const attributePropsPropType = PropTypes.shape({
  variables: attributeVariablesPropType,
  omitted: omittedPopupAttributesPropType,
  order: attributeOrderPropType,
  hover: hoverPopupAttributesPropType,
  omittedHover: omittedPopupAttributesPropType,
  tablePopupType: PropTypes.oneOf(["none", "click", "hover", "both"]),
  // Legacy: superseded by tablePopupType. Kept on the PropType so dashboards
  // saved before the migration still pass type-checking until they're re-saved.
  queryable: PropTypes.bool,
});

/**
 * Whether a layer has a legend. The Legend tab's "No Legend" stores an empty
 * object, and an empty object is truthy -- so a bare truthiness check reports
 * a layer whose legend was turned off as having one. Only that case changes:
 * every other value reads as it always has.
 */
export function hasLegend(legend) {
  if (!legend) return false;
  return !(typeof legend === "object" && Object.keys(legend).length === 0);
}

/**
 * A feature attribute as display text.
 *
 * Attribute values are whatever the source decoder produced, and several of
 * those are not things React will render: hyparquet turns a parquet TIMESTAMP
 * into a Date, a GeoJSON property can be an object or an array, and React
 * throws outright on any non-primitive child. Booleans it accepts and then
 * renders as nothing at all, so a `true` attribute silently showed blank.
 *
 * Dates render as ISO 8601 UTC rather than a locale string: the popup is a data
 * readout, and `toString()` on a Date is both timezone- and locale-dependent,
 * so two people reading the same feature would see different text.
 */
export function formatAttributeValue(value) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  }
  if (typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      // Circular, or something else JSON refuses. Naming the type beats
      // crashing the popup the feature was clicked to show.
      return String(value);
    }
  }
  return value;
}

export const sourcePropType = PropTypes.shape({
  props: PropTypes.object, // an object of source properties like url, params, etc. see components/map/utilities.js (sourcePropertiesOptions) for examples
  type: PropTypes.string, // layer source type
});

// plugin-reference block for runtime-capable map_layer plugins.
// Present as a sibling to `source` under `configuration.props` when the
// layer's features are fetched at runtime via plugin.fetch_features().
// `args` preserves raw template strings (e.g. "${VarName}") and is resolved
// against VariableInputsContext at fetch time.
export const pluginSourcePropType = PropTypes.shape({
  source: PropTypes.string.isRequired,
  args: PropTypes.object.isRequired,
});

export const configurationPropType = PropTypes.shape({
  // other layer properties are available like opacity, zoom, etc. see components/map/utilities.js (layerPropertiesOptions) for examples
  props: PropTypes.shape({
    name: PropTypes.string,
    source: sourcePropType,
    // Stable UUID assigned at save time; used for runtime-layer
    // reconciliation identity and for the per-layer WebSocket correlation id.
    layerId: PropTypes.string,
    // Optional; present on runtime-capable layers only.
    pluginSource: pluginSourcePropType,
    // Optional; per-layer feature-query tuning (see layerPropertiesOptions).
    clickTolerance: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    showClickTolerance: PropTypes.bool,
    snapToFeatures: PropTypes.bool,
    snapSublayer: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    // Optional; dynamic plugin layers only (see layerPropertiesOptions).
    zoomToLayerOnChange: PropTypes.bool,
    // Optional; the closest a zoom to this layer goes (see zoomToLayer).
    zoomLimit: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
  }),
  type: PropTypes.string, // layer type
});

export const legendItemPropType = PropTypes.shape({
  color: PropTypes.string, // legend item color
  label: PropTypes.string, // legend item label
  symbol: PropTypes.string, // legend item symbol
});

export const legendPropType = PropTypes.oneOfType([
  PropTypes.string, // e.g., "default"
  PropTypes.shape({
    title: PropTypes.string, // title for the layer in the map legend
    items: PropTypes.arrayOf(legendItemPropType), // array of legend items
  }),
  // Auto-generated colorbar legend for GeoTIFF ramp-styled layers.
  PropTypes.shape({
    rampColors: PropTypes.arrayOf(PropTypes.string).isRequired,
    rampMin: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
      .isRequired,
    rampMax: PropTypes.oneOfType([PropTypes.number, PropTypes.string])
      .isRequired,
    title: PropTypes.string,
  }),
]);

export const layerPropType = PropTypes.shape({
  configuration: configurationPropType,
  attributeVariables: attributeVariablesPropType,
  omittedPopupAttributes: omittedPopupAttributesPropType,
  hoverPopupAttributes: hoverPopupAttributesPropType,
  omittedHoverAttributes: omittedPopupAttributesPropType,
  attributeOrder: attributeOrderPropType,
  style: PropTypes.string,
  legend: legendPropType,
});

export const layerInfoPropType = PropTypes.shape({
  sourceProps: sourcePropType,
  layerProps: PropTypes.shape({
    name: PropTypes.string,
  }), // an object of layer properties like opacity, zoom, etc. see components/map/utilities.js (layerPropertiesOptions) for examples
  legend: legendPropType,
  style: PropTypes.string, // name of .json file that is save with the application that contain the actual style json
  attributeVariables: attributeVariablesPropType,
  omittedPopupAttributes: omittedPopupAttributesPropType,
  hoverPopupAttributes: hoverPopupAttributesPropType,
  omittedHoverAttributes: omittedPopupAttributesPropType,
  attributeOrder: attributeOrderPropType,
});

export const mapDrawingPropType = PropTypes.shape({
  options: PropTypes.arrayOf(PropTypes.string),
  limit: PropTypes.number,
});
