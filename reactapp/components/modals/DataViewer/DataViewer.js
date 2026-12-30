import { useState, useRef, useContext, useMemo } from "react";
import PropTypes from "prop-types";
import Button from "react-bootstrap/Button";
import Modal from "react-bootstrap/Modal";
import Container from "react-bootstrap/Container";
import Row from "react-bootstrap/Row";
import Col from "react-bootstrap/Col";
import styled from "styled-components";
import {
  VariableInputsContext,
  AppContext,
  TabContext,
  GridItemContext,
  LayoutContext,
} from "components/contexts/Contexts";
import { useAppTourContext } from "components/contexts/AppTourContext";
import CustomAlert from "components/dashboard/CustomAlert";
import VisualizationPane from "components/modals/DataViewer/VisualizationPane";
import SettingsPane from "components/modals/DataViewer/SettingsPane";
import Tab from "react-bootstrap/Tab";
import Tabs from "react-bootstrap/Tabs";
import TextEditor from "components/inputs/TextEditor";
import { useDiscardSecretsEntered } from "components/inputs/SecretInput";
import { Visualization } from "components/visualizations/Base";
import MapContextProvider, {
  useMapContext,
} from "components/contexts/MapContext";
import {
  findVisualizationBySource,
  hasVariableInputValue,
  secretArgNames,
  updateObjectWithVariableInputs,
} from "components/visualizations/utilities";
import {
  collectVariableInputArgs,
  findConflictingName,
  getAllVariableInputNames,
  publishedNames,
} from "components/visualizations/sharedVariableInputs";
import { parseVariableToken } from "components/visualizations/variableTokens";
import { argsAsSaved } from "components/modals/utilities";
import {
  BUILT_IN_MAP_SOURCE,
  clearViewGroupSettings,
  enforceSingleGroupInitialExtent,
  parseGridItemArgs,
  POPUP_TAB_ID,
  readViewGroupSettings,
} from "components/map/viewGroup";
import { v4 as uuidv4 } from "uuid";
import { WebsocketContext } from "components/contexts/WebSocketContext";
import useAnnotationEditing from "components/map/useAnnotationEditing";
import { builtInMapLayerControl } from "components/map/mapControls";
import "components/modals/wideModal.css";
import "components/modals/DataViewer/DataViewer.css";

const StyledTabContainer = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
`;

const PaddedBottomDiv = styled.div`
  padding-bottom: 1rem;
`;

const StyledContainer = styled(Container)`
  height: 75vh;
  max-width: 100%;
`;

const StyledRow = styled(Row)`
  height: 100%;
`;

const StyledCol = styled(Col)`
  border-right: black solid 1px;
  /* Hidden, not unmounted, while the author works on the map: the layer
     editor whose session this is lives in this column and keeps its draft. */
  ${(props) => props.$hidden && "display: none !important;"}
`;

const StyledVizCol = styled(Col)`
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
  overflow-y: auto;
