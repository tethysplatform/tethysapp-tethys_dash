import PropTypes from "prop-types";
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from "react";
import Modal from "react-bootstrap/Modal";
import Button from "react-bootstrap/Button";
import styled from "styled-components";
import { v4 as uuidv4 } from "uuid";
import { FaPlus } from "react-icons/fa";
import {
  TabContext,
  EditingContext,
  DisabledEditingMovementContext,
} from "components/contexts/Contexts";
import DashboardLayout from "components/dashboard/DashboardLayout";
import EditableTabs, {
  fillWithOpenTab,
} from "components/dashboard/EditableTabs";
import { readPx } from "components/layout/headerMode";
import { POPUP_TAB_ID } from "components/map/viewGroup";
import "components/modals/wideModal.css";
import { deriveRowHeight } from "components/modals/PopupModal/PopupModalChrome";
import {
  maxGridItemI,
  moveGridItem,
  newTabName,
  readPopupTabs,
  writePopupTabs,
} from "components/modals/PopupModal/popupTabs";
import { useDiscardSecretsEntered } from "components/inputs/SecretInput";

const DEFAULT_POSITION = {
  leftPct: 20,
  topPct: 20,
  widthPct: 60,
  heightPct: 60,
};
const MIN_PREVIEW_WIDTH = 240;
const MIN_PREVIEW_HEIGHT = 160;
const PREVIEW_HEADER_HEIGHT = 60;
const PREVIEW_BODY_PADDING_Y = 8;

const noop = () => {};

const StyledModalBody = styled(Modal.Body)`
  display: flex;
  flex-direction: column;
  height: 80vh;
  padding: 0.75rem;
  overflow: hidden;
`;

const ChromeBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.5rem;
  padding: 0 0.25rem 0.5rem;
  flex: 0 0 auto;
  flex-wrap: wrap;
`;

const AddButton = styled(Button)`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
`;

const DimensionsLabel = styled.span`
  font-size: 0.85rem;
  color: #495057;
  margin-left: auto;
  white-space: nowrap;
`;

const PreviewBoundary = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: auto;
  background-color: #f1f3f5;
  border-radius: 4px;
  padding: 0.5rem;
`;

const PreviewSizedBox = styled.div`
  flex: 0 0 auto;
  background-color: #ffffff;
  border: 1px solid #adb5bd;
  border-radius: 4px;
  box-shadow: 0 0 0 4px rgba(13, 110, 253, 0.08);
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
`;

const PreviewHeader = styled.div`
  flex: 0 0 ${PREVIEW_HEADER_HEIGHT}px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid rgba(0, 0, 0, 0.15);
  background-color: #f8f9fa;
  color: #6c757d;
  font-size: 0.85rem;
  font-style: italic;
  user-select: none;
`;

const PreviewHeaderClose = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 4px;
  font-size: 1.1rem;
  line-height: 1;
  color: #adb5bd;
  border: 1px dashed #ced4da;
`;

const PreviewBodyArea = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  padding: ${PREVIEW_BODY_PADDING_Y}px 0;
  display: flex;
  flex-direction: column;
  ${fillWithOpenTab}
`;

const GridContainer = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  overflow: auto;
  position: relative;
`;

const EmptyHint = styled.p`
  color: #6c757d;
  font-size: 0.9rem;
  text-align: center;
  margin: 1rem 0;
