import PropTypes from "prop-types";
import { useEffect, useState, useRef, memo, useContext } from "react";
import styled from "styled-components";
import FileUpload from "components/inputs/FileUpload";
import appAPI from "services/api/app";
import DataRadioSelect from "components/inputs/DataRadioSelect";
import NormalInput from "components/inputs/NormalInput";
import RuleStyleEditor from "components/inputs/RuleStyleEditor";
import RampPicker from "components/modals/MapLayer/RampPicker";
import ColorPickerPopOver from "components/inputs/ColorPickerPopOver";
import { resolveRamp } from "components/map/colorRamps";
import { isClassStyleMode } from "components/map/geoTIFFStyle";
import Button from "react-bootstrap/Button";
import {
  LayoutContext,
  AppContext,
  GridItemContext,
} from "components/contexts/Contexts";
import { getStyleFields } from "components/map/utilities";
import { findSelectOptionByValue } from "components/visualizations/utilities";
import { valuesEqual } from "components/modals/utilities";
import { getDynamicLayerSourceType } from "components/modals/MapLayer/runtimeLayerSource";

const EditorModeRow = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
  justify-content: space-between;
`;

const StyledTextInput = styled.textarea`
  width: 100%;
  height: 30vh;
`;

const CenteredDiv = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 40vh;
  width: 100%;
  text-align: center;
  font-size: large;
  font-weight: bold;
`;

const GeoTIFFSection = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const SectionHeading = styled.h5`
  margin: 0 0 6px 0;
`;

const RangeRow = styled.div`
  display: flex;
  gap: 12px;
  align-items: flex-end;
`;

const RangeCell = styled.div`
  flex: 1;
`;

const ModeRow = styled.div`
  display: flex;
  gap: 1rem;
  margin-bottom: 0.75rem;
  font-size: 0.9rem;
`;

const HelperText = styled.small`
  display: block;
  color: #6c757d;
`;

const RANGES_HELP_TEXT =
  "Each class covers values above the previous class's bound, up to and " +
  "including its own.";

const ClassTable = styled.table`
  width: 100%;
  margin: 0.5rem 0;
  th {
    font-size: 0.8rem;
    font-weight: 600;
    padding-bottom: 0.25rem;
  }
  td {
    padding: 0.15rem 0.35rem 0.15rem 0;
    vertical-align: middle;
  }
`;

// Absent from this list (and not a raster), a source has no Style tab at all
// -- so styling a shapefile layer would be impossible regardless of what field
// discovery returned.
//
// Exported because it is the app's definition of "a vector layer an author can
// style per feature". The Labels tab gates on exactly the same set, and a second
// copy would drift the moment a source type is added.
export const STYLEABLE_VECTOR_SOURCE_TYPES = [
  "GeoJSON",
  "ESRI Feature Service",
  "PMTiles Vector",
  "Shapefile",
  "GeoPackage",
  "GeoParquet",
];

/**
 * Whether a source carries per-feature vector geometry the editor can style
 * (and therefore label).
 *
 * A dynamic plugin layer is typed by the plugin's own label rather than by a
 * source type, so membership comes from what the plugin declares it drives: a
 * dynamic GeoJSON layer is built as a VectorLayer and can be styled per
 * feature, a dynamic GeoTIFF is a raster and has no features to style or label.
 *
 * @param {object} sourceProps The editor's source props.
 * @param {Array} dynamicMapLayers The grouped plugin options from AppContext.
 * @returns {boolean}
 */
export function supportsVectorStyling(sourceProps, dynamicMapLayers) {
  if (STYLEABLE_VECTOR_SOURCE_TYPES.includes(sourceProps?.type)) return true;
  const dynamicSource = getDynamicLayerSourceType(
    dynamicMapLayers,
    sourceProps,
  );
  return dynamicSource !== null && dynamicSource !== "GeoTIFF";
}

/**
 * Whether a source is a raster the Style tab colors with a ramp or a class
 * table: a GeoTIFF or Zarr, or a dynamic plugin layer that drives a GeoTIFF.
 */
export function isRasterStyleSource(sourceProps, dynamicMapLayers) {
  return (
    sourceProps?.type === "GeoTIFF" ||
    sourceProps?.type === "Zarr" ||
    getDynamicLayerSourceType(dynamicMapLayers, sourceProps) === "GeoTIFF"
  );
}

/**
 * Whether the Style tab has anything to edit for a source. Image services,
 * tiles and KML draw the styling they were published with.
 */
export function supportsStyling(sourceProps, dynamicMapLayers) {
  return (
    supportsVectorStyling(sourceProps, dynamicMapLayers) ||
    isRasterStyleSource(sourceProps, dynamicMapLayers)
  );
}

