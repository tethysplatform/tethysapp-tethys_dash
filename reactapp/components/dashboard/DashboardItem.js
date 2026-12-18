import PropTypes from "prop-types";
import styled, { css } from "styled-components";
import Container from "react-bootstrap/Container";
import { memo, useState, useContext, useEffect } from "react";
import { BsInfoCircle } from "react-icons/bs";
import {
  EditingContext,
  VariableInputsContext,
  DataViewerModeContext,
  AppContext,
  LayoutContext,
  TabContext,
  GridItemContext,
} from "components/contexts/Contexts";
import { useAppTourContext } from "components/contexts/AppTourContext";
import DataViewerModal from "components/modals/DataViewer/DataViewer";
import {
  clearGridItemGroupInitialExtent,
  parseGridItemArgs,
  readViewGroupSettings,
} from "components/map/viewGroup";
import {
  applyBatchIdentityRules,
  applyItemIdentityRules,
  applyLegacyRasterStyleRules,
  applySecretArgRules,
} from "components/dashboard/importIdentity";
import { migrateGridItemAnnotationLayers } from "components/map/annotationGroups";
import DashboardItemDropdown from "components/dashboard/DashboardItemDropdown";
import BaseVisualization from "components/visualizations/Base";
import { confirm } from "components/inputs/DeleteConfirmation";
import {
  getGridItem,
  downloadJSONFile,
  findVisualizationBySource,
  secretArgsBySource,
} from "components/visualizations/utilities";
import {
  useLayoutSuccessAlertContext,
  useLayoutWarningAlertContext,
} from "components/contexts/LayoutAlertContext";
import { loadLayerJSONs, saveLayerJSON } from "components/map/utilities";
import { rasterStyleSettings } from "components/map/geoTIFFStyle";
import { valuesEqual } from "components/modals/utilities";
import { v4 as uuidv4 } from "uuid";
import { CAPTURING_CLASS } from "components/layout/captureDashboard";
import { useContentAreaRef } from "components/layout/headerMode";

const StyledContainer = styled(Container)`
  position: relative;
  padding: 0;
`;

const StyledButtonDiv = styled.div`
  position: absolute;
  margin: 0.5rem;
  right: 0;
  top: 0;
`;

const StyledDiv = styled.div`
  height: 100%;
  width: 100%;
  ${(props) =>
    props.$borderProps
      ? css(props.$borderProps)
      : props.$isEditing && "border: 1px solid #dcdcdc"};
  background-color: ${(props) =>
    props.$backgroundColorProps
      ? props.$backgroundColorProps
      : props.$isEditing
        ? "whitesmoke"
        : "transparent"};
  box-shadow: ${(props) =>
    props.$boxShadowProps
      ? props.$boxShadowProps
      : props.$isEditing
        ? "0 4px 8px rgba(0, 0, 0, 0.1)"
        : "none"};
  position: relative;
  /* An image export taken in edit mode shows the dashboard as viewers see it:
     the editing border, fill and shadow drop away, while styling the author
     set on the item stays. */
  .${CAPTURING_CLASS} & {
    ${(props) => !props.$borderProps && "border: none;"}
    ${(props) =>
      !props.$backgroundColorProps && "background-color: transparent;"}
    ${(props) => !props.$boxShadowProps && "box-shadow: none;"}
  }
  /* Fill-viewport override: escape the react-grid-layout-positioned parent via
     position:fixed so the item spans the content area below the fixed header
     (and tab bar when shown), independent of screen size. No explicit z-index:
     items ordered before it sit behind by tree order, and items ordered after
     it are lifted above by DashboardLayout, which puts the z-index on the whole
     grid item so react-grid-layout's resize handles are lifted with it. Pinned
     to both sides rather than 100vw wide, which would include the window's
     scrollbar: floating mode scrolls the window, not the tab. */
  ${(props) =>
    props.$fillViewport &&
    css`
      position: fixed;
      top: max(0px, calc(${props.$fillOffset}));
      left: 0;
      right: 0;
      width: auto;
      height: calc(
        var(--ts-content-bottom) - max(0px, calc(${props.$fillOffset}))
      );
    `}
`;

const FillViewportBadge = styled.div`
  position: absolute;
  top: 0.5rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 1;
  background: rgba(0, 123, 255, 0.9);
  color: #fff;
  font-size: 0.75rem;
  padding: 2px 8px;
  border-radius: 4px;
  pointer-events: none;
  white-space: nowrap;
`;

