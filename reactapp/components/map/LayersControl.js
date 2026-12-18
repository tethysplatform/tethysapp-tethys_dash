import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import styled from "styled-components";
import {
  FaLayerGroup,
  FaTimes,
  FaExclamationTriangle,
  FaSearchPlus,
} from "react-icons/fa";
import FloatingMapControl, {
  MapSizedControlContainer,
} from "components/map/FloatingMapControl";
import { canZoomToLayer, zoomToLayer } from "components/map/layerExtent";
import { SNAP_PREVIEW_LAYER_NAME } from "components/map/snapping";
import { ANNOTATION_GROUP_KEY } from "components/map/annotationGroups";

// A layer property: set to false, the layer is left out of this control. A
// click's pin and outline carry it, from the map's Map Selection setting.
export const SHOW_IN_LAYER_CONTROL = "showInLayerControl";

// See LegendControl: MapControlLayout picks the corner, this only lets the
// control shrink with it.
const ControlWrapper = styled(FloatingMapControl)`
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-width: 100%;
`;

const ErrorBadge = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  color: #8a1f1f;
  background: #fdecea;
  padding: 2px 6px;
  margin-top: 3px;
  border-radius: 3px;
  font-size: 11px;
`;

const LayerControlContainer = styled.div`
  background-color: white;
  padding: ${(props) => (props.$isexpanded ? "10px" : "5px")};
  z-index: 1000;
  border: 1px solid #ccc;
  border-radius: 4px;
  /* Open, at least 13vw wide, but never wider than its column: half the
     overlay (MapControlLayout, a size container), less half the gap between
     the columns. Not a percentage -- the wrapper around this is only as wide
     as this is, so 100% of it would be this panel's own content width, and
     the floor would never apply. */
  min-width: ${(props) =>
    props.$isexpanded ? "min(13vw, calc(50cqw - 0.25rem))" : "40px"};
  max-width: 100%;
  /* Three-quarters of the MAP, not of the viewport -- see LegendControl. */
  max-height: ${(props) => props.$maxheight};
  height: ${(props) => (props.$isexpanded ? "auto" : "40px")};
  /* Shrinks to share its corner's height, never below its own toggle. */
  flex: 0 1 auto;
  min-height: 40px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-start;
  position: relative;
  overflow: ${(props) => props.$isexpanded && "auto"};
`;

const ControlButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  font-size: 18px;
`;

const ZoomButton = styled.button`
  background: none;
  border: none;
  padding: 0 2px;
  margin-left: 8px;
  cursor: pointer;
  color: #555;
  font-size: 13px;
  line-height: 1;

  &:hover:not(:disabled) {
    color: #000;
  }

  &:disabled {
    cursor: default;
    opacity: 0.35;
  }
`;

const SectionHeading = styled.b`
  display: block;
  margin-top: 10px;
  margin-bottom: 5px;
`;

// Clear of the close button, which sits over the panel's top right corner.
const Title = styled.b`
  padding-right: 1.5rem;
`;

const CloseButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  font-size: 18px;
  position: absolute;
  top: 5px;
  right: 5px;