`;

function computePreviewDimensions({
  position,
  viewportWidth,
  viewportHeight,
  availableWidth,
  availableHeight,
}) {
  const widthPct = position?.widthPct ?? DEFAULT_POSITION.widthPct;
  const heightPct = position?.heightPct ?? DEFAULT_POSITION.heightPct;

  const trueWidth = (viewportWidth * widthPct) / 100;
  const trueHeight = (viewportHeight * heightPct) / 100;

  const fitsHorizontally =
    !Number.isFinite(availableWidth) || trueWidth <= availableWidth;
  const fitsVertically =
    !Number.isFinite(availableHeight) || trueHeight <= availableHeight;

  if (fitsHorizontally && fitsVertically) {
    return {
      trueWidth,
      trueHeight,
      displayWidth: Math.max(MIN_PREVIEW_WIDTH, trueWidth),
      displayHeight: Math.max(MIN_PREVIEW_HEIGHT, trueHeight),
      scaled: false,
    };
  }

  const scaleX = availableWidth / trueWidth;
  const scaleY = availableHeight / trueHeight;
  const scale = Math.min(scaleX, scaleY);
  return {
    trueWidth,
    trueHeight,
    displayWidth: Math.max(MIN_PREVIEW_WIDTH, Math.floor(trueWidth * scale)),
    displayHeight: Math.max(MIN_PREVIEW_HEIGHT, Math.floor(trueHeight * scale)),
    scaled: true,
  };
}

export function buildNewGridItem(localGridItems) {
  return {
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "",
    args_string: "{}",
    metadata_string: JSON.stringify({ refreshRate: 0 }),
    uuid: uuidv4(),
    id: null,
    i: `${maxGridItemI(localGridItems) + 1}`,
  };
}

export function getInitialViewportSize() {
  return {
    width: typeof window !== "undefined" ? window.innerWidth : 1920,
    height: typeof window !== "undefined" ? window.innerHeight : 1080,
  };
}

const PopupLayoutEditor = ({
  show,
  onClose,
  popupConfig,
  onSave,
  layerName,
  outsideGridItems,
}) => {
  const [localTabs, setLocalTabs] = useState(() => readPopupTabs(popupConfig));
  const [selectedTabId, setSelectedTabId] = useState(null);
  // The first tab until another is picked, and once the one picked is deleted.
  const openTab =
    localTabs.find(({ id }) => id === selectedTabId) ?? localTabs[0];
  const hasTabBar = localTabs.length > 1;
  // The popup tiles' secrets entered and kept in their own editors are part
  // of this layout's edit.
  const discardSecretsEntered = useDiscardSecretsEntered();

  // Re-seed local state whenever the editor (re-)opens. popupConfig is
  // intentionally omitted from the dep list — re-seeding on every parent
  // rerender that creates a new object identity would wipe in-progress
  // edits, and the [show] gate is what we actually want.
  useEffect(() => {
    if (show) {
      setLocalTabs(readPopupTabs(popupConfig));
      setSelectedTabId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  const boundaryRef = useRef(null);
  const [boundarySize, setBoundarySize] = useState({
    width: NaN,
    height: NaN,
  });

  useLayoutEffect(() => {
    if (!show) return undefined;
    const node = boundaryRef.current;
    if (!node) return undefined;

    const apply = () => {
      const rect = node.getBoundingClientRect();
      setBoundarySize((prev) => {
        if (prev.width === rect.width && prev.height === rect.height) {
          return prev;
        }
        return { width: rect.width, height: rect.height };
      });
    };

    apply();

    if (typeof window === "undefined" || !window.ResizeObserver) {
      return undefined;
    }
    const observer = new window.ResizeObserver(() => apply());
    observer.observe(node);
    return () => observer.disconnect();
  }, [show]);

  const [viewportSize, setViewportSize] = useState(getInitialViewportSize);

  useEffect(() => {
    if (!show || typeof window === "undefined") return undefined;
    const onResize = () => {
      setViewportSize({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [show]);

  const { trueWidth, trueHeight, displayWidth, displayHeight, scaled } =
    useMemo(
      () =>
        computePreviewDimensions({
          position: popupConfig?.position,
          viewportWidth: viewportSize.width,
          viewportHeight: viewportSize.height,
          availableWidth: boundarySize.width,
          availableHeight: boundarySize.height,
        }),
      [popupConfig, viewportSize, boundarySize],
    );

  const gridAreaHeight = Math.max(
    1,
    displayHeight -
      PREVIEW_HEADER_HEIGHT -
      2 * PREVIEW_BODY_PADDING_Y -
      (hasTabBar ? readPx("--ts-tab-bar-height", 44) : 0),
  );
  const rowHeight = useMemo(
    () => deriveRowHeight(gridAreaHeight),
    [gridAreaHeight],
  );

  const widthPct = popupConfig?.position?.widthPct ?? DEFAULT_POSITION.widthPct;
  const heightPct =
    popupConfig?.position?.heightPct ?? DEFAULT_POSITION.heightPct;

  function updateLocalTab(tabId, updates) {
    setLocalTabs((prev) =>
      prev.map((tab) => (tab.id === tabId ? { ...tab, ...updates } : tab)),
    );
  }

  // Each tab's layout has a context of its own, holding only that tab under
  // the popup's id, by which its tiles know they are in a popup. The other
  // tabs' items are among those outside it.
  const tabContextValues = useMemo(
    () =>
      new Map(
        localTabs.map(({ id, gridItems }) => {
          const popupTab = { id: POPUP_TAB_ID, name: "popup", gridItems };
          const otherTabs = localTabs.filter((tab) => tab.id !== id);
          return [
            id,
            {
              tabs: [popupTab],
              activeTabId: POPUP_TAB_ID,
              setActiveTabId: noop,
              addTab: noop,
              importTabs: noop,
              updateTab: (_tabId, updates) => {
                if (updates && Array.isArray(updates.gridItems)) {
                  updateLocalTab(id, { gridItems: updates.gridItems });
                }
              },
              deleteTab: noop,
              reorderTabs: noop,
              resetTabs: noop,
              outsideGridItems: [
                ...(outsideGridItems ?? []),
                ...otherTabs.flatMap((tab) => tab.gridItems),
              ],
              getActiveTab: () => popupTab,
              getTab: () => popupTab,
              // The tabs a tile's menu can move it to, and the move.
              otherTabs,
              moveToTab: (index, toId) =>
                setLocalTabs((prev) => moveGridItem(prev, id, index, toId)),
            },
          ];
        }),
      ),
    [localTabs, outsideGridItems],
  );

  // Always editing inside the sub-editor regardless of host edit mode (R12).
  const editingContextValue = useMemo(
    () => ({ isEditing: true, setIsEditing: noop }),
    [],
  );

  const disabledEditingMovementContextValue = useMemo(
    () => ({
      disabledEditingMovement: false,
      setDisabledEditingMovement: noop,
    }),
    [],
  );

  function handleAddGridItem() {
    const newGridItem = buildNewGridItem(
      localTabs.flatMap(({ gridItems }) => gridItems),
    );
    updateLocalTab(openTab.id, {
      gridItems: [...openTab.gridItems, newGridItem],
    });
  }

  function handleAddTab() {
    const newTab = {
      id: uuidv4(),
      name: newTabName(localTabs),
      gridItems: [],
    };
    setLocalTabs([...localTabs, newTab]);
    setSelectedTabId(newTab.id);
  }

  function handleSave() {
    const { gridItems, tabs } = writePopupTabs(localTabs);
    onSave(gridItems, tabs);
  }

  function handleCancel() {
    discardSecretsEntered();
    onClose();
  }

  const titleText = layerName
    ? `Edit popup layout: ${layerName}`
    : "Edit popup layout";

  return (
    <Modal
      show={show}
      onHide={handleCancel}
      dialogClassName="wideModalDialog"
      aria-label="Popup Layout Editor Modal"
    >
      <Modal.Header closeButton>
        <Modal.Title>{titleText}</Modal.Title>
      </Modal.Header>
      <StyledModalBody>
        <ChromeBar>
          <AddButton
            variant="primary"
            size="sm"
            onClick={handleAddGridItem}
            aria-label="Add Popup Visualization Button"
          >
            <FaPlus />
            Add Visualization
          </AddButton>
          <AddButton
            variant="outline-primary"
            size="sm"
            onClick={handleAddTab}
            aria-label="Add Popup Tab Button"
          >
            <FaPlus />
            Add Tab
          </AddButton>
          {openTab.gridItems.length === 0 && (
            <EmptyHint>
              {hasTabBar ? "This tab" : "The popup grid"} is empty. Click
              &ldquo;Add Visualization&rdquo; to add the first tile.
            </EmptyHint>
          )}
          <DimensionsLabel
            data-testid="popup-layout-editor-dimensions"
            title={
              scaled
                ? `Scaled down to fit; true popup size at this viewport is ${Math.round(trueWidth)}×${Math.round(trueHeight)} px`
                : undefined
            }
          >
            Popup area: {Math.round(trueWidth)}&nbsp;×&nbsp;
            {Math.round(trueHeight)}&nbsp;px ({widthPct}% &times; {heightPct}%
            of viewport)
            {scaled ? " — scaled to fit" : ""}
          </DimensionsLabel>
        </ChromeBar>
        <PreviewBoundary
          ref={boundaryRef}
          aria-label="Popup Layout Preview Boundary"
        >
          <PreviewSizedBox
            aria-label="Popup Layout Preview Box"
            data-testid="popup-layout-editor-preview-box"
            style={{ width: displayWidth, height: displayHeight }}
          >
            <PreviewHeader
              data-testid="popup-layout-editor-preview-header"
              aria-hidden="true"
            >
              <span>Popup header (preview)</span>
              <PreviewHeaderClose>×</PreviewHeaderClose>
            </PreviewHeader>
            <PreviewBodyArea
              data-testid="popup-layout-editor-preview-body"
              data-grid-height={gridAreaHeight}
            >
              <EditableTabs
                tabs={localTabs}
                activeTabId={openTab.id}
                isEditing
                onSelect={setSelectedTabId}
                onAdd={handleAddTab}
                onRename={(tabId, name) => updateLocalTab(tabId, { name })}
                onDelete={(tabId) =>
                  setLocalTabs((prev) => prev.filter(({ id }) => id !== tabId))
                }
                onReorder={(tabs) => {
                  setLocalTabs(tabs);
                  // Still the open one, when it was open only as the first.
                  setSelectedTabId(openTab.id);
                }}
                renderPanel={(tab) => (
                  <GridContainer aria-label="Popup Layout Grid Container">
                    <TabContext.Provider value={tabContextValues.get(tab.id)}>
                      <EditingContext.Provider value={editingContextValue}>
                        <DisabledEditingMovementContext.Provider
                          value={disabledEditingMovementContextValue}
                        >
                          {/*
                        Editor uses non-responsive DashboardLayout so RGL
                        always works in the canonical 100-col coordinate
                        space (matches the runtime's lg layout). At narrow
                        preview widths the responsive grid would emit edits
                        in the current breakpoint's column system (4-col
                        xs, 12-col sm, etc.); persisting those straight
                        back into the lg layout produced "ghost reverts"
                        — a w=3 xs edit became a 3%-wide lg tile. The
                        runtime PopupModalChrome stays responsive so the
                        viewer's narrow viewports collapse correctly; the
                        editor just edits the canonical lg layout.
                      */}
                          <DashboardLayout
                            tabId={POPUP_TAB_ID}
                            gridItems={tab.gridItems}
                            shouldLoad={tab.id === openTab.id}
                            rowHeight={rowHeight}
                            allowOverlap={false}
                          />
                        </DisabledEditingMovementContext.Provider>
                      </EditingContext.Provider>
                    </TabContext.Provider>
                  </GridContainer>
                )}
              />
            </PreviewBodyArea>
          </PreviewSizedBox>
        </PreviewBoundary>
      </StyledModalBody>
      <Modal.Footer>
        <Button
          variant="secondary"
          onClick={handleCancel}
          aria-label="Cancel Popup Layout Editor"
        >
          Cancel
        </Button>
        <Button
          variant="success"
          onClick={handleSave}
          aria-label="Save Popup Layout Editor"
        >
          Save
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

PopupLayoutEditor.propTypes = {
  show: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  popupConfig: PropTypes.shape({
    mode: PropTypes.string,
    position: PropTypes.shape({
      leftPct: PropTypes.number,
      topPct: PropTypes.number,
      widthPct: PropTypes.number,
      heightPct: PropTypes.number,
    }),
    titleTemplate: PropTypes.string,
    // eslint-disable-next-line react/forbid-prop-types
    gridItems: PropTypes.array,
    tabs: PropTypes.arrayOf(
      PropTypes.shape({ id: PropTypes.string, name: PropTypes.string }),
    ),
  }),
  // Called with every tab's items as one list, and the tabs when there are
  // several (see popupTabs.js).
  onSave: PropTypes.func.isRequired,
  layerName: PropTypes.string,
  // The dashboard's grid items outside this popup layout, with unsaved edits,
  // so its variable inputs are checked against the names used there.
  // eslint-disable-next-line react/forbid-prop-types
  outsideGridItems: PropTypes.array,
};

PopupLayoutEditor.defaultProps = {
  outsideGridItems: undefined,
  popupConfig: null,
  layerName: null,
};

export default PopupLayoutEditor;