`;

/**
 * Carries a Variable Input's edit to the rest of its tab or popup layout:
 * references to a name it gave up follow it to the new one, and the variables
 * it publishes take its new values.
 *
 * Other inputs may share its names. `neighbours` are the args of those on the
 * same tab or popup layout itself, `others` of every one on the dashboard. A name a
 * neighbour still publishes keeps its references, one anything still publishes
 * keeps its value, and an input that takes up a name already in use takes up
 * its value too.
 */
export function updateVariableInputs(
  oldArgs,
  newArgs,
  updatedGridItems,
  variableInputValues,
  setVariableInputValues,
  { neighbours = [], others = [] } = {},
) {
  const neighbourNames = publishedNames(neighbours);
  const otherNames = publishedNames(others);
  const oldVariableInputNames = getAllVariableInputNames(oldArgs);
  const newVariableInputNames = getAllVariableInputNames(newArgs);
  // Old name -> its key, the first key winning where two share a name.
  const keyByOldName = new Map();
  for (const [varKey, varName] of Object.entries(oldVariableInputNames)) {
    if (!keyByOldName.has(varName) && !neighbourNames.has(varName)) {
      keyByOldName.set(varName, varKey);
    }
  }

  // Rewrite every reference to an old name in one pass, keeping any transform
  // exactly as written: `${Old}` -> `${New}`, `${Old:0:4}` -> `${New:0:4}`.
  // A token that is another input's name in its own right (`${Ratio:4}` with
  // an input named `Ratio:4`) refers to that input, so it is left alone.
  const isName = (candidate) =>
    keyByOldName.has(candidate) ||
    Object.prototype.hasOwnProperty.call(variableInputValues, candidate);
  const renameReferences = (value) =>
    value.replace(/\$\{([^}]+)\}/g, (match, token) => {
      const { name, prefix, suffix } = parseVariableToken(token, isName);
      if (!keyByOldName.has(name)) return match;
      const newName = newVariableInputNames[keyByOldName.get(name)];
      // The input no longer has this variable (its type changed): leave the
      // reference as it was rather than write `${undefined}`.
      if (newName === undefined) return match;
      return "${" + prefix + newName + suffix + "}";
    });

  // Update all grid items that reference any changed variable name
  for (const gridItem of updatedGridItems) {
    if (gridItem.source !== "Variable Input") {
      const args = JSON.parse(gridItem.args_string);
      let updated = false;
      for (const arg in args) {
        const value = args[arg];
        if (typeof value !== "string") continue;
        const renamed = renameReferences(value);
        if (renamed !== value) {
          args[arg] = renamed;
          updated = true;
        }
      }
      if (updated) {
        gridItem.args_string = JSON.stringify(args);
      }
    }
  }

  // Update variableInputValues with all new variable
  let oldVariableInputValues = {};
  oldVariableInputValues[oldArgs.variable_name] = oldArgs.initial_value;
  if (typeof oldArgs.initial_value === "object") {
    oldVariableInputValues = {
      ...oldVariableInputValues,
      ...oldArgs.initial_value,
    };
  }
  for (const varName in oldVariableInputValues) {
    if (!otherNames.has(varName)) delete variableInputValues[varName];
  }

  let newVariableInputValues = {
    [newArgs.variable_name]: newArgs.initial_value,
  };
  if (typeof newArgs.initial_value === "object") {
    newVariableInputValues = {
      ...newVariableInputValues,
      ...newArgs.initial_value,
    };
  }
  const ownedNames = Object.values(oldVariableInputNames);
  for (const varName in newVariableInputValues) {
    const takesUpValue =
      otherNames.has(varName) &&
      !ownedNames.includes(varName) &&
      hasVariableInputValue(variableInputValues[varName]);
    if (!takesUpValue) {
      variableInputValues[varName] = newVariableInputValues[varName];
    }
  }
  setVariableInputValues(variableInputValues);

  return updatedGridItems;
}

export function DataViewerContent({
  showModal,
  handleModalClose,
  setGridItemMessage,
  setShowGridItemMessage,
}) {
  const mapContext = useMapContext();
  const {
    gridItemSource,
    gridItemArgsString,
    gridItemMetadataString,
    gridItemIndex,
    gridItemUUID,
  } = useContext(GridItemContext);
  const { visualizations } = useContext(AppContext);
  const { discardPendingSecrets } = useContext(LayoutContext);
  const discardSecretsEntered = useDiscardSecretsEntered();
  const {
    tabs,
    activeTabId,
    getActiveTab,
    updateTab,
    updateTabs,
    outsideGridItems,
  } = useContext(TabContext);
  // --- Initialization logic for visualization states ---
  let initialSelectedVizTypeOption = findVisualizationBySource(
    visualizations,
    gridItemSource,
  );
  let initialVizArguments = [];
  let initialVizInputsValues = {};
  let initialVariableInputValue = null;
  if (initialSelectedVizTypeOption) {
    const existingArgs = JSON.parse(gridItemArgsString);
    if (gridItemSource === "Variable Input") {
      initialVariableInputValue = existingArgs.initial_value;
    }
    for (let arg in initialSelectedVizTypeOption.args) {
      let vizArgType = initialSelectedVizTypeOption.args[arg];
      let existingArg = existingArgs[arg];
      initialVizArguments.push({
        label: arg,
        name: arg,
        type: vizArgType,
        value: existingArg,
      });
    }
    initialVizInputsValues = existingArgs;
  }

  const [selectedVizTypeOption, setSelectVizTypeOption] = useState(
    initialSelectedVizTypeOption,
  );
  const [vizArguments, setVizArguments] = useState(initialVizArguments);
  const [vizInputsValues, setVizInputsValues] = useState(
    initialVizInputsValues,
  );
  const [variableInputValue, setVariableInputValue, variableInputDateFormats] =
    useState(initialVariableInputValue);
  const [vizMetadata, setVizMetadata] = useState(null);
  const [vizType, setVizType] = useState("unknown");
  const [vizData, setVizData] = useState({});
  const [alertMessage, setAlertMessage] = useState("");
  const [showAlert, setShowAlert] = useState(false);
  const { variableInputValues, setVariableInputValues } = useContext(
    VariableInputsContext,
  );
  const [showingSubModal, setShowingSubModal] = useState(false);
  const { setAppTourStep, activeAppTour } = useAppTourContext();
  const { getMessageForRequest } = useContext(WebsocketContext);

  const gridMetadata = JSON.parse(gridItemMetadataString);
  const visualizationRef = useRef();
  const [settings, setSettings] = useState(gridMetadata);
  const [tabKey, setTabKey] = useState("visualization");
  const requestId = useRef(uuidv4());

  // A map's annotations: listed in the Visualization tab's Map Annotations
  // section and drawn on the preview. Their edits are settings like any other
  // here: this Save keeps them and Close discards them. The section is there
  // for any map visualization outside a popup layout, from the moment it is
  // picked; drawing waits for the preview to load as a map (a new map has no
  // preview until its basemap is chosen), and stands aside while a static
  // image's extent is being drawn.
  const annotationEditing = useAnnotationEditing({
    settings,
    setSettings,
    offered:
      selectedVizTypeOption?.type === "map" && activeTabId !== POPUP_TAB_ID,
    canDraw: vizType === "map" && !mapContext?.extentDrawMode,
  });

  // A map's control placements: the Visualization tab's Map Controls section,
  // right below Map Extent, offered for every map, a popup layout's included.
  // Where a control sits when nothing is chosen comes from the map itself. A
  // built-in map's is its own legacy layerControl arg, read as the map reads
  // it (builtInMapLayerControl), known from the moment Map is picked. A
  // plugin's map's is what its plugin returned, known only once
  // its preview has loaded as a map -- a new plugin resets the preview -- so
  // until then the section offers no choice.
  const isMap = selectedVizTypeOption?.type === "map";
  const isBuiltInMap =
    isMap && selectedVizTypeOption?.source === BUILT_IN_MAP_SOURCE;
  const builtInLayerControl = builtInMapLayerControl(vizInputsValues);
  const mapControlsEditing = useMemo(
    () =>
      isMap
        ? {
            mapControls: settings.mapControls,
            setSettings,
            ...(isBuiltInMap
              ? { layerControl: builtInLayerControl, ready: true }
              : {
                  pluginDefaults: vizData?.mapControls,
                  layerControl: vizData?.layerControl,
                  ready: vizType === "map",
                }),
          }
        : null,
    [
      isMap,
      isBuiltInMap,
      settings.mapControls,
      builtInLayerControl,
      vizData?.mapControls,
      vizData?.layerControl,
      vizType,
    ],
  );

  // A static image's extent or an annotation group being drawn on the preview
  // map. Only the map and its own Done/Cancel stay on screen, so the author is
  // never offered the visualization's inputs or Save mid-edit.
  const editingOnMap = Boolean(
    mapContext?.extentDrawMode || annotationEditing?.session,
  );

  function saveChanges(e) {
    e.preventDefault();
    e.stopPropagation();
    setShowAlert(false);
    if (selectedVizTypeOption !== null) {
      let newVariableInputNames = {};
      let oldVariableInputNames = {};
      // The other Variable Inputs on this tab or popup layout, and on the
      // whole dashboard, any of which may share this one's name.
      let neighbours = [];
      let others = [];
      if (selectedVizTypeOption.source === "Variable Input") {
        newVariableInputNames = Object.values(
          getAllVariableInputNames(vizInputsValues),
        );
        oldVariableInputNames = Object.values(
          getAllVariableInputNames(JSON.parse(gridItemArgsString)),
        );

        // Check for duplicate variable names in newVariableInputNames
        const nameCounts = {};
        for (const name of newVariableInputNames) {
          nameCounts[name] = (nameCounts[name] || 0) + 1;
        }
        const duplicates = Object.entries(nameCounts)
          .filter(([_, count]) => count > 1)
          .map(([name, _]) => name);
        if (duplicates.length > 0) {
          setAlertMessage(
            `Duplicate variable name(s) found: ${duplicates.join(", ")}`,
          );
          setShowAlert(true);
          return;
        }

        const activeTab = getActiveTab();
        const siblings = activeTab.gridItems.filter(
          (_, index) => index !== gridItemIndex,
        );
        // Not those in popups its maps open: this tab's references follow the
        // inputs on the tab itself.
        neighbours = collectVariableInputArgs(
          siblings.filter(({ source }) => source === "Variable Input"),
        );
        others = collectVariableInputArgs([
          ...siblings,
          ...tabs
            .filter((tab) => tab.id !== activeTab.id)
            .flatMap((tab) => tab.gridItems),
          ...(outsideGridItems ?? []),
        ]);
        const conflictingName = findConflictingName(
          vizInputsValues,
          JSON.parse(gridItemArgsString),
          others,
        );
        if (conflictingName !== undefined) {
          setAlertMessage(
            `${conflictingName} is already used by another variable input with different settings. ` +
              "Variable inputs can share a name only if they have the same type, the same format or slider steps, and the same start and end variable names.",
          );
          setShowAlert(true);
          return;
        }

        const sharedNames = publishedNames(others);
        const variableInputSource = vizInputsValues.variable_options_source;

        for (const variableInputName of newVariableInputNames) {
          if (
            variableInputName in variableInputValues &&
            !sharedNames.has(variableInputName) &&
            !oldVariableInputNames.includes(variableInputName)
          ) {
            setAlertMessage(
              variableInputName + " is already in use for a variable name",
            );
            setShowAlert(true);
            return;
          } else if (
            variableInputValue == null &&
            !["checkbox", "csv-uploader", "slider"].includes(
              variableInputSource,
            )
          ) {
            setAlertMessage("Initial value must be selected in the dropdown");
            setShowAlert(true);
            return;
          }
        }
        vizInputsValues.initial_value = variableInputValue;
      }

      const skipInitialValueCheck = ["slider", "csv-uploader"].includes(
        vizInputsValues.variable_options_source,
      );
      // A secret arg is saved blank: its value is entered apart from the args.
      // An optional arg may be saved blank: its plugin gets None for it.
      const secretArgs = secretArgNames(selectedVizTypeOption.args);
      const optionalArgs = selectedVizTypeOption.optional_args ?? [];
      const valuesToValidate = Object.entries(vizInputsValues)
        .filter(
          ([key]) =>
            !(skipInitialValueCheck && key === "initial_value") &&
            !secretArgs.includes(key) &&
            !optionalArgs.includes(key),
        )
        .map(([, value]) => value);
      if (valuesToValidate.every((value) => ![null, ""].includes(value))) {
        const { gridItems, id: activeTabId } = getActiveTab();
        let updatedGridItems = JSON.parse(JSON.stringify(gridItems));
        updatedGridItems[gridItemIndex].source =
          vizMetadata?.source ?? selectedVizTypeOption.source;

        updatedGridItems[gridItemIndex].args_string = JSON.stringify(
          argsAsSaved(vizInputsValues),
        );

        // R27: a map inside a popup layout can never join a view group, so the
        // group keys never belong in its saved args -- not even one written
        // before the editor stopped offering the fields there.
        if (activeTabId === POPUP_TAB_ID) {
          const savedArgs = parseGridItemArgs(
            updatedGridItems[gridItemIndex].args_string,
          );
          const strippedExtent = clearViewGroupSettings(savedArgs?.map_extent);
          if (savedArgs && strippedExtent !== savedArgs.map_extent) {
            updatedGridItems[gridItemIndex].args_string = JSON.stringify({
              ...savedArgs,
              map_extent: strippedExtent,
            });
          }
        }

        updatedGridItems[gridItemIndex].metadata_string =
          JSON.stringify(settings);

        if (selectedVizTypeOption.source === "Variable Input") {
          updatedGridItems = updateVariableInputs(
            JSON.parse(gridItemArgsString),
            JSON.parse(updatedGridItems[gridItemIndex].args_string),
            updatedGridItems,
            variableInputValues,
            setVariableInputValues,
            { neighbours, others },
          );
        }

        // R28: a view group may only carry one initial-extent flag. The map
        // just saved is the winner, so any other member of the same group --
        // on this tab or any other -- gives its flag up. The whole tab list is
        // committed in one write because `updateTab` rebuilds the dashboard's
        // variable input values from only the tabs it is handed, so naming a
        // second tab would blank every variable input defined elsewhere.
        const savedGridItem = updatedGridItems[gridItemIndex];
        const savedGroup =
          savedGridItem.source === BUILT_IN_MAP_SOURCE
            ? readViewGroupSettings(
                parseGridItemArgs(savedGridItem.args_string)?.map_extent,
              )
            : null;

        // The sweep rewrites the whole tab list, which only the dashboard's own
        // TabContext can accept: the popup modal and the popup layout editor
        // mount a single synthetic tab and supply no `updateTabs`. Maps there
        // are excluded from view groups anyway (R27), so falling back to the
        // single-tab write is both safe and correct.
        const canSweepTabs =
          typeof updateTabs === "function" && activeTabId !== POPUP_TAB_ID;

        if (
          savedGroup?.viewGroup &&
          savedGroup.isInitialExtent &&
          canSweepTabs
        ) {
          const nextTabs = tabs.map((tab) =>
            tab.id === activeTabId
              ? { ...tab, gridItems: updatedGridItems }
              : tab,
          );
          updateTabs(
            enforceSingleGroupInitialExtent(
              nextTabs,
              savedGroup.viewGroup,
              savedGridItem,
            ),
          );
        } else {
          updateTab(activeTabId, { gridItems: updatedGridItems });
        }
        // The secrets entered here stay pending until the dashboard is saved,
        // but for those entered for a plugin the tile no longer has.
        discardPendingSecrets?.({
          tile: gridItemUUID,
          layer: "",
          keepSource: selectedVizTypeOption.source,
        });
        setShowGridItemMessage(true);
        handleModalClose();
      } else {
        setAlertMessage("All arguments must be filled out before saving");
        setShowAlert(true);
      }
    } else {
      setAlertMessage("A visualization must be chosen before saving");
      setShowAlert(true);
    }
  }

  // Closing without saving discards every setting changed here, the secrets
  // entered with them.
  function closeWithoutSaving() {
    discardSecretsEntered();
    handleModalClose();
  }

  function closeAndSetAppTour() {
    closeWithoutSaving();
    setAppTourStep(23);
  }

  return (
    <Modal
      show={showModal}
      onHide={activeAppTour ? closeAndSetAppTour : closeWithoutSaving}
      // While the map is being edited, Save and Close are hidden until its
      // own Done or Cancel, so neither Escape nor a click beside the dialog
      // may close it and throw that work away. Escape is refused quietly: the
      // map's editors use it, and it is no attempt to leave.
      onEscapeKeyDown={
        editingOnMap ? (event) => event.preventDefault() : undefined
      }
      backdrop={editingOnMap ? "static" : true}
      className="dataviewer"
      dialogClassName="semiWideModalDialog"
      style={showingSubModal && { zIndex: 1050 }}
      aria-label={"DataViewer Modal"}
    >
      <Modal.Header closeButton={!editingOnMap}>
        <Modal.Title className="no-caret">
          {editingOnMap
            ? "Editing on the map — finish with Done or Cancel"
            : "Edit Visualization"}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <StyledContainer>
          <StyledRow>
            <StyledCol
              className={"justify-content-center h-100 col-4 dataviewer-inputs"}
              $hidden={editingOnMap}
              data-testid="dataviewer-inputs"
            >
              <StyledTabContainer>
                <Tabs
                  activeKey={tabKey}
                  onSelect={(k) => setTabKey(k)}
                  id="visualization-tabs"
                  className="mb-3"
                >
                  <Tab
                    eventKey="visualization"
                    title="Visualization"
                    aria-label="visualizationTab"
                    className="visualizationTab"
                  >
                    <VisualizationPane
                      gridItemIndex={gridItemIndex}
                      setGridItemMessage={setGridItemMessage}
                      selectedVizTypeOption={selectedVizTypeOption}
                      setSelectVizTypeOption={setSelectVizTypeOption}
                      vizArguments={vizArguments}
                      setVizArguments={setVizArguments}
                      vizType={vizType}
                      setVizType={setVizType}
                      setVizData={setVizData}
                      setVizMetadata={setVizMetadata}
                      vizInputsValues={vizInputsValues}
                      setVizInputsValues={setVizInputsValues}
                      variableInputValue={variableInputValue}
                      setVariableInputValue={setVariableInputValue}
                      settings={settings}
                      setSettings={setSettings}
                      visualizationRef={visualizationRef}
                      setShowingSubModal={setShowingSubModal}
                      requestId={requestId.current}
                      annotationEditing={annotationEditing}
                      mapControlsEditing={mapControlsEditing}
                    />
                  </Tab>
                  <Tab
                    eventKey="settings"
                    title="Settings"
                    aria-label="settingsTab"
                    className="settingsTab"
                  >
                    <SettingsPane
                      settings={settings}
                      setSettings={setSettings}
                      // A Text item is edited, not previewed: the right side
                      // shows the text editor, so no visualization ever
                      // loads to set vizType. Name it from the selection.
                      // So is a map: nothing on the tab waits for its
                      // preview, which may not have loaded yet.
                      vizType={
                        selectedVizTypeOption?.value === "Text"
                          ? "text"
                          : selectedVizTypeOption?.type === "map"
                            ? "map"
                            : vizType
                      }
                      visualizationRef={visualizationRef}
                      vizInputsValues={vizInputsValues}
                      optionalArgs={selectedVizTypeOption?.optional_args}
                    />
                  </Tab>
                </Tabs>
              </StyledTabContainer>
            </StyledCol>
            <StyledVizCol
              className={`justify-content-center h-100 ${
                editingOnMap ? "col-12" : "col-8"
              }`}
            >
              {selectedVizTypeOption?.value === "Text" ? (
                <PaddedBottomDiv>
                  <TextEditor
                    textValue={vizInputsValues.text}
                    onChange={(htmlText) =>
                      setVizInputsValues({ text: htmlText })
                    }
                    // A tile setting, saved with the others: top is the
                    // default and is saved as no setting at all.
                    verticalAlign={settings.verticalAlign}
                    onVerticalAlignChange={(value) =>
                      setSettings((prev) => {
                        const { verticalAlign, ...rest } = prev;
                        return value === "top"
                          ? rest
                          : { ...rest, verticalAlign: value };
                      })
                    }
                  />
                </PaddedBottomDiv>
              ) : (
                <Visualization
                  vizRef={visualizationRef}
                  vizType={vizType}
                  vizData={vizData}
                  dataviewerViz={true}
                  vizMetadata={updateObjectWithVariableInputs({
                    args: settings,
                    variableInputs: variableInputValues,
                    variableInputDateFormats,
                  })}
                  progressMessage={getMessageForRequest(requestId.current)}
                  annotationEditing={annotationEditing}
                />
              )}
            </StyledVizCol>
          </StyledRow>
        </StyledContainer>
      </Modal.Body>
      {!editingOnMap && (
        <Modal.Footer>
          <CustomAlert
            alertType={"warning"}
            showAlert={showAlert}
            setShowAlert={setShowAlert}
            alertMessage={alertMessage}
          />
          <Button
            variant="secondary"
            onClick={activeAppTour ? closeAndSetAppTour : closeWithoutSaving}
            aria-label="dataviewer-close-button"
            className="dataviewer-close-button"
          >
            Close
          </Button>
          <Button
            variant="success"
            className="dataviewer-save-button"
            aria-label="dataviewer-save-button"
            onClick={activeAppTour ? () => {} : saveChanges}
          >
            Save
          </Button>
        </Modal.Footer>
      )}
    </Modal>
  );
}

// The map-edit context wraps the whole modal, so the modal itself can tell
// when its preview map is being edited.
function DataViewerModal(props) {
  return (
    <MapContextProvider>
      <DataViewerContent {...props} />
    </MapContextProvider>
  );
}

DataViewerModal.propTypes = {
  setGridItemMessage: PropTypes.func,
  setShowGridItemMessage: PropTypes.func,
  showModal: PropTypes.bool,
  handleModalClose: PropTypes.func,
};

DataViewerContent.propTypes = DataViewerModal.propTypes;

export default DataViewerModal;