const StylePane = ({
  style,
  setStyle,
  setErrorMessage,
  containerRef,
  sourceProps,
  rasterStyle = {},
  setRasterStyle,
  layerProps,
  shapefileDiscovery,
  tabKey,
}) => {
  const [styleSource, setStyleSource] = useState("custom"); // track the geojson value
  const [styleMode, setStyleMode] = useState("json"); // "json" or "rules"
  const [rules, setRules] = useState([]);
  const [defaultStyle, setDefaultStyle] = useState({});
  const { uuid } = useContext(LayoutContext);
  // The Map tile the layer belongs to, which a dynamic layer's request names.
  const { gridItemUUID } = useContext(GridItemContext) ?? {};
  const [availableFields, setAvailableFields] = useState([]);
  const { dynamicMapLayers } = useContext(AppContext);
  // A dynamic plugin layer is typed by the plugin's label, not "GeoTIFF", so
  // whether it is a raster comes from what the plugin declares it drives.
  const isRuntimeGeoTIFF =
    getDynamicLayerSourceType(dynamicMapLayers, sourceProps) === "GeoTIFF";
  const isRaster = isRasterStyleSource(sourceProps, dynamicMapLayers);

  // The fields the rule editor offers, read only while this tab is showing
  // and only when what the read would ask with has changed since the last
  // one, as AttributesPane reads its own. Every tab of the layer editor stays
  // mounted, and a plugin layer's read runs the plugin, so reading on every
  // change sent a request per keystroke typed on the Source or Layer tab. A
  // raster has no rule editor, so its fields are never read.
  const lastFieldRead = useRef(null);
  // A reply that a newer read has replaced applies nothing.
  const fieldReadGeneration = useRef(0);
  useEffect(() => {
    // A shapefile's fields come from the shared, author-triggered discovery
    // instead: a read of its archive is a multi-megabyte download. Fields read
    // for the source before it, and a read still on its way, no longer apply.
    if (shapefileDiscovery?.isShapefile) {
      lastFieldRead.current = null;
      fieldReadGeneration.current += 1;
      setAvailableFields(shapefileDiscovery.fields);
      return;
    }
    if (tabKey !== "style" || isRaster) return;

    const read = {
      sourceProps,
      // All a read uses of the layer's settings, so a change to its opacity
      // or zoom range reads nothing.
      layerProps: { name: layerProps?.name, layerId: layerProps?.layerId },
      dashboard_uuid: uuid,
      tileUUID: gridItemUUID,
      isDynamicMapLayer: !!findSelectOptionByValue(
        dynamicMapLayers,
        sourceProps.type,
      ),
    };
    if (valuesEqual(lastFieldRead.current, read)) return;
    lastFieldRead.current = read;
    const generation = ++fieldReadGeneration.current;
    // The fields read for the source before this one are not offered while
    // this read is on its way.
    setAvailableFields([]);
    getStyleFields(read)
      .catch(() => [])
      .then((fields) => {
        if (generation === fieldReadGeneration.current) {
          setAvailableFields(fields);
        }
      });
  }, [
    tabKey,
    isRaster,
    sourceProps,
    layerProps,
    uuid,
    gridItemUUID,
    dynamicMapLayers,
    shapefileDiscovery?.isShapefile,
    shapefileDiscovery?.fields,
  ]);

  useEffect(() => {
    if (isRaster && !rasterStyle.rampName && setRasterStyle) {
      setRasterStyle((prev) => ({ ...prev, rampName: "turbo" }));
    }
  }, [isRaster, rasterStyle.rampName, setRasterStyle]);

  // The last text the pane's own boxes wrote into `style`. What the author
  // types is never reclassified: text part-way through an edit can hold a "/"
  // without being a URL, and switching the radio would unmount the box being
  // typed in.
  const typedStyle = useRef();

  useEffect(() => {
    // The map logs a style URL it cannot load only to the console, and the
    // save fetches it before keeping it, so it is checked here. Typing into
    // the URL box runs this effect on every key, so a typed address is
    // fetched only once it has reached its file name; one that arrives with
    // the layer is fetched as it stands.
    const checkStyleURL = async () => {
      try {
        const response = await fetch(style);
        if (response.ok) return;
      } catch {
        // Refused or unreachable: no status to read, but just as missing.
      }
      setErrorMessage("Failed to retrieve JSON");
    };
    const downloadStoredStyle = async () => {
      const apiResponse = await appAPI.downloadJSON({
        filename: style,
        dashboard_uuid: uuid,
      });
      // The stored name stays, so the layer keeps the style it was saved
      // with (see MapLayer) rather than losing it unseen.
      if (!apiResponse.success) {
        setErrorMessage("Failed to retrieve JSON");
        return;
      }
      setStyle(JSON.stringify(apiResponse.data, null, 4));
      setStyleSource("custom");
    };

    const text = typeof style === "string" ? style.trim() : "";
    const namesJSONFile = text.endsWith(".json") || text.endsWith(".geojson");
    if (style === typedStyle.current) {
      if (styleSource === "url" && text.includes("/") && namesJSONFile) {
        checkStyleURL();
      }
      return;
    }
    // Written from outside the boxes, so the boxes no longer hold the value.
    typedStyle.current = undefined;

    // JSON text first, since it may hold a URL of its own. Then a URL by the
    // "/" in it, as the map reads one, whatever it ends with (a query
    // string); otherwise the name of one of the dashboard's stored files.
    if (text.startsWith("{") || text.startsWith("[")) return;
    if (text.includes("/")) {
      setStyleSource("url");
      checkStyleURL();
    } else if (namesJSONFile) {
      downloadStoredStyle();
    } else if (typeof style === "object" && style !== null) {
      setStyle(JSON.stringify(style, null, 4));
      setStyleSource("custom");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [style]);

  // Only sync rules from style JSON when switching to rules mode
  const lastStyleMode = useRef(styleMode);
  useEffect(() => {
    if (lastStyleMode.current !== styleMode && styleMode === "rules") {
      try {
        if (typeof style === "string" && style.trim().startsWith("{")) {
          const parsed = JSON.parse(style);
          setRules(Array.isArray(parsed.rules) ? parsed.rules : []);
          if (parsed.default && typeof parsed.default === "object") {
            setDefaultStyle(parsed.default);
          }
        } else {
          setRules([]);
          setDefaultStyle({});
        }
      } catch (e) {
        setRules([]);
        setDefaultStyle({});
      }
    }
    lastStyleMode.current = styleMode;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleMode]);

  // Only update style JSON when rules or default style change and in rules mode
  const lastRules = useRef(rules);
  const lastDefaultStyle = useRef(defaultStyle);

  useEffect(() => {
    if (
      styleMode === "rules" &&
      (lastRules.current !== rules || lastDefaultStyle.current !== defaultStyle)
    ) {
      setStyle(JSON.stringify({ rules, default: defaultStyle }, null, 2));
    }
    lastRules.current = rules;
    lastDefaultStyle.current = defaultStyle;
  }, [rules, defaultStyle, styleMode, setStyle]);

  function handleStyleJSONUpload({ fileContent }) {
    typedStyle.current = fileContent;
    setStyle(fileContent);
  }

  function handleStyleJSONChange(e) {
    typedStyle.current = e.target.value;
    setStyle(e.target.value);
  }

  function handleStyleSourceChange(newSource) {
    setStyleSource(newSource);

    if (newSource === "custom") {
      setStyle("{}");
    } else {
      setStyle("");
    }
  }

  if (isRaster) {
    // The settings are edited in the shape they are saved in, the layer's
    // `configuration.style`, and that is the style the layer draws with --
    // for a dynamic layer too. A plugin offers a starting point through its
    // scaffold (and through Fetch defaults on the Source tab); from there the
    // settings here are the author's and no fetch overrides them.
    const selectedRamp = rasterStyle.rampName ?? null;
    const rampMin = rasterStyle.rampMin ?? "";
    const rampMax = rasterStyle.rampMax ?? "";
    const rampReverse = rasterStyle.rampReverse === true;

    const editRasterStyle = (patch) => {
      if (!setRasterStyle) return;
      setRasterStyle((prev) => ({ ...prev, ...patch(prev) }));
    };

    const handleRampSelect = (rampName) =>
      editRasterStyle(() => ({ rampName }));
    const handleReverseToggle = (e) => {
      const checked = e.target.checked;
      editRasterStyle(() => ({ rampReverse: checked }));
    };
    const handleMinChange = (e) => {
      const value = e.target.value;
      editRasterStyle(() => ({ rampMin: value }));
    };
    const handleMaxChange = (e) => {
      const value = e.target.value;
      editRasterStyle(() => ({ rampMax: value }));
    };
    // Categorical and Ranges share the class table; only how a class's value
    // is read differs (an exact value, or the top of an interval). Switching
    // between them keeps the rows, since `classes` is untouched by a mode
    // switch.
    const isRanges = rasterStyle.styleMode === "ranges";
    const isClassStyled = isClassStyleMode(rasterStyle.styleMode);
    const classes = rasterStyle.classes ?? [];

    const setMode = (mode) => editRasterStyle(() => ({ styleMode: mode }));
    const updateClasses = (next) => editRasterStyle(() => ({ classes: next }));
    // New rows borrow a color from the selected ramp, spread across however many
    // classes exist, so a usable style appears without picking colors by hand.
    const addClass = () => {
      const palette = resolveRamp(selectedRamp, rampReverse) ?? [];
      const index = classes.length;
      const seeded =
        palette.length > 0
          ? palette[
              Math.round((index / Math.max(index, 4)) * (palette.length - 1))
            ]
          : "#888888";
      updateClasses([...classes, { value: "", color: seeded, label: "" }]);
    };
    const updateClass = (index, patch) =>
      updateClasses(
        classes.map((c, i) => (i === index ? { ...c, ...patch } : c)),
      );
    const removeClass = (index) =>
      updateClasses(classes.filter((_, i) => i !== index));

    return (
      <GeoTIFFSection>
        <SectionHeading>
          {isClassStyled ? "Classes" : "Color Ramp"}
        </SectionHeading>
        <ModeRow role="radiogroup" aria-label="Raster Style Mode">
          <label>
            <input
              type="radio"
              name="raster-style-mode"
              checked={!isClassStyled}
              onChange={() => setMode("continuous")}
            />{" "}
            Continuous
          </label>
          <label>
            <input
              type="radio"
              name="raster-style-mode"
              checked={isClassStyled && !isRanges}
              onChange={() => setMode("categorical")}
            />{" "}
            Categorical
          </label>
          <label>
            <input
              type="radio"
              name="raster-style-mode"
              checked={isRanges}
              onChange={() => setMode("ranges")}
            />{" "}
            Ranges
          </label>
        </ModeRow>

        {/* A ramp has no meaning for discrete classes; each class carries its
            own color. The selection is still kept so switching back to
            Continuous restores it, and it seeds new class colors. */}
        {!isClassStyled && (
          <>
            <RampPicker
              selectedRamp={selectedRamp}
              onChange={handleRampSelect}
              reversed={rampReverse}
            />
            <ModeRow>
              <label>
                <input
                  type="checkbox"
                  checked={rampReverse}
                  aria-label="Reverse Color Ramp"
                  onChange={handleReverseToggle}
                />{" "}
                Reverse ramp
              </label>
            </ModeRow>
          </>
        )}

        {isClassStyled ? (
          <>
            {isRanges && <HelperText>{RANGES_HELP_TEXT}</HelperText>}
            <ClassTable>
              <thead>
                <tr>
                  <th>{isRanges ? "Up to" : "Value"}</th>
                  <th>Color</th>
                  <th>Label</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {classes.map((entry, index) => (
                  <tr key={index}>
                    <td>
                      <NormalInput
                        value={entry.value ?? ""}
                        type="number"
                        onChange={(e) =>
                          updateClass(index, { value: e.target.value })
                        }
                        ariaLabel={`Class ${index + 1} Value`}
                        allowEmpty
                      />
                    </td>
                    <td>
                      <ColorPickerPopOver
                        label={`Class ${index + 1}`}
                        hideLabel
                        color={entry.color}
                        onChange={(color) => updateClass(index, { color })}
                        containerRef={containerRef}
                      />
                    </td>
                    <td>
                      <NormalInput
                        value={entry.label ?? ""}
                        onChange={(e) =>
                          updateClass(index, { label: e.target.value })
                        }
                        ariaLabel={`Class ${index + 1} Label`}
                        allowEmpty
                      />
                    </td>
                    <td>
                      <Button
                        variant="outline-danger"
                        size="sm"
                        aria-label={`Remove class ${index + 1}`}
                        onClick={() => removeClass(index)}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </ClassTable>
            <Button variant="primary" size="sm" onClick={addClass}>
              Add class
            </Button>
            <RangeRow>
              <RangeCell>
                <ColorPickerPopOver
                  label="Other values"
                  color={rasterStyle.fallbackColor ?? ""}
                  onChange={(color) =>
                    editRasterStyle(() => ({ fallbackColor: color }))
                  }
                  containerRef={containerRef}
                />
              </RangeCell>
            </RangeRow>
          </>
        ) : (
          <RangeRow>
            <RangeCell>
              <NormalInput
                label="Min"
                value={rampMin}
                type="number"
                onChange={handleMinChange}
                ariaLabel="Ramp Min"
                allowEmpty
              />
            </RangeCell>
            <RangeCell>
              <NormalInput
                label="Max"
                value={rampMax}
                type="number"
                onChange={handleMaxChange}
                ariaLabel="Ramp Max"
                allowEmpty
              />
            </RangeCell>
          </RangeRow>
        )}
        {isRuntimeGeoTIFF && !isClassStyled && (
          <HelperText>
            Leave Min/Max empty to fit the range to each file the plugin
            returns.
          </HelperText>
        )}
      </GeoTIFFSection>
    );
  }

  if (!supportsVectorStyling(sourceProps, dynamicMapLayers)) {
    return (
      <CenteredDiv>
        Custom Styling is only available for{" "}
        {STYLEABLE_VECTOR_SOURCE_TYPES.join(", ")} layers.
      </CenteredDiv>
    );
  }

  return (
    <>
      <DataRadioSelect
        label="Style Source"
        selectedRadio={styleSource}
        radioOptions={[
          { value: "custom", label: "Custom" },
          { value: "url", label: "URL" },
        ]}
        onChange={handleStyleSourceChange}
      />
      {styleSource === "custom" ? (
        <>
          <EditorModeRow>
            <DataRadioSelect
              label="Style Editor Mode"
              selectedRadio={styleMode}
              radioOptions={[
                { value: "json", label: "JSON Editor" },
                { value: "rules", label: "Rule-based Editor" },
              ]}
              onChange={setStyleMode}
              divProps={{ style: { "margin-bottom": 0 } }}
            />
            {styleMode === "rules" && (
              <Button
                variant="info"
                onClick={() =>
                  setRules([
                    ...rules,
                    {
                      conditionField: "",
                      conditionType: "=",
                      conditionValue: "",
                      geometryType: "point",
                    },
                  ])
                }
                aria-label="Add Rule Button"
                style={{ width: "30%" }}
              >
                + Add Rule
              </Button>
            )}
          </EditorModeRow>
          {styleMode === "json" ? (
            <>
              <FileUpload
                label="Upload style file"
                onFileUpload={handleStyleJSONUpload}
                extensionsAllowed={["json"]}
              />
              <StyledTextInput
                value={style}
                onChange={handleStyleJSONChange}
                aria-label={"style-text-area"}
              />
            </>
          ) : (
            <RuleStyleEditor
              rules={rules}
              setRules={setRules}
              availableFields={availableFields}
              defaultStyle={defaultStyle}
              setDefaultStyle={setDefaultStyle}
              containerRef={containerRef}
            />
          )}
        </>
      ) : (
        <NormalInput
          label="URL"
          value={style}
          type="text"
          onChange={handleStyleJSONChange}
        />
      )}
    </>
  );
};

StylePane.propTypes = {
  // The layer editor's shown tab; fields are read only while it is "style".
  tabKey: PropTypes.string.isRequired,
  // Shared, author-triggered field discovery for a shapefile source. Supplied by
  // the modal so both panes read one result.
  shapefileDiscovery: PropTypes.shape({
    isShapefile: PropTypes.bool,
    fields: PropTypes.arrayOf(PropTypes.string),
  }),
  style: PropTypes.string, // stringified json for styling layer
  setStyle: PropTypes.func,
  setErrorMessage: PropTypes.func,
  sourceProps: PropTypes.shape({
    type: PropTypes.string,
    geojson: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    props: PropTypes.shape({
      sources: PropTypes.arrayOf(PropTypes.shape({ url: PropTypes.string })),
    }),
  }),
  // A raster's style settings, in the shape saved as its configuration.style.
  rasterStyle: PropTypes.shape({
    rampName: PropTypes.string,
    rampMin: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    rampMax: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    // Flip the ramp so its last color lands on the low end of the range.
    rampReverse: PropTypes.bool,
    // "categorical" colors by exact class value instead of a ramp range;
    // "ranges" colors each interval up to and including a class's value.
    styleMode: PropTypes.string,
    classes: PropTypes.arrayOf(
      PropTypes.shape({
        value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
        color: PropTypes.string,
        label: PropTypes.string,
      }),
    ),
    fallbackColor: PropTypes.string,
    // Cells at or below this raw value render transparent.
  }),
  setRasterStyle: PropTypes.func,
  layerProps: PropTypes.shape({
    name: PropTypes.string, // name of the layer
    layerId: PropTypes.string, // a dynamic layer's id, which its read names
    opacity: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), // opacity of the layer (0-1)
    minResolution: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    maxResolution: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    minZoom: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    maxZoom: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    layerVisibility: PropTypes.bool,
  }),
  containerRef: PropTypes.object,
  availableFields: PropTypes.array,
};

export default memo(StylePane);