`;

const LayersControl = ({
  updater,
  visualizationRef,
  runtimeLayerState,
  layerStatus,
  mapDivRef,
}) => {
  const [layers, setLayers] = useState([]); // [<openlayer layers>], controls what is shown in the layer controls
  const [isexpanded, setisexpanded] = useState(false); // bool, controls layer conrol menu expansion
  const [layerVisibility, setLayerVisibility] = useState({}); // {layerName: layerVisibility, ...}, controls checkbox checked value based on layer visibility
  const errorsByLayerId = runtimeLayerState?.errorsByLayerId ?? {};

  useEffect(() => {
    if (visualizationRef.current) {
      // Get layers from the map and set them in local state. The snap preview
      // only draws while the cursor is over a feature, so there is nothing for
      // its checkbox to show or hide; a layer can also ask to be left out.
      const mapLayers = visualizationRef.current
        .getLayers()
        .getArray()
        .filter(
          (layer) =>
            layer.get("name") !== SNAP_PREVIEW_LAYER_NAME &&
            layer.get(SHOW_IN_LAYER_CONTROL) !== false,
        );
      setLayers(mapLayers);

      // Update state tracking the checkbox
      setLayerVisibility(formatVisibility(mapLayers));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isexpanded, updater]);

  function formatVisibility(mapLayers) {
    // loop through mapLayers array and create an object of layername keys and visibility values
    return mapLayers.reduce((obj, layer, index) => {
      const layerName = layer.get("name") ?? `Layer ${index + 1}`;
      const layerVisible =
        layerVisibility[layerName] ?? layer.getVisible() ?? true;

      if (
        layerVisibility[layerName] !== undefined &&
        layerVisibility[layerName] !== layer.getVisible()
      ) {
        layer.setVisible(layerVisibility[layerName]);
      }

      obj[layerName] = layerVisible;
      return obj;
    }, {});
  }

  function updateVisibility(layer, layerName, checked) {
    // update openlayers layer visibility
    layer.setVisible(checked);

    // update layerVisibility state for checkbox
    const updatedLayerVisibility = JSON.parse(JSON.stringify(layerVisibility));
    updatedLayerVisibility[layerName] = checked;
    setLayerVisibility(updatedLayerVisibility);
  }

  // Annotation groups get a section of their own below the map layers. Each
  // row keeps its index in the whole list, which is what an unnamed layer's
  // fallback name (and so its visibility key) was always built from.
  const indexedLayers = layers.map((layer, index) => ({ layer, index }));
  const mapLayerRows = indexedLayers.filter(
    ({ layer }) => !layer.get(ANNOTATION_GROUP_KEY),
  );
  const annotationRows = indexedLayers.filter(({ layer }) =>
    layer.get(ANNOTATION_GROUP_KEY),
  );

  function renderLayerRow({ layer, index }) {
    const layerName = layer.get("name") ?? `Layer ${index + 1}`;
    // A layer can carry a title to show in place of its name, which
    // stays the key its visibility and status are tracked under.
    const label = layer.get("title") ?? layerName;
    const layerId = layer.get("layerId");
    // Runtime dynamic_map_layer errors are scoped to layers tagged
    // with a layerId. Static layers render only the visibility
    // checkbox, as before.
    const isRuntime = !!layerId;
    // Loading is reported by the map's banner, not here: this panel
    // is collapsed by default, so a hairline bar inside it was the
    // least visible place to say a layer is still working. Failures
    // stay, because they carry a message that only makes sense
    // against the layer it belongs to.
    //
    // One badge, from whichever source has it. The merged status is
    // where a runtime fetch's failure already arrives, so reading
    // both printed every dynamic layer's error twice; the status is
    // preferred so this panel says exactly what the banner says.
    const status = layerStatus?.[layerName];
    const statusError = status?.state === "error" ? status : null;
    const failure =
      statusError ?? (isRuntime ? errorsByLayerId[layerId] : null);

    return (
      <div
        key={index}
        style={{
          display: "flex",
          flexDirection: "column",
          marginBottom: "5px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center" }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              flex: 1,
            }}
          >
            <input
              type="checkbox"
              checked={layerVisibility[layerName]}
              onChange={(e) =>
                updateVisibility(layer, layerName, e.target.checked)
              }
              style={{ marginRight: "8px" }}
              aria-label={label + " Set Visible"}
            />
            <span>{label}</span>
          </label>
          {/* Disabled, not hidden, for a layer that cannot say
              where it is (a server-rendered WMS or ArcGIS image),
              so every row keeps the same shape. */}
          <ZoomButton
            type="button"
            aria-label={label + " Zoom to Layer"}
            title="Zoom to layer"
            disabled={!canZoomToLayer(layer)}
            onClick={() => zoomToLayer(visualizationRef.current, layer)}
          >
            <FaSearchPlus aria-hidden="true" />
          </ZoomButton>
        </div>
        {/* Message only. The map's banner reports which layers
            have failed and why; this repeats it against the layer
            it belongs to, and there is no longer any action to
            offer -- a failed layer is recovered by reloading. */}
        {failure && (
          <ErrorBadge role="alert">
            <FaExclamationTriangle aria-hidden="true" />
            <span style={{ flex: 1 }}>{failure.message}</span>
          </ErrorBadge>
        )}
      </div>
    );
  }

  return (
    <ControlWrapper mapDivRef={mapDivRef}>
      <MapSizedControlContainer
        container={LayerControlContainer}
        expanded={isexpanded}
        aria-label="Layers Control"
      >
        {isexpanded ? (
          <>
            <Title>Map Layers</Title>
            <CloseButton
              aria-label="Close Layers Control"
              onClick={() => setisexpanded(false)}
            >
              <FaTimes />
            </CloseButton>
            <div
              aria-label="Map Layers"
              style={{ marginTop: "20px", width: "100%" }}
            >
              {mapLayerRows.map(renderLayerRow)}
            </div>
            {annotationRows.length > 0 && (
              <>
                <SectionHeading>Annotations</SectionHeading>
                <div aria-label="Annotations" style={{ width: "100%" }}>
                  {annotationRows.map(renderLayerRow)}
                </div>
              </>
            )}
          </>
        ) : (
          // Collapsed control - show the layers icon button
          <ControlButton
            aria-label="Show Layers Control"
            onClick={() => setisexpanded(true)}
          >
            <FaLayerGroup />
          </ControlButton>
        )}
      </MapSizedControlContainer>
    </ControlWrapper>
  );
};

LayersControl.propTypes = {
  updater: PropTypes.bool, // a boolean that switches when layers are updated
  visualizationRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
  // Runtime dynamic_map_layer state bundle passed down from MapComponent
  // (wired by MapVisualization from Unit 5's useRuntimeLayerFetcher).
  // Undefined for dataviewer / legacy maps.
  runtimeLayerState: PropTypes.shape({
    errorsByLayerId: PropTypes.object,
  }),
  // Load state for every layer whose source is read in the browser, keyed on
  // layer name. These carry no backend request, so they cannot use the progress
  // channel above. Only failures whose kind `isRetryable` get a retry button.
  layerStatus: PropTypes.objectOf(
    PropTypes.shape({
      state: PropTypes.string,
      message: PropTypes.string,
      kind: PropTypes.string,
    }),
  ),
  /** The map div this control belongs to, for the map-relative height cap. */
  mapDivRef: PropTypes.shape({ current: PropTypes.any }),
};

export default LayersControl;