const InfoIconWrapper = styled.div`
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  display: flex;
  align-items: center;
`;

const AttributionTooltip = styled.div`
  max-height: 50vh;
  overflow-y: auto;
  display: ${(props) => (props.$show ? "block" : "none")};
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  background: rgba(0, 0, 0, 0.97);
  color: #ffffffff;
  border: 1px solid #ccc;
  border-radius: 6px;
  padding: 0.75rem 1.5rem 0.75rem 1rem;
  font-size: 0.95em;
  max-width: 25vw;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  scrollbar-gutter: stable both-edges;
`;

export const minMapLayerStructure = `Map layers must have at minimum, the following structure:
{
    configuration: {
        type: <Some Value>,
        props: {
            source: {
                type: <Some Value>
            }
        }
    }
}`;

export const requiredGridItemKeys = [
  "i",
  "x",
  "y",
  "w",
  "h",
  "source",
  "args_string",
  "metadata_string",
];

export function detectImportFormat(json) {
  if (Array.isArray(json)) {
    const count = json.length;
    return {
      type: "array",
      gridItems: json,
      tabs: [],
      summary: `${count} grid item${count !== 1 ? "s" : ""} to add to current tab`,
    };
  }

  if (json && typeof json === "object") {
    if (Array.isArray(json.tabs)) {
      const tabSummaries = json.tabs.map(
        (tab) =>
          `${tab.name || "Unnamed tab"} (${tab.gridItems?.length || 0} items)`,
      );
      return {
        type: "dashboard",
        gridItems: [],
        tabs: json.tabs,
        summary: `${json.tabs.length} tab${json.tabs.length !== 1 ? "s" : ""}: ${tabSummaries.join(", ")}`,
      };
    }

    if (json.name !== undefined && Array.isArray(json.gridItems)) {
      const count = json.gridItems.length;
      return {
        type: "tab",
        gridItems: [],
        tabs: [json],
        summary: `Tab: ${json.name} with ${count} item${count !== 1 ? "s" : ""}`,
      };
    }

    if (requiredGridItemKeys.every((key) => key in json)) {
      return {
        type: "single",
        gridItems: [json],
        tabs: [],
        summary: "1 grid item",
      };
    }
  }

  return null;
}

