/**
 * The request parameter that makes each refresh's image request new. ArcGIS
 * and WMS servers ignore parameters they do not know.
 */
export const REFRESH_PARAM = "_refresh";

/**
 * Asks the map's server-rendered layers -- the sources with `updateParams`,
 * such as ESRI image services and WMS -- for a new picture on a refresh.
 *
 * The map keeps a layer whose config is unchanged, so without this a live
 * service such as a radar mosaic kept its first image. Dropping the cached
 * image is not enough: asked for the same URL again, a browser reuses the
 * image already loaded in the page, whatever the server's cache headers say.
 * So each refresh sets a parameter with a new value, which gives the request
 * a new URL; `updateParams` also drops the cached image or tiles.
 *
 * Base map tiles, vector layers and plugin runtime layers have no
 * `updateParams` and are left alone. OpenLayers copies a source's params, so
 * the saved config is untouched.
 *
 * @param {import("ol/Map").default | null | undefined} map The OpenLayers map.
 */
export function refreshServiceLayers(map) {
  const stamp = Date.now();
  map?.getAllLayers().forEach((layer) => {
    const source = layer.getSource?.();
    if (typeof source?.updateParams === "function") {
      source.updateParams({ [REFRESH_PARAM]: stamp });
    }
  });
}
