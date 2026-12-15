import PropTypes from "prop-types";
import { useShapefileDiscovery } from "components/modals/MapLayer/shapefileDiscovery";
import useSourceArgumentDiscovery from "components/modals/MapLayer/sourceArgumentDiscovery";
import Modal from "react-bootstrap/Modal";
import styled from "styled-components";
import Button from "react-bootstrap/Button";
import {
  useState,
  useRef,
  useContext,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import Alert from "react-bootstrap/Alert";
import Tab from "react-bootstrap/Tab";
import Tabs from "react-bootstrap/Tabs";
import { v4 as uuidv4 } from "uuid";
import LayerPane from "components/modals/MapLayer/LayerPane";
import SourcePane from "components/modals/MapLayer/SourcePane";
import LegendPane from "components/modals/MapLayer/LegendPane";
import AttributesPane from "components/modals/MapLayer/AttributesPane";
import StylePane, {
  supportsStyling,
  supportsVectorStyling,
} from "components/modals/MapLayer/StylePane";
import LabelsPane from "components/modals/MapLayer/LabelsPane";
import PopupConfigPane from "components/modals/MapLayer/PopupConfigPane";
import PopupLayoutEditor from "components/modals/MapLayer/PopupLayoutEditor";
import { useDiscardSecretsEntered } from "components/inputs/SecretInput";
import {
  AppContext,
  GridItemContext,
  LayoutContext,
  TabContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import {
  buildDecorationLayerEntry,
  isDecorationSourceType,
} from "components/map/decorationLayers";
import { ANNOTATION_SOURCE_TYPE } from "components/map/annotations";
import { LINKED_EXTENT_SOURCE_TYPE } from "components/map/linkedExtent";
import LinkedExtentsPane from "components/modals/MapLayer/LinkedExtentsPane";
import AnnotationsPane from "components/modals/MapLayer/AnnotationsPane";
import { POPUP_TAB_ID } from "components/map/viewGroup";
import {
  sourcePropertiesOptions,
  layerPropType,
  legendPropType,
  sourcePropType,
  attributePropsPropType,
  saveLayerJSON,
  hasLegend,
  dynamicLayerPlaceholderGeoJSON,
} from "components/map/utilities";
import {
  resolveTablePopupType,
  isHoverEnabled,
} from "components/map/popupAttributes";
import {
  isClassStyleMode,
  isRampBoundSet,
  isUsableClass,
  rasterStyleSettings,
} from "components/map/geoTIFFStyle";
import {
  removeEmptyValues,
  removeEmptyLayerProps,
  checkRequiredKeys,
} from "components/modals/utilities";
import {
  dataRequestArgs,
  findSelectOptionByValue,
  pendingSecretArgs,
  updateObjectWithVariableInputs,
} from "components/visualizations/utilities";
import { useMapContext } from "components/contexts/MapContext";
import { getDynamicLayerSourceType } from "components/modals/MapLayer/runtimeLayerSource";
import Select from "react-select";
import appAPI from "services/api/app";
import "components/modals/wideModal.css";
import "components/modals/MapLayer/extentDrawHidden.css";

const StyledModalHeader = styled(Modal.Header)`
  height: 7%;
`;

// DataViewer.css, loaded with the app, makes every .tab-content and .tab-pane
// as tall as its parent and scrollable. Here the parent is this body, so the
// tab content was a whole body tall but sat below the tab headers: the tab
// scrolled, and the body scrolled again by the headers' height to show the
// tab's bottom. As a column, the body keeps the headers in place and gives the
// tab content only the space beneath them, so the shown tab is the one thing
// that scrolls.
const StyledModalBody = styled(Modal.Body)`
  max-height: 70vh;
  height: 70vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;

  & > .tab-content {
    flex: 1 1 auto;
    min-height: 0;
    height: auto;
    overflow-y: auto;
  }
`;

// Laid over the Layer Templates row rather than in the footer's flow, so a
// message never moves the buttons, and no wider than that row, so it never
// covers them. Nor taller than the footer: its padding and margins leave 1rem
// above and below the row, and the alert takes all but 0.25rem of each, so a
// longer message scrolls inside it, beneath the close button. Padded like the
// buttons beside it, which leaves room for two lines; the close button is
// centred on the first.
const StyledAlert = styled(Alert)`
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  margin: 0;
  padding-top: 0.375rem;
  padding-bottom: 0.375rem;
  max-height: calc(100% + 1.5rem);
  display: flex;
  flex-direction: column;

  .btn-close {
    padding-top: 0.625rem;
    padding-bottom: 0.625rem;
  }
`;

// A long unbroken word, such as a URL in a template's error, would otherwise
// set the alert's narrowest width and push it over the buttons.
const AlertMessage = styled.div`
  min-height: 0;
  overflow-y: auto;
  overflow-wrap: anywhere;
`;

const FooterContent = styled.div`
  display: flex;
  justify-content: space-between; /* spreads items out */
  align-items: center;
  width: 100%;
  gap: 1rem;
  flex-wrap: wrap; /* allows responsiveness */
`;

const LeftGroup = styled.div`
  flex: 1;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  position: relative;
`;

const RightGroup = styled.div`
  display: flex;
  gap: 0.5rem;
  align-items: center;
`;

/**
 * The saved style of a raster layer (GeoTIFF or Zarr, static or dynamic): the
 * editor's ramp settings, and only those.
 *
 * Never a compiled OpenLayers style. That depends on the file -- its nodata, its
 * value range -- so it is compiled each time the layer loads (applyAutoRamp in
 * components/map/ModuleLoader.js), and for a dynamic layer per fetch.
 *
 * A class table is saved only when it has a class that can be drawn, and then
 * in place of the range; the ramp name is kept beside it so switching back to a
 * ramp does not lose the chosen palette. Each bound is independent: a set one
 * pins that end of the ramp, an empty one is resolved from the file. Values keep
 * the type the editor's inputs give them, so bounds are saved as numeric
 * strings. The mask is not here: it is a source property, edited on the
 * Source pane and saved as `source.props.mask_below`, because the Zarr reader
 * writes it into the slice's alpha band as it reads -- it describes the data
 * being read, not how the result is coloured.
 *
 * @param {object} rasterStyle The editor's raster style settings.
 * @returns {object} `{rampName?, rampMin?, rampMax?, rampReverse?, styleMode?,
 *   classes?, fallbackColor?}`, empty when nothing is set.
 */
export function buildRasterStyleSettings(rasterStyle) {
  const {
    rampName,
    rampMin,
    rampMax,
    rampReverse,
    styleMode,
    classes,
    fallbackColor,
  } = rasterStyle ?? {};
  const style = {};
  const hasRampName = typeof rampName === "string" && rampName.trim() !== "";
  const usableClasses = (classes ?? []).filter(isUsableClass);

  if (isClassStyleMode(styleMode) && usableClasses.length > 0) {
    style.styleMode = styleMode;
    style.classes = usableClasses;
    if (fallbackColor) style.fallbackColor = fallbackColor;
    if (hasRampName) style.rampName = rampName;
    if (rampReverse === true) style.rampReverse = true;
  } else if (hasRampName) {
    style.rampName = rampName;
    if (isRampBoundSet(rampMin)) style.rampMin = rampMin;
    if (isRampBoundSet(rampMax)) style.rampMax = rampMax;
    // Kept only when set, so an unreversed layer's config is unchanged from
    // before this option existed.
    if (rampReverse === true) style.rampReverse = true;
  }
  return style;
}

/**
 * The saved source of a dynamic GeoTIFF layer: its source props with no URL,
 * since each plugin fetch names the file. Its styling is its saved style (see
 * buildRasterStyleSettings), not part of its source.
 *
 * @param {object} validSourceProps The editor's source props with empty values
 *   removed.
 * @returns {object} `{type: "GeoTIFF", props}`.
 */
export function buildRuntimeRasterSource(validSourceProps) {
  // eslint-disable-next-line no-unused-vars
  const { url, ...props } = validSourceProps ?? {};
  return { type: "GeoTIFF", props };
}

export function rekeyAttributeMapToLayer(map, targetLayerName) {
  if (!map || typeof map !== "object" || !targetLayerName) return map;
  const keys = Object.keys(map);
  if (keys.length !== 1 || keys[0] === targetLayerName) return map;
  return { [targetLayerName]: map[keys[0]] };
}

// Rekey all attribute-map entries under attributeProps to targetLayerName.
export function normalizeAttributePropsForLayer(
  attributeProps,
  targetLayerName,
) {
  if (!targetLayerName) return attributeProps;
  return {
    ...attributeProps,
    variables: rekeyAttributeMapToLayer(
      attributeProps?.variables,
      targetLayerName,
    ),
    omitted: rekeyAttributeMapToLayer(attributeProps?.omitted, targetLayerName),
    aliases: rekeyAttributeMapToLayer(attributeProps?.aliases, targetLayerName),
    order: rekeyAttributeMapToLayer(attributeProps?.order, targetLayerName),
    hover: rekeyAttributeMapToLayer(attributeProps?.hover, targetLayerName),
    omittedHover: rekeyAttributeMapToLayer(
      attributeProps?.omittedHover,
      targetLayerName,
    ),
  };
}

export function renameLayerInAttributeProps(attributeProps, oldName, newName) {
  if (!oldName || !newName || oldName === newName) return attributeProps;
  const renameKey = (map) => {
    if (!map || typeof map !== "object" || !(oldName in map)) return map;
    const { [oldName]: value, ...rest } = map;
    return { ...rest, [newName]: value };
  };
  return {
    ...attributeProps,
    variables: renameKey(attributeProps?.variables),
    omitted: renameKey(attributeProps?.omitted),
    aliases: renameKey(attributeProps?.aliases),
    order: renameKey(attributeProps?.order),
    hover: renameKey(attributeProps?.hover),
    omittedHover: renameKey(attributeProps?.omittedHover),
  };
}

// A vector layer can be drawn to an intermediate canvas and re-blitted while
// panning rather than redrawing every feature each frame. Only the plain
// vector class has that alternative, so the upgrade applies there and leaves
// every other layer type alone.
const STATIC_IMAGE_SOURCE_TYPE = "Static Image";

export const applyRenderAsImage = (type, props) =>
  props?.renderAsImage && type === "VectorLayer" ? "VectorImageLayer" : type;

export const getLayerType = (sourceType) => {
  if (sourceType === "GeoTIFF" || sourceType === "Zarr") return "WebGLTile";
  // Explicit rather than left to the fallthrough below. "Shapefile" happens to
  // match none of the substring tests, so it would reach VectorLayer anyway --
  // but a label variant like "Zipped Shapefile Tile" would silently route to the
  // wrong layer class with no error. The label is load-bearing, and it is also
  // persisted user data: renaming one costs a migration over every dashboard.
  if (sourceType === "Shapefile") return "VectorLayer";
  // Same reasoning: "Linked Extents" contains no keyword, but the mapping is
  // load-bearing -- both decoration types must stay in every vector branch.
  if (isDecorationSourceType(sourceType)) return "VectorLayer";
  if (sourceType.includes("Vector")) return "VectorTileLayer";
  if (sourceType.includes("Raster")) return "WebGLTile";
  if (sourceType.includes("Tile")) return "TileLayer";
  if (sourceType.includes("Image") || sourceType.includes("WMS"))
    return "ImageLayer";
  return "VectorLayer";
};

const MapLayerModal = ({
  showModal,
  handleModalClose,
  addMapLayer,
  layerInfo,
  visualizationRef,
  mapExtent,
}) => {
  const [tabKey, setTabKey] = useState("layer");
  const [errorMessage, setErrorMessage] = useState(null);
  const [sourceProps, setSourceProps] = useState(layerInfo.sourceProps ?? {});
  const [layerProps, setLayerProps] = useState(layerInfo.layerProps ?? {});
  const [attributeProps, setAttributeProps] = useState(
    layerInfo.attributeProps ?? {},
  );
  // The popup type the layer had when the editor opened it, which keeps a
  // layer that hides every field only to update its variable inputs answering
  // the event that drives them (see AttributesPane). Read here rather than in
  // the pane: the Attributes pane remounts when the source moves to a type
  // without that tab and back, and would read props already edited by then. A
  // template or plugin scaffold replaces the layer's popup settings wholesale,
  // so loading one counts as opening the layer it describes.
  const [openedPopupType, setOpenedPopupType] = useState(() =>
    resolveTablePopupType(layerInfo.attributeProps ?? {}),
  );
  const [style, setStyle] = useState(layerInfo.style);
  // A raster's style is its ramp settings rather than a style JSON, so it is
  // edited apart from `style`, in the shape it is saved in. A saved style that
  // carries no settings -- every non-raster layer's -- reads as none.
  const [rasterStyle, setRasterStyle] = useState(() =>
    rasterStyleSettings(layerInfo.style),
  );
  const [legend, setLegend] = useState(layerInfo.legend);
  const [popupConfig, setPopupConfig] = useState(layerInfo.popupConfig ?? null);
  // Label configuration is stored at `configuration.labels`, a sibling of
  // `style`, and AddMapLayer's edit path loads it from there. It is held as its
  // own slice so the save path can write it past the empty-value pruning that
  // would otherwise strip a size or zoom floor of 0.
  const [labels, setLabels] = useState(layerInfo.labels ?? null);
  // An Annotations layer's defaults and items, stored at
  // `configuration.annotations` beside `style` for the same reason.
  const [annotations, setAnnotations] = useState(
    layerInfo.annotations ?? { defaults: {}, items: [] },
  );
  // A Linked Extents layer's outline style, at `configuration.linkedExtentStyle`.
  const [linkedExtentStyle, setLinkedExtentStyle] = useState(
    layerInfo.linkedExtentStyle ?? {},
  );
  const [selectedOption, setSelectedOption] = useState(null);
  // Hidden, not closed, while the author works on the preview map -- drawing a
  // static image's extent or editing annotations -- so its state survives.
  const [hiddenForMapEdit, setHiddenForMapEdit] = useState(false);
  const [showLayoutEditor, setShowLayoutEditor] = useState(false);
  const legendContainerRef = useRef(null);
  const styleContainerRef = useRef(null);
  const labelsContainerRef = useRef(null);
  const annotationsContainerRef = useRef(null);
  const outlineContainerRef = useRef(null);
  const { mapLayerTemplates, dynamicMapLayers } = useContext(AppContext);
  const {
    uuid,
    editable: hostDashboardEditable,
    pendingSecrets,
    discardPendingSecrets,
  } = useContext(LayoutContext);
  const { variableInputValues, variableInputDateFormats } = useContext(
    VariableInputsContext,
  );
  // What the editor's plugin requests name besides the dashboard: the Map tile
  // the layer belongs to, on a tab or in a layer popup, and the layer, once it
  // has been saved -- the server has no layer by a new one's id yet.
  const { gridItemUUID } = useContext(GridItemContext) ?? {};
  const savedLayerId = layerInfo?.layerProps?.layerId;
  // The layerId a dynamic layer is saved with. A new one is given its id now,
  // not when first saved, so a secret entered before then is pending under
  // the id the layer is saved with (see DashboardLoader).
  const [draftLayerId] = useState(uuidv4);
  const layerId = (savedLayerId ?? layerProps?.layerId) || draftLayerId;
  const discardSecretsEntered = useDiscardSecretsEntered();
  const mapContext = useMapContext();
  // The popup layout editor and the runtime popup modal both mount their reused
  // dashboard layout under a synthetic tab, and this modal is opened from inside
  // that subtree -- so the same signal MapExtent reads reaches the layer editor
  // through context. Feature references inside a popup resolve against the
  // feature that opened it, so a per-feature label there has no coherent
  // meaning and the tab is hidden rather than silently mis-resolving.
  const activeTabId = useContext(TabContext)?.activeTabId;
  const inPopupLayout = activeTabId === POPUP_TAB_ID;
  // Whether the layer saves as a dynamic plugin layer -- the one test saveLayer
  // uses, so the Layer tab offers Zoom To Layer On Change on every layer the
  // runtime fetcher will read, whatever its type. Read from the picked
  // source type rather than `layerProps.pluginSource`, which a new layer has
  // only once saved. The type is checked first because findSelectOptionByValue
  // asked for undefined matches an option group, which has no value.
  const isDynamicLayer =
    !!sourceProps?.type &&
    !!findSelectOptionByValue(dynamicMapLayers, sourceProps.type);
  // The secrets entered for this layer's plugin and not saved, which every
  // preview of it runs with: Fetch defaults, and the Style and Attributes
  // tabs' field discovery. Kept as text, so a preview reruns only when this
  // layer's own change.
  const layerSecretKey = JSON.stringify(
    isDynamicLayer
      ? pendingSecretArgs(pendingSecrets, {
          tile: gridItemUUID,
          layer: layerId,
          source: sourceProps?.source,
        })
      : {},
  );
  // The source props the previews read: the editor's, with those secrets in
  // the plugin args and no blank secret arg (see dataRequestArgs). Never
  // saved; saveLayer reads `sourceProps`.
  const previewSourceProps = useMemo(() => {
    if (!isDynamicLayer) return sourceProps;
    const args = dataRequestArgs({
      rawArgs: sourceProps.args,
      resolvedArgs: sourceProps.args,
      argTypes: findSelectOptionByValue(dynamicMapLayers, sourceProps.type)
        ?.args,
      kind: "layer",
      allArgs: true,
    });
    return { ...sourceProps, args: { ...args, ...JSON.parse(layerSecretKey) } };
  }, [isDynamicLayer, sourceProps, dynamicMapLayers, layerSecretKey]);
  // Same predicate the Style tab uses to decide a source carries per-feature
  // vector geometry. Rasters, tiles and WMS images have no features to label.
  // Annotations and Linked Extents draw what the author places, not data, so
  // the data-styling, legend and popup tabs have nothing to configure.
  const isDecoration = isDecorationSourceType(sourceProps?.type);
  const isAnnotations = sourceProps?.type === ANNOTATION_SOURCE_TYPE;
  const isLinkedExtents = sourceProps?.type === LINKED_EXTENT_SOURCE_TYPE;
  // A static image is a picture placed on the map: it has no features to
  // style, label, query or open a popup on, and no service legend to read.
  const isStaticImage = sourceProps?.type === STATIC_IMAGE_SOURCE_TYPE;
  // The Style, Legend and popup tabs configure data; these layers have none.
  const showDataTabs = !isDecoration && !isStaticImage;
  // Image services, tiles and KML draw the styling they were published with,
  // so for them the Style tab would only say it has nothing to offer.
  const showStyleTab =
    showDataTabs && supportsStyling(sourceProps, dynamicMapLayers);
  const showLabelsTab =
    !isDecoration &&
    !inPopupLayout &&
    supportsVectorStyling(sourceProps, dynamicMapLayers);

  // Field discovery for a shapefile source, held here rather than in either pane
  // because both read from it. The modal already hoists every pane's state, so a
  // new context would buy nothing -- and one read serves both panes instead of
  // each paying for its own download.
  const shapefileDiscovery = useShapefileDiscovery({
    sourceProps,
    layerName: layerProps?.name,
    variableInputValues,
    variableInputDateFormats,
    style,
    attributeProps,
    popupConfig,
  });

  // Argument discovery sits at the same level and for the same reason: the
  // source pane renders the controls, but the state has to outlive a single
  // pane render or a list read once would be read again on the next keystroke.
  const argumentDiscovery = useSourceArgumentDiscovery({
    sourceProps,
    variableInputValues,
    variableInputDateFormats,
  });

  const onRequestHideModal = useCallback(() => {
    setHiddenForMapEdit(true);
  }, []);

  const handleLayerPropsChange = useCallback((updater) => {
    setLayerProps((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (prev?.name && next?.name && prev.name !== next.name) {
        setAttributeProps((prevAttr) =>
          renameLayerInAttributeProps(prevAttr, prev.name, next.name),
        );
      }
      return next;
    });
  }, []);

  // When drawnExtent arrives, re-show modal and update sourceProps
  useEffect(() => {
    if (!mapContext?.drawnExtent || !hiddenForMapEdit) return;

    const extent = mapContext.drawnExtent;
    const projection =
      visualizationRef?.current?.getView()?.getProjection()?.getCode() ||
      "EPSG:3857";

    setSourceProps((prev) => ({
      ...prev,
      props: {
        ...prev.props,
        imageExtent: extent.map((v) => v.toFixed(2)).join(", "),
        projection: projection,
      },
    }));

    setHiddenForMapEdit(false);
    mapContext.setDrawnExtent(null);
  }, [mapContext?.drawnExtent, hiddenForMapEdit, mapContext, visualizationRef]);

  // When the map edit ends with nothing to hand back (the user cancelled), re-show
  // the modal. An annotation session's Done hands back items, picked up below.
  useEffect(() => {
    if (
      hiddenForMapEdit &&
      !mapContext?.extentDrawMode &&
      !mapContext?.annotationEditSession &&
      !mapContext?.editedAnnotations
    ) {
      setHiddenForMapEdit(false);
    }
  }, [
    mapContext?.extentDrawMode,
    mapContext?.annotationEditSession,
    mapContext?.editedAnnotations,
    hiddenForMapEdit,
  ]);

  // An annotation session's Done: its items replace the draft's. The draft is
  // still only the modal's -- nothing reaches the dashboard until Save.
  useEffect(() => {
    if (!mapContext?.editedAnnotations || !hiddenForMapEdit) return;
    const items = mapContext.editedAnnotations;
    setAnnotations((previous) => ({ ...previous, items }));
    setHiddenForMapEdit(false);
    mapContext.setEditedAnnotations(null);
  }, [mapContext?.editedAnnotations, hiddenForMapEdit, mapContext]);

  // Start drawing on the preview map. Only offered where a MapContext exists:
  // the DataViewer mounts one, so this is the only place a session can start.
  const startAnnotationSession = mapContext?.setAnnotationEditSession
    ? () => {
        mapContext.setEditedAnnotations(null);
        mapContext.setAnnotationEditSession({
          // The saved layer drawn on the preview, hidden for the session. A
          // layer not saved yet has none.
          layerName: layerInfo.layerProps?.name ?? null,
          defaults: annotations.defaults ?? {},
          items: annotations.items ?? [],
        });
        setHiddenForMapEdit(true);
      }
    : undefined;

  async function saveLayer() {
    setErrorMessage(null);
    if (!sourceProps.type || !layerProps.name) {
      setErrorMessage(
        "Layer type and name must be provided in the configuration pane.",
      );
      return;
    }

    const isRuntime = isDynamicLayer;
    const isRuntimeGeoTIFF =
      isRuntime &&
      getDynamicLayerSourceType(dynamicMapLayers, sourceProps) === "GeoTIFF";

    const { layerVisibility, ...layerProperties } = layerProps;
    const validSourceProps = removeEmptyValues(sourceProps.props);
    // Layer props keep numeric 0 (snapSublayer: 0 is an explicit override),
    // which removeEmptyValues' truthy filter would silently strip on save.
    const validLayerProps = removeEmptyLayerProps(layerProperties);
    // The copy that rode in on `layerProps` is stale the moment the Labels tab
    // is touched, and it has already been through the pruning above. The live
    // slice is written back onto `configuration.props` below instead.

    if (!isRuntime) {
      const missingRequiredProps = checkRequiredKeys(
        sourcePropertiesOptions[sourceProps.type]?.required,
        validSourceProps,
      );
      if (missingRequiredProps.length > 0) {
        setErrorMessage(
          `Missing required ${missingRequiredProps} arguments. Please check the configuration and try again.`,
        );
        return;
      }

      if (sourceProps.type === "Vector Tile") {
        validSourceProps.urls = validSourceProps.urls.split(",");
      }
    }

    if (isDecorationSourceType(sourceProps.type)) {
      addLayerAndClose(
        buildDecorationLayerEntry({
          sourceType: sourceProps.type,
          layerProps: validLayerProps,
          layerVisibility,
          annotations,
          linkedExtentStyle,
        }),
      );
      return;
    }

    let mapConfiguration;
    if (isRuntime) {
      mapConfiguration = {
        configuration: {
          type: isRuntimeGeoTIFF
            ? "WebGLTile"
            : applyRenderAsImage("VectorLayer", validLayerProps),
          props: {
            ...validLayerProps,
            layerId,
            source: isRuntimeGeoTIFF
              ? buildRuntimeRasterSource(validSourceProps)
              : {
                  type: "GeoJSON",
                  props: {},
                  geojson: dynamicLayerPlaceholderGeoJSON(),
                },
            pluginSource: {
              source: sourceProps.source,
              args: sourceProps.args,
            },
          },
        },
      };
    } else {
      mapConfiguration = {
        configuration: {
          type: applyRenderAsImage(
            getLayerType(sourceProps.type),
            validLayerProps,
          ),
          props: {
            ...validLayerProps,
            source: {
              type: sourceProps.type,
              props: validSourceProps,
            },
          },
        },
      };
    }

    // Only the Layer and Source tabs are offered for a static image, so only
    // what they set is saved: a legend, style or popup kept from an older
    // config could no longer be seen or removed. Nothing to query, either.
    if (isStaticImage) {
      if (layerVisibility === false) {
        mapConfiguration.configuration.layerVisibility = false;
      }
      mapConfiguration.tablePopupType = "none";
      addLayerAndClose(mapConfiguration);
      return;
    }

    const minAttributeVariables = removeEmptyValues(
      attributeProps.variables ?? {},
    );

    const minAttributeAliases = removeEmptyValues(attributeProps.aliases ?? {});

    if (layerVisibility === false) {
      mapConfiguration.configuration.layerVisibility = false;
    }

    if (Object.keys(minAttributeAliases).length > 0) {
      mapConfiguration.attributeAliases = attributeProps.aliases;
    }

    if (Object.keys(minAttributeVariables).length > 0) {
      mapConfiguration.attributeVariables = minAttributeVariables;
    }

    if (Object.keys(attributeProps.omitted ?? []).length > 0) {
      mapConfiguration.omittedPopupAttributes = attributeProps.omitted;
    }

    // Hover's list is saved only while hover is on. It lists every sublayer,
    // empty lists included, and the gate below keeps such a map: which key is
    // present is what tells the runtime how to read it (see
    // hoverFieldFilter). A hover layer that never had either key -- one saved
    // before hover had a list of its own and not re-read in the Attributes
    // tab since -- keeps reading the click table's omitted fields.
    if (isHoverEnabled(attributeProps)) {
      if (Object.keys(attributeProps.hover ?? {}).length > 0) {
        mapConfiguration.hoverPopupAttributes = attributeProps.hover;
      }
      if (Object.keys(attributeProps.omittedHover ?? {}).length > 0) {
        mapConfiguration.omittedHoverAttributes = attributeProps.omittedHover;
      }
    }

    // Gated on its own rather than riding on the alias check: a layer whose
    // aliases are all blank saves no alias map, but its row order still counts.
    const attributeOrder = Object.fromEntries(
      Object.entries(attributeProps.order ?? {}).filter(
        ([, fields]) => Array.isArray(fields) && fields.length > 0,
      ),
    );
    if (Object.keys(attributeOrder).length > 0) {
      mapConfiguration.attributeOrder = attributeOrder;
    }

    const resolvedTablePopupType = resolveTablePopupType(attributeProps);
    if (resolvedTablePopupType !== "click") {
      mapConfiguration.tablePopupType = resolvedTablePopupType;
    }

    // "No Legend" is an empty object; save nothing rather than an empty legend.
    if (hasLegend(legend)) {
      if (typeof legend === "object" && Object.keys(legend).length > 0) {
        if (legend.title === "") {
          setErrorMessage(
            "Provide a legend title if showing a legend for this layer",
          );
          return;
        }

        //check if any key in the object is empty
        const hasEmptyValues = (obj) => {
          return Object.values(obj).some(
            (value) => value === "" || value === null || value === undefined,
          );
        };

        if (legend.items.some(hasEmptyValues)) {
          setErrorMessage(
            "All Legend Items must have a label, color, and symbol",
          );
          return;
        }
      }
      mapConfiguration.legend = legend;
    }

    if (!isRuntime && sourceProps.type === "GeoJSON") {
      const geoStr = (sourceProps.geojson ?? "").trim();
      const isJsonBody = geoStr.startsWith("{") || geoStr.startsWith("[");
      // The map loads JSON text, or a URL, which it tells apart by the "/" in
      // it. Anything else it would ask the server for as one of the
      // dashboard's stored files -- names only an upload hands out -- so the
      // layer would only fail later, as the map loads. The one such name kept
      // is the layer's own, still there while the Source tab is downloading
      // it, or when that download failed -- and, for a layer saved before this
      // check, whatever it was saved with, which the Source tab never showed.
      const savedGeoJSON = layerInfo?.sourceProps?.geojson;
      const isSavedFile =
        typeof savedGeoJSON === "string" &&
        savedGeoJSON !== "" &&
        geoStr === savedGeoJSON;
      if (!isJsonBody && !geoStr.includes("/") && !isSavedFile) {
        setErrorMessage("Enter GeoJSON, or a URL to a GeoJSON file.");
        return;
      }
      mapConfiguration.configuration.props.source.props = {};
      if (isJsonBody) {
        const apiResponse = await saveLayerJSON({
          stringJSON: sourceProps.geojson,
          check_crs: true,
          dashboard_uuid: uuid,
        });
        if (!apiResponse.success) {
          setErrorMessage(
            apiResponse.message ??
              "Failed to upload the json data. Check logs for more information.",
          );
          return;
        }
        mapConfiguration.configuration.props.source.geojson =
          apiResponse.filename;
      } else {
        mapConfiguration.configuration.props.source.geojson = geoStr;
      }
    }

    const isRasterLayer =
      isRuntimeGeoTIFF ||
      (!isRuntime &&
        (sourceProps.type === "GeoTIFF" || sourceProps.type === "Zarr"));
    // The layer's own stored style file, still named here while the Style tab
    // is downloading it or when that download failed, is kept as saved, as
    // the Source tab keeps its own: sent on to the save, a bare name would be
    // fetched as an address and refused.
    const styleText = typeof style === "string" ? style.trim() : "";
    const isOwnStoredStyle =
      styleText !== "" &&
      style === layerInfo.style &&
      !styleText.includes("/") &&
      !styleText.startsWith("{") &&
      !styleText.startsWith("[");
    if (isRasterLayer) {
      // The ramp settings are the whole saved style. The compiled OpenLayers
      // style, and the `normalize`/`interpolate` source behavior that goes with
      // it, are derived from them each time the layer loads.
      const rasterStyleToSave = buildRasterStyleSettings(rasterStyle);
      // The Style tab defaults a raster's ramp to turbo as it mounts, so by
      // the time this runs there is always at least a ramp name to save. The
      // guard keeps an empty `style` key out of the saved config if that ever
      // stops being true.
      // istanbul ignore else -- unreachable; see above
      if (Object.keys(rasterStyleToSave).length > 0) {
        mapConfiguration.configuration.style = rasterStyleToSave;
      }
    } else if (showStyleTab && isOwnStoredStyle) {
      mapConfiguration.configuration.style = style;
    } else if (showStyleTab && style && style !== "{}") {
      // Only a source with a Style tab saves a style: one left over from an
      // earlier source type could no longer be seen or removed.
      const apiResponse = await saveLayerJSON({
        stringJSON: style,
        dashboard_uuid: uuid,
      });
      if (!apiResponse.success) {
        setErrorMessage(
          apiResponse.message ??
            "Failed to upload the json data. Check logs for more information.",
        );
        return;
      }
      mapConfiguration.configuration.style = apiResponse.filename;
    }

    // Popup config rides along with the rest of the layer config in
    // mapConfiguration. It's stored as JSON inside the parent Map gridItem's
    // args_string — no separate API call, no premature persistence. Edits
    // discard cleanly if the user cancels the dashboard save.
    if (popupConfig) {
      mapConfiguration.popupConfig = popupConfig;
    }

    // Written onto `configuration.labels`, past `removeEmptyLayerProps`: a
    // label size or a zoom floor of 0 is a value the author set, and the flat
    // pruning above drops nested objects' falsy members. AddMapLayer's edit
    // path reads it back from the same key.
    if (labels && typeof labels === "object") {
      mapConfiguration.configuration.labels = labels;
    }

    addLayerAndClose(mapConfiguration);
  }

  // The secrets entered here stay pending until the dashboard is saved, but
  // for those entered for a plugin the layer no longer has: another plugin,
  // a template's source or any layer that is not a dynamic one.
  function addLayerAndClose(entry) {
    discardPendingSecrets?.({
      tile: gridItemUUID,
      layer: layerId,
      keepSource: isDynamicLayer ? sourceProps.source : null,
    });
    addMapLayer(entry);
    handleModalClose();
  }

  // Closing without saving discards every setting changed here, the secrets
  // entered with them.
  function closeWithoutSaving() {
    discardSecretsEntered();
    handleModalClose();
  }

  const onLayoutChange = async (e) => {
    setSelectedOption(e);
    const apiResponse = await appAPI.getVisualizationData({
      dashboard: uuid,
      tile: gridItemUUID,
      layer: savedLayerId,
      source: e.source,
      args: {},
      // The layer editor is an editor's, so its requests run as sent.
      allArgs: true,
    });

    if (!apiResponse.success) {
      setErrorMessage(
        apiResponse.data?.error ?? "Failed to load layer template. Check logs.",
      );
      return;
    }

    const attributeVariables = apiResponse.data.attributeVariables ?? {};
    const attributeAliases = apiResponse.data.attributeAliases ?? {};
    const omittedPopupAttributes =
      apiResponse.data.omittedPopupAttributes ?? {};
    const attributeOrder = apiResponse.data.attributeOrder ?? {};
    const layerTablePopupType = resolveTablePopupType(apiResponse.data);
    const updatedLayerProps = Object.fromEntries(
      Object.entries(apiResponse.data.configuration.props).filter(
        ([key]) => key !== "source",
      ),
    );
    updatedLayerProps.layerVisibility =
      apiResponse.data.configuration.layerVisibility;

    setSourceProps(apiResponse.data.configuration.props.source);
    setLayerProps(updatedLayerProps);
    // A template may ship its own labels; they belong in the Labels tab
    // rather than left buried in the configuration where nothing renders them.
    setLabels(apiResponse.data.configuration.labels ?? null);

    const effectiveName = layerProps?.name || updatedLayerProps.name;
    setOpenedPopupType(layerTablePopupType);
    setAttributeProps(
      normalizeAttributePropsForLayer(
        {
          variables: attributeVariables,
          omitted: omittedPopupAttributes,
          aliases: attributeAliases,
          order: attributeOrder,
          // Left undefined when the template has none, as AddMapLayer leaves
          // a saved layer's: an empty map would read as a hover list that
          // shows nothing, where a missing one falls back to the click list.
          hover: apiResponse.data.hoverPopupAttributes,
          omittedHover: apiResponse.data.omittedHoverAttributes,
          tablePopupType: layerTablePopupType,
        },
        effectiveName,
      ),
    );
    setStyle(apiResponse.data.configuration.style);
    setRasterStyle(rasterStyleSettings(apiResponse.data.configuration.style));
    setLegend(apiResponse.data.legend);
  };

  // `isCurrent` says whether this request is still the Source tab's newest: a
  // reply that a newer request, or another plugin picked, has replaced
  // applies nothing.
  const fetchPluginDefaults = useCallback(
    async (source, args, isCurrent) => {
      try {
        const resolvedArgs = updateObjectWithVariableInputs({
          args,
          variableInputs: variableInputValues,
          variableInputDateFormats,
        });
        const apiResponse = await appAPI.getVisualizationData({
          dashboard: uuid,
          tile: gridItemUUID,
          layer: savedLayerId,
          source,
          args: {
            ...dataRequestArgs({
              rawArgs: args,
              resolvedArgs,
              argTypes: findSelectOptionByValue(
                dynamicMapLayers,
                source,
                "source",
              )?.args,
              kind: "layer",
              allArgs: true,
            }),
            ...pendingSecretArgs(pendingSecrets, {
              tile: gridItemUUID,
              layer: layerId,
              source,
            }),
          },
          allArgs: true,
        });
        if (!isCurrent()) return { success: false };
        if (!apiResponse.success) {
          return {
            success: false,
            error:
              apiResponse.data?.error ??
              "Failed to fetch plugin defaults. Check logs.",
          };
        }
        const scaffold = apiResponse.data ?? {};
        const config = scaffold.configuration ?? {};
        const attributeVariables = scaffold.attributeVariables ?? {};
        const attributeAliases = scaffold.attributeAliases ?? {};
        const omittedPopupAttributes = scaffold.omittedPopupAttributes ?? {};
        const scaffoldTablePopupType = resolveTablePopupType(scaffold);

        const updatedLayerProps = Object.fromEntries(
          Object.entries(config.props ?? {}).filter(
            ([key]) => key !== "source" && key !== "pluginSource",
          ),
        );
        if (config.layerVisibility !== undefined) {
          updatedLayerProps.layerVisibility = config.layerVisibility;
        }

        const effectiveName = layerProps?.name || updatedLayerProps.name;
        setLayerProps((prev) => ({
          ...updatedLayerProps,
          name: effectiveName,
          layerId: prev?.layerId,
        }));
        // Same reason as the template path: a plugin-supplied label config
        // has to be editable in the Labels tab.
        setLabels(config.labels ?? null);

        // The row order is the author's, not the plugin's: no plugin supplies
        // one, and the Attributes table is not re-read here, so it keeps
        // showing the author's order. Resetting it would save a different
        // order from the one on screen.
        setOpenedPopupType(scaffoldTablePopupType);
        setAttributeProps((previous) =>
          normalizeAttributePropsForLayer(
            {
              variables: attributeVariables,
              omitted: omittedPopupAttributes,
              aliases: attributeAliases,
              order: scaffold.attributeOrder ?? previous?.order ?? {},
              // Undefined when absent, for the same reason as a template's.
              hover: scaffold.hoverPopupAttributes,
              omittedHover: scaffold.omittedHoverAttributes,
              tablePopupType: scaffoldTablePopupType,
            },
            effectiveName,
          ),
        );
        setStyle(config.style);
        setLegend(scaffold.legend);

        // A dynamic GeoTIFF's style is its ramp settings, so the scaffold's are
        // loaded into the Style tab in place of the editor's, and its source
        // props with them. From here they are the author's to change: this is
        // the plugin offering a starting point, not claiming the style.
        if (
          getDynamicLayerSourceType(dynamicMapLayers, { source }) === "GeoTIFF"
        ) {
          const scaffoldSource = config.props?.source ?? {};
          setRasterStyle(rasterStyleSettings(config.style));
          setSourceProps((prev) => ({
            ...prev,
            props: { ...(scaffoldSource.props ?? {}) },
          }));
        }
        return { success: true };
      } catch (err) {
        return {
          success: false,
          error: err?.message || "Failed to fetch plugin defaults.",
        };
      }
    },
    [
      layerProps?.name,
      dynamicMapLayers,
      setLayerProps,
      setAttributeProps,
      setStyle,
      setRasterStyle,
      setLegend,
      variableInputValues,
      variableInputDateFormats,
      uuid,
      gridItemUUID,
      savedLayerId,
      pendingSecrets,
      layerId,
    ],
  );

  return (
    <>
      <Modal
        show={showModal}
        onHide={closeWithoutSaving}
        className={
          hiddenForMapEdit
            ? "map-layer map-layer-hidden-for-extent-draw"
            : "map-layer"
        }
        dialogClassName="fiftyWideModalDialog"
        contentClassName="mapLayerContent"
        style={
          hiddenForMapEdit
            ? { visibility: "hidden" }
            : showLayoutEditor
              ? { zIndex: 1050 }
              : undefined
        }
        backdrop={hiddenForMapEdit ? false : true}
        // While hidden, Escape belongs to the map editor -- it abandons a line
        // there -- and must not close the modal and lose its draft. Focus is
        // released for the same reason: the editor's text box takes it.
        keyboard={!hiddenForMapEdit}
        enforceFocus={!hiddenForMapEdit}
      >
        <StyledModalHeader closeButton>
          <Modal.Title>Add Map Layer</Modal.Title>
        </StyledModalHeader>
        <StyledModalBody>
          <Tabs
            activeKey={tabKey}
            onSelect={(k) => setTabKey(k)}
            id="map-layer-tabs"
            className="mb-3"
          >
            <Tab
              eventKey="layer"
              title="Layer"
              aria-label="layer-tab"
              className="layer-tab"
            >
              <LayerPane
                layerProps={layerProps}
                setLayerProps={handleLayerPropsChange}
                sourceType={sourceProps?.type}
                isDynamicLayer={isDynamicLayer}
              />
            </Tab>
            <Tab
              eventKey="source"
              title="Source"
              aria-label="layer-source-tab"
              className="layer-source-tab"
            >
              <SourcePane
                sourceProps={sourceProps}
                setSourceProps={setSourceProps}
                setStyle={setStyle}
                setAttributeProps={setAttributeProps}
                setErrorMessage={setErrorMessage}
                onRequestHideModal={onRequestHideModal}
                onFetchPluginDefaults={fetchPluginDefaults}
                shapefileDiscovery={shapefileDiscovery}
                argumentDiscovery={argumentDiscovery}
                layerId={layerId}
              />
            </Tab>
            {isAnnotations && (
              <Tab
                eventKey="annotations"
                title="Annotations"
                aria-label="layer-annotations-tab"
                className="layer-annotations-tab"
              >
                <div ref={annotationsContainerRef}>
                  <AnnotationsPane
                    annotations={annotations}
                    onChange={setAnnotations}
                    onEditOnMap={startAnnotationSession}
                    containerRef={annotationsContainerRef}
                  />
                </div>
              </Tab>
            )}
            {isLinkedExtents && (
              <Tab
                eventKey="outline"
                title="Outline"
                aria-label="layer-outline-tab"
                className="layer-outline-tab"
              >
                <div ref={outlineContainerRef}>
                  <LinkedExtentsPane
                    style={linkedExtentStyle}
                    onChange={setLinkedExtentStyle}
                    mapExtent={mapExtent}
                    containerRef={outlineContainerRef}
                  />
                </div>
              </Tab>
            )}
            {showStyleTab && (
              <Tab
                eventKey="style"
                title="Style"
                aria-label="layer-style-tab"
                className="layer-style-tab"
              >
                <div ref={styleContainerRef}>
                  <StylePane
                    style={style}
                    setStyle={setStyle}
                    setErrorMessage={setErrorMessage}
                    containerRef={styleContainerRef}
                    layerProps={layerProps}
                    sourceProps={previewSourceProps}
                    rasterStyle={rasterStyle}
                    setRasterStyle={setRasterStyle}
                    shapefileDiscovery={shapefileDiscovery}
                    tabKey={tabKey}
                  />
                </div>
              </Tab>
            )}
            {showLabelsTab && (
              <Tab
                eventKey="labels"
                title="Labels"
                aria-label="layer-labels-tab"
                className="layer-labels-tab"
              >
                <div ref={labelsContainerRef}>
                  <LabelsPane
                    layerName={layerProps?.name}
                    labelConfig={labels}
                    onChange={setLabels}
                    containerRef={labelsContainerRef}
                  />
                </div>
              </Tab>
            )}
            {showDataTabs && (
              <Tab
                eventKey="legend"
                title="Legend"
                aria-label="layer-legend-tab"
                className="layer-legend-tab"
              >
                <div ref={legendContainerRef}>
                  <LegendPane
                    legend={legend}
                    setLegend={setLegend}
                    sourceProps={sourceProps}
                    containerRef={legendContainerRef}
                  />
                </div>
              </Tab>
            )}
            {showDataTabs && (
              <Tab
                eventKey="attributes"
                title="Attributes/Table Popup"
                aria-label="layer-attributes-tab"
                className="layer-attributes-tab"
              >
                <AttributesPane
                  attributeProps={attributeProps}
                  setAttributeProps={setAttributeProps}
                  sourceProps={previewSourceProps}
                  layerProps={layerProps}
                  tabKey={tabKey}
                  shapefileDiscovery={shapefileDiscovery}
                  openedPopupType={openedPopupType}
                />
              </Tab>
            )}
            {showDataTabs && (
              <Tab
                eventKey="popup"
                title="Custom Modal Popup"
                aria-label="layer-popup-tab"
                className="layer-popup-tab"
              >
                <PopupConfigPane
                  layerName={layerProps?.name}
                  popupConfig={popupConfig}
                  onChange={setPopupConfig}
                  onOpenLayoutEditor={() => setShowLayoutEditor(true)}
                  hostDashboardEditable={hostDashboardEditable !== false}
                />
              </Tab>
            )}
          </Tabs>
        </StyledModalBody>
        <Modal.Footer>
          <FooterContent>
            <LeftGroup>
              <label htmlFor="layer-templates" style={{ fontWeight: "bold" }}>
                Layer Templates
              </label>
              <Select
                inputId="layer-templates"
                menuPlacement="top"
                options={mapLayerTemplates}
                value={selectedOption}
                onChange={onLayoutChange}
                aria-label={"Layer Templates Input"}
                styles={{
                  control: (base) => ({
                    ...base,
                    minWidth: "100%",
                  }),
                  container: (base) => ({
                    ...base,
                    flex: 0.5,
                  }),
                }}
              />
              {errorMessage && (
                <StyledAlert
                  key="danger"
                  variant="danger"
                  dismissible
                  onClose={() => setErrorMessage("")}
                >
                  <AlertMessage>{errorMessage}</AlertMessage>
                </StyledAlert>
              )}
            </LeftGroup>
            <RightGroup>
              <Button
                variant="secondary"
                onClick={closeWithoutSaving}
                aria-label={"Close Layer Modal Button"}
              >
                Close
              </Button>
              <Button
                variant="success"
                onClick={saveLayer}
                aria-label={"Create Layer Button"}
              >
                Create
              </Button>
            </RightGroup>
          </FooterContent>
        </Modal.Footer>
      </Modal>
      {showLayoutEditor && (
        <PopupLayoutEditor
          show={showLayoutEditor}
          onClose={() => setShowLayoutEditor(false)}
          popupConfig={popupConfig}
          onSave={(nextGridItems) => {
            setPopupConfig((prev) => ({
              ...prev,
              gridItems: nextGridItems,
            }));
            setShowLayoutEditor(false);
          }}
          layerName={layerProps?.name}
        />
      )}
    </>
  );
};

MapLayerModal.propTypes = {
  showModal: PropTypes.bool, // state for showing map layer modal
  handleModalClose: PropTypes.func, // callback function for when map layer modal closes
  addMapLayer: PropTypes.func, // callback function for adding map layer to the addMapLayer Input
  // contain information about the layer for each tab in the modal
  layerInfo: PropTypes.shape({
    sourceProps: sourcePropType,
    layerProps: PropTypes.shape({
      name: PropTypes.string,
      // Stable UUID for runtime dynamic_map_layer reconciliation identity.
      // Populated when reopening a saved runtime layer; absent for static.
      layerId: PropTypes.string,
    }), // an object of layer properties like opacity, zoom, etc. see components/map/utilities.js (layerPropertiesOptions) for examples
    legend: legendPropType,
    style: PropTypes.string, // name of .json file that is save with the application that contain the actual style json
    // Label configuration sits beside `style` on the layer's configuration, not
    // among its props. `minZoom` holds an authored zoom level; the map scope
    // converts it to a resolution at render time.
    linkedExtentStyle: PropTypes.shape({
      color: PropTypes.string,
      width: PropTypes.number,
      fillColor: PropTypes.string,
    }),
    annotations: PropTypes.shape({
      defaults: PropTypes.object,
      items: PropTypes.array,
    }),
    labels: PropTypes.shape({
      template: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      anchor: PropTypes.string,
      color: PropTypes.string,
      haloColor: PropTypes.string,
      size: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      minZoom: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
      // Draw every label rather than hiding the ones that collide.
      allowOverlap: PropTypes.bool,
    }),
    attributeProps: attributePropsPropType,
    popupConfig: PropTypes.shape({
      id: PropTypes.number,
      mode: PropTypes.oneOf(["table", "modal"]),
      position: PropTypes.shape({
        leftPct: PropTypes.number,
        topPct: PropTypes.number,
        widthPct: PropTypes.number,
        heightPct: PropTypes.number,
      }),
      titleTemplate: PropTypes.string,
      gridItems: PropTypes.array,
    }),
  }),
  mapLayers: PropTypes.arrayOf(layerPropType),
  existingLayerOriginalName: PropTypes.shape({
    current: PropTypes.any,
  }),
  // The map's in-progress `map_extent` value, for a Linked Extents layer's
  // note when the map belongs to no linked extent group.
  mapExtent: PropTypes.any,
  visualizationRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
};

export default MapLayerModal;