export function validateGridItemBatch(items) {
  const errors = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const missingKeys = requiredGridItemKeys.filter(
      (key) => !Object.prototype.hasOwnProperty.call(item, key),
    );
    if (missingKeys.length > 0) {
      errors.push(`Item ${i + 1}: missing ${missingKeys.join(", ")}`);
    }
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

export const handleGridItemExport = async (gridItem, dashboard_uuid) => {
  const { id, uuid, ...exportedGridItem } = gridItem;
  exportedGridItem.metadata_string = JSON.parse(
    exportedGridItem.metadata_string,
  );
  const gridItemArgs = JSON.parse(exportedGridItem.args_string);
  exportedGridItem.args_string = gridItemArgs;

  if (exportedGridItem.source === "Map") {
    if ("layers" in gridItemArgs && gridItemArgs["layers"].length > 0) {
      for (const mapLayer of gridItemArgs["layers"]) {
        const apiResponse = await loadLayerJSONs(
          mapLayer,
          dashboard_uuid,
          true,
        );
        if (!apiResponse.success) {
          return apiResponse;
        }
      }
    }
  }

  return exportedGridItem;
};

/**
 * Prepare one grid item from an import file to be saved to a dashboard.
 *
 * @param {object} gridItem the grid item as the file holds it
 * @param {string} dashboard_uuid the dashboard its layer files are stored under
 * @param {Map<string, Set<string>>} [secretArgsOf] plugin source -> its secret
 *   arg names (`secretArgsBySource`), whose values are blanked; a plugin it
 *   does not list is left as it is
 * @returns {Promise<object>} `{success: true, importedGridItem}`, or
 *   `{success: false, message}`
 */
export const handleGridItemImport = async (
  gridItem,
  dashboard_uuid,
  secretArgsOf = new Map(),
) => {
  let importedGridItem = JSON.parse(JSON.stringify(gridItem));
  // Hand-authored and script-generated files are the input class this whole
  // path serves, so a malformed `args_string` is expected traffic. Neither
  // caller wraps its await in try/catch, so a throw here would surface as an
  // unhandled rejection -- the modal would neither close nor show an error.
  if (typeof importedGridItem.args_string === "string") {
    try {
      importedGridItem.args_string = JSON.parse(importedGridItem.args_string);
    } catch {
      return {
        success: false,
        message: `Grid Item args_string is not valid JSON`,
      };
    }
  }

  if (
    !requiredGridItemKeys.every((key) =>
      Object.prototype.hasOwnProperty.call(importedGridItem, key),
    )
  ) {
    return {
      success: false,
      message: `Grid Items must include ${requiredGridItemKeys.join(", ")} keys`,
    };
  }

  if (
    !importedGridItem.args_string ||
    typeof importedGridItem.args_string !== "object" ||
    Array.isArray(importedGridItem.args_string)
  ) {
    return {
      success: false,
      message: `Grid Item args_string must be a JSON object`,
    };
  }
  // Both fields are re-stringified at the end, so a `metadata_string` that
  // arrived as a string has to be parsed here for the same reason
  // `args_string` is. The GUI's own export writes both as objects, but a
  // hand-authored or script-generated file may write either as a string --
  // and double-encoding one is not caught here: it surfaces later, when the
  // dashboard is opened, as a TypeError against a string that should have
  // been an object.
  if (typeof importedGridItem.metadata_string === "string") {
    try {
      importedGridItem.metadata_string = JSON.parse(
        importedGridItem.metadata_string,
      );
    } catch {
      return {
        success: false,
        message: `Grid Item metadata_string is not valid JSON`,
      };
    }
  }

  // A file exported before raster ramp settings moved into the layer style
  // carries them on the layer source, beside a compiled style the app no longer
  // reads. Converted first, so the walk below sees the shape it keeps: a
  // raster's style is its settings, and stays inline rather than uploaded.
  importedGridItem = applyLegacyRasterStyleRules(importedGridItem);
  // A secret is stored for one tile of one dashboard and is never in args, so
  // a value a file holds for one -- typically a hand-written file -- is not
  // carried into this dashboard. The arg arrives blank and the author enters
  // the secret again. Blanked first, so nothing below handles the value.
  importedGridItem = applySecretArgRules(importedGridItem, secretArgsOf);

  // A file exported while annotations were still a layer type carries them in
  // `layers`; they now live in the map's settings. Moved before the walk below,
  // so an annotation layer is never validated or uploaded as a data layer.
  importedGridItem = migrateGridItemAnnotationLayers(importedGridItem);

  if (importedGridItem.source === "Map") {
    if (
      "layers" in importedGridItem.args_string &&
      importedGridItem.args_string["layers"].length > 0
    ) {
      for (const mapLayer of importedGridItem.args_string["layers"]) {
        if (
          !mapLayer?.configuration?.props?.source?.type ||
          !mapLayer?.configuration?.type
        ) {
          return {
            success: false,
            message: minMapLayerStructure,
          };
        }

        // A plugin layer's data is only a placeholder its plugin's features
        // replace at run time, so it is kept inline rather than stored.
        if (
          mapLayer.configuration.props.source.type === "GeoJSON" &&
          !mapLayer.configuration.props.pluginSource &&
          mapLayer.configuration.props.source.geojson &&
          typeof mapLayer.configuration.props.source.geojson === "object"
        ) {
          const apiResponse = await saveLayerJSON({
            stringJSON: JSON.stringify(
              mapLayer.configuration.props.source.geojson,
            ),
            check_crs: true,
            dashboard_uuid,
          });

          if (apiResponse.success) {
            mapLayer.configuration.props.source.geojson = apiResponse.filename;
          } else {
            return apiResponse;
          }
        }

        // A raster's style is its ramp settings, which the Style tab edits in
        // place, so it is saved inline as the editor saves it -- never as a file.
        const sourceType = mapLayer.configuration.props.source.type;
        const isRasterStyle =
          (sourceType === "GeoTIFF" || sourceType === "Zarr") &&
          Object.keys(rasterStyleSettings(mapLayer.configuration.style))
            .length > 0;
        if (mapLayer.configuration.style && !isRasterStyle) {
          const apiResponse = await saveLayerJSON({
            stringJSON: JSON.stringify(mapLayer.configuration.style),
            check_crs: false,
            dashboard_uuid,
          });

          if (apiResponse.success) {
            mapLayer.configuration.style = apiResponse.filename;
          } else {
            return apiResponse;
          }
        }
      }
    }
  }
  // The identity fields in the payload address the dashboard the file was
  // exported from, not this one: a `layerId` from there names no layer here, and
  // a hand-authored or script-generated file can repeat one across two layers or
  // omit it entirely -- which nothing reports, because the runtime consumers all
  // read a missing id as "not a runtime layer" and early-return. Re-minting is a
  // separate concern from the file rehydration walk above, so it runs as its own
  // pass rather than as another branch inside that loop; it also descends into
  // the popup layouts the walk never looks at. Running it here, after the walk,
  // means the walk keeps mutating exactly the layer objects it always has, and
  // the applier sees the rehydrated result. It normalizes `args_string` itself
  // and hands it back in the representation it was given -- an object at this
  // point -- so the re-stringify below stays the single place the string is
  // rebuilt. It never throws: a subtree it cannot interpret is left alone rather
  // than failing the whole import.
  importedGridItem = applyItemIdentityRules(importedGridItem);

  importedGridItem.args_string = JSON.stringify(importedGridItem.args_string);
  importedGridItem.metadata_string = JSON.stringify(
    importedGridItem.metadata_string,
  );

  return {
    success: true,
    importedGridItem,
  };
};

const DashboardItem = () => {
  const {
    gridItemSource,
    gridItemI,
    gridItemUUID,
    gridItemMetadataString,
    gridItemIndex,
    enableFillViewport,
  } = useContext(GridItemContext);
  const { isEditing, setIsEditing } = useContext(EditingContext);
  const [showDataViewerModal, setShowDataViewerModal] = useState(false);
  // Cell-level messages go through the shared layout alerts rather than being
  // rendered inside the cell, so a cell save and a dashboard save report in the
  // same place. DashboardLayoutAlerts renders them; the context handles the
  // auto-dismiss.
  const { setSuccessMessage, setShowSuccessMessage } =
    useLayoutSuccessAlertContext();
  const { setWarningMessage, setShowWarningMessage } =
    useLayoutWarningAlertContext();
  const [gridItemStyling, setGridItemStyling] = useState(
    JSON.parse(gridItemMetadataString),
  );
  const { getActiveTab, updateTab, tabs } = useContext(TabContext);
  const { variableInputValues, setVariableInputValues } = useContext(
    VariableInputsContext,
  );
  const { setInDataViewerMode } = useContext(DataViewerModeContext);
  const { visualizations, dynamicMapLayers } = useContext(AppContext);
  const { uuid } = useContext(LayoutContext);
  const { setAppTourStep, activeAppTour } = useAppTourContext();
  const [attribution, setAttribution] = useState(
    findVisualizationBySource(visualizations, gridItemSource)?.attribution,
  );
  const [showAttribution, setShowAttribution] = useState(false);

  useEffect(() => {
    setAttribution(
      findVisualizationBySource(visualizations, gridItemSource)?.attribution,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridItemSource]);

  useEffect(() => {
    setGridItemStyling(JSON.parse(gridItemMetadataString));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridItemMetadataString]);

  // Fill-viewport: a single item can be configured to fill the content area
  // below the header. Only applies on the main dashboard surface.
  const fillViewportRequested =
    !!gridItemStyling?.fillViewport && !!enableFillViewport;

  // Index of the item that fills, if any: the first on the tab in grid order.
  const firstFillIndex = (() => {
    if (!enableFillViewport) return -1;
    return getActiveTab().gridItems.findIndex((gi) => {
      try {
        return JSON.parse(gi.metadata_string)?.fillViewport;
      } catch {
        return false;
      }
    });
  })();

  // When more than one item on the tab has fill on, only the first in grid
  // order renders as fill; the rest fall back to normal grid sizing.
  const isFirstFillItem =
    fillViewportRequested &&
    getActiveTab().gridItems[firstFillIndex]?.i === gridItemI;

  /* Applies while editing too, so the creator sees the result the moment the
     cell is saved rather than having to leave edit mode to find out. It also
     means the item and whatever it contains — a map's canvas in particular —
     have been at their final size since long before a save, instead of being
     resized by the exit from edit mode and captured mid-resize by the dashboard
     thumbnail. */
  const fillViewportActive = fillViewportRequested && isFirstFillItem;
  const contentAreaRef = useContentAreaRef();
  // Offset below the app's bar, plus the tab bar when it is shown — which is
  // whenever more than one tab exists, in both view and edit mode. The bar's
  // bottom edge is --ts-content-top: the header height when the bar is fixed,
  // measured as the page scrolls when it floats (components/layout/headerMode.js).
  const fillOffset =
    tabs.length > 1
      ? "var(--ts-content-top) + var(--ts-tab-bar-height)"
      : "var(--ts-content-top)";

  async function deleteGridItem(e) {
    if (await confirm("Are you sure you want to delete the item?")) {
      const { gridItems, id: activeTabId } = getActiveTab();
      const updated_grid_items = JSON.parse(JSON.stringify(gridItems));
      updated_grid_items.splice(gridItemIndex, 1);

      updateTab(activeTabId, { gridItems: updated_grid_items });
      setIsEditing(true);
    }
  }

  function editGridItem() {
    setShowDataViewerModal(true);
    setIsEditing(true);
    setInDataViewerMode(true);
    if (activeAppTour) {
      setAppTourStep(34);
    }
  }

  function updateGridItemOrder(newIndex) {
    const { gridItems, id: activeTabId } = getActiveTab();
    const updatedGridItems = [...gridItems];
    const [movingGridItem] = updatedGridItems.splice(gridItemIndex, 1);
    updatedGridItems.splice(newIndex, 0, movingGridItem);
    updateTab(activeTabId, { gridItems: updatedGridItems });
  }

  function bringGridItemtoFront() {
    const { gridItems } = getActiveTab();
    const newIndex = gridItems.length - 1;
    updateGridItemOrder(newIndex);
  }

  function bringGridItemForward() {
    const newIndex = gridItemIndex + 1;
    updateGridItemOrder(newIndex);
  }

  function sendGridItemtoBack() {
    const newIndex = 0;
    updateGridItemOrder(newIndex);
  }

  function sendGridItembackward() {
    const newIndex = gridItemIndex - 1;
    updateGridItemOrder(newIndex);
  }

  async function exportGridItem() {
    const { gridItems } = getActiveTab();
    const gridItem = JSON.parse(JSON.stringify(gridItems[gridItemIndex]));

    const exportedGridItem = await handleGridItemExport(gridItem, uuid);

    try {
      downloadJSONFile(exportedGridItem, "TethysDashGridItem.json");
    } catch (err) {
      setShowWarningMessage(true);
      setWarningMessage("Failed to export grid item.");
    }
  }

  function copyGridItem() {
    const { gridItems, id: activeTabId } = getActiveTab();
    let maxGridItemI = gridItems.reduce((acc, value) => {
      return (acc = acc > parseInt(value.i) ? acc : parseInt(value.i));
    }, 0);
    const copiedGridItem = getGridItem(gridItems, gridItemI);
    let newGridItem = { ...copiedGridItem };
    newGridItem.i = `${parseInt(maxGridItemI) + 1}`;
    newGridItem.id = null;
    newGridItem.uuid = uuidv4();
    if (newGridItem.source === "Variable Input") {
      const newGridItemArgs = JSON.parse(newGridItem.args_string);
      let copiedVariableName = newGridItemArgs.variable_name;
      let finding_valid_name = true;
      let i = 2;
      let newVariableName = newGridItemArgs.variable_name + "_1";
      do {
        if (!Object.keys(variableInputValues).includes(newVariableName)) {
          finding_valid_name = false;
        } else {
          newVariableName = newGridItemArgs.variable_name + "_" + i;
        }
        i++;
      } while (finding_valid_name);
      newGridItemArgs.variable_name = newVariableName;
      newGridItem.args_string = JSON.stringify(newGridItemArgs);
      variableInputValues[newVariableName] =
        variableInputValues[copiedVariableName];
      setVariableInputValues(variableInputValues);
    }
    // A copy is a grid item arriving from outside the board it is about to live
    // on, exactly as an imported one is, so it runs the same identity rules --
    // one rule list rather than two sites each knowing a different subset, which
    // is how these two drifted apart in the first place. The args here are still
    // a JSON string; the applier hands one back.
    newGridItem = applyItemIdentityRules(newGridItem);
    // A copy never carries a secret: the original's is stored for the
    // original alone, so the copy's secret args start blank, popups included.
    newGridItem = applySecretArgRules(
      newGridItem,
      secretArgsBySource(visualizations, dynamicMapLayers),
    );
    // R28/AE9: the copy stays in the same view group but never inherits the
    // group's initial-extent flag -- two flagged members would make the group's
    // opening view depend on the order the dashboard is scanned in. Expressed as
    // a one-item batch whose target state already claims the original's group,
    // because a copy collides with its original by construction: the clear then
    // falls out of the shared clear-on-collision rule instead of being a second,
    // hand-written special case beside it.
    const { viewGroup } = readViewGroupSettings(
      parseGridItemArgs(copiedGridItem.args_string)?.map_extent,
    );
    [newGridItem] = applyBatchIdentityRules(
      [newGridItem],
      viewGroup ? [viewGroup] : [],
    );
    // A seed flag with no group name is meaningless to every reader, so the
    // shared rule leaves it alone -- but the clear this replaced removed it on
    // presence, and letting it ride into saved config would hand the next
    // reader of that key a copy it never applied to.
    if (!viewGroup) {
      newGridItem = clearGridItemGroupInitialExtent(newGridItem);
    }
    const updatedGridItems = JSON.parse(JSON.stringify(gridItems));
    updateTab(activeTabId, { gridItems: [...updatedGridItems, newGridItem] });
    setIsEditing(true);
  }

  function hideDataViewerModal() {
    setShowDataViewerModal(false);
    setInDataViewerMode(false);
  }

  function renderAttributionWithLinks(text) {
    // Regex to match URLs (http, https, www)
    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
    const parts = text.split(urlRegex);
    return parts.map((part, i) => {
      if (urlRegex.test(part)) {
        let href = part;
        if (!href.startsWith("http")) {
          href = "http://" + href;
        }
        return (
          <a
            key={i}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "#007bff", wordBreak: "break-all" }}
          >
            {part}
          </a>
        );
      }
      return <span key={i}>{part}</span>;
    });
  }

  return (
    <>
      <StyledDiv
        $isEditing={isEditing}
        $borderProps={gridItemStyling?.border}
        $backgroundColorProps={gridItemStyling?.backgroundColor}
        $boxShadowProps={gridItemStyling?.boxShadow}
        $fillViewport={fillViewportActive}
        $fillOffset={fillOffset}
        ref={fillViewportActive ? contentAreaRef : undefined}
        aria-label="gridItemDiv"
        className="no-caret"
        data-tile-label={gridItemSource}
        data-fill-viewport={fillViewportActive ? "true" : undefined}
      >
        {isEditing && fillViewportRequested && (
          <FillViewportBadge aria-label="fill-viewport-indicator">
            Fill Viewport
            {isFirstFillItem ? "" : " (inactive — another item fills)"}
          </FillViewportBadge>
        )}
        <StyledContainer
          fluid
          className="h-100 gridVisualization"
          aria-label="gridItem"
        >
          <BaseVisualization key={gridItemUUID ?? gridItemI} />
        </StyledContainer>
        {gridItemStyling?.attribution !== false && attribution && (
          <InfoIconWrapper
            onMouseEnter={() => setShowAttribution(true)}
            onMouseLeave={() => setShowAttribution(false)}
            aria-label="attribution-info-icon"
          >
            <BsInfoCircle
              size={22}
              color="#007bff"
              style={{ cursor: "pointer" }}
            />
            <AttributionTooltip
              $show={showAttribution}
              aria-label="attribution-tooltip"
              onMouseLeave={() => setShowAttribution(false)}
            >
              {renderAttributionWithLinks(attribution)}
            </AttributionTooltip>
          </InfoIconWrapper>
        )}
        {showDataViewerModal && (
          <DataViewerModal
            showModal={showDataViewerModal}
            handleModalClose={hideDataViewerModal}
            setGridItemMessage={setSuccessMessage}
            setShowGridItemMessage={setShowSuccessMessage}
          />
        )}
        {isEditing && (
          <StyledButtonDiv className="dashboard-item-menu">
            <DashboardItemDropdown
              gridItemIndex={gridItemIndex}
              deleteGridItem={deleteGridItem}
              editGridItem={editGridItem}
              exportGridItem={exportGridItem}
              copyGridItem={copyGridItem}
              bringGridItemtoFront={bringGridItemtoFront}
              bringGridItemForward={bringGridItemForward}
              sendGridItemtoBack={sendGridItemtoBack}
              sendGridItembackward={sendGridItembackward}
            />
          </StyledButtonDiv>
        )}
      </StyledDiv>
    </>
  );
};

DashboardItem.propTypes = {
  gridItemSource: PropTypes.string,
  gridItemI: PropTypes.string,
  gridItemArgsString: PropTypes.string,
  gridItemMetadataString: PropTypes.string,
  gridItemIndex: PropTypes.number,
  gridItemUUID: PropTypes.string,
  shouldLoad: PropTypes.bool,
};

export default memo(DashboardItem, valuesEqual);
