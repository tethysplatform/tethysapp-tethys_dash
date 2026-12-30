import { useMemo, useRef, useLayoutEffect, useState } from "react";
import PropTypes from "prop-types";
import styled from "styled-components";
import FeatureScopedVariableInputs from "components/contexts/FeatureScopedVariableInputs";
import DashboardLayout from "components/dashboard/DashboardLayout";
import { TabContext, EditingContext } from "components/contexts/Contexts";
import EditableTabs, {
  fillWithOpenTab,
} from "components/dashboard/EditableTabs";
import { POPUP_TAB_ID } from "components/map/viewGroup";
import { readPopupTabs } from "components/modals/PopupModal/popupTabs";

export const DEFAULT_ROW_HEIGHT = 30;
const TARGET_ROWS = 20;

const Body = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0.25rem 0;
  ${fillWithOpenTab}
`;

const GridContainer = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  overflow-x: hidden;
  overflow-y: auto;
  /* Reserve the vertical scrollbar's width whether or not it's currently
     visible. Without this the scrollbar flickers between visible/hidden as
     embedded plots' resize observers re-measure on every appearance — the
     classic ResizeObserver feedback loop. The reserved gutter keeps the
     inner width stable and lets Plotly settle in one frame. */
  scrollbar-gutter: stable;
`;

const EmptyHint = styled.p`
  color: #6c757d;
  font-size: 0.9rem;
  text-align: center;
  margin: 1rem 0;
`;

export function deriveRowHeight(containerHeight) {
  if (!containerHeight || !Number.isFinite(containerHeight)) {
    return DEFAULT_ROW_HEIGHT;
  }
  // Fractional rowHeight is intentional: with Math.floor an item at
  // h=TARGET_ROWS could be up to 19px short of the body height (~5% gap
  // on small modals). RGL accepts non-integer rowHeight, so dividing
  // cleanly gives h=TARGET_ROWS an exact 100% fill. Clamp to >=1 only to
  // avoid pathological zero/sub-pixel rows at tiny containers.
  return Math.max(1, containerHeight / TARGET_ROWS);
}

// Runtime view: never editable. Editing happens in PopupLayoutEditor.
const NOT_EDITING = { isEditing: false };

const PopupBody = ({ feature, popupConfig, activeTabId, setActiveTabId }) => {
  // The open tab's grid area: a hidden one has no height to measure.
  const bodyRef = useRef(null);
  const [rowHeight, setRowHeight] = useState(DEFAULT_ROW_HEIGHT);

  // Each tab's layout has a context of its own, holding only that tab under
  // the popup's id, by which its tiles know they are in a popup.
  const tabs = useMemo(
    () =>
      readPopupTabs(popupConfig).map((tab) => ({
        ...tab,
        context: {
          tabs: [{ ...tab, id: POPUP_TAB_ID }],
          activeTabId: POPUP_TAB_ID,
        },
      })),
    [popupConfig],
  );
  const openTabId = (tabs.find(({ id }) => id === activeTabId) ?? tabs[0]).id;

  useLayoutEffect(() => {
    const node = bodyRef.current;
    if (!node) return undefined;

    const apply = () => {
      const rect = node.getBoundingClientRect();
      const next = deriveRowHeight(rect.height);
      setRowHeight((prev) => (prev === next ? prev : next));
    };

    apply();

    if (typeof window === "undefined" || !window.ResizeObserver) {
      return undefined;
    }
    const observer = new window.ResizeObserver(() => apply());
    observer.observe(node);
    return () => observer.disconnect();
  }, [openTabId]);

  return (
    <Body data-testid="popup-modal-chrome">
      <FeatureScopedVariableInputs feature={feature}>
        <EditableTabs
          tabs={tabs}
          activeTabId={openTabId}
          onSelect={setActiveTabId}
          renderPanel={({ id, gridItems, context }) => (
            <GridContainer
              ref={id === openTabId ? bodyRef : null}
              data-testid="popup-modal-chrome-grid-container"
            >
              {gridItems.length === 0 ? (
                <EmptyHint data-testid="popup-modal-chrome-empty">
                  No visualizations have been configured for this{" "}
                  {tabs.length > 1 ? "tab" : "popup"}.
                </EmptyHint>
              ) : (
                <TabContext.Provider value={context}>
                  <EditingContext.Provider value={NOT_EDITING}>
                    <DashboardLayout
                      tabId={POPUP_TAB_ID}
                      gridItems={gridItems}
                      shouldLoad={id === openTabId}
                      responsive
                      rowHeight={rowHeight}
                      allowOverlap={false}
                    />
                  </EditingContext.Provider>
                </TabContext.Provider>
              )}
            </GridContainer>
          )}
        />
      </FeatureScopedVariableInputs>
    </Body>
  );
};

/**
 * `PopupModalChrome` — body contents of the modal popup. Wraps the embedded
 * DashboardLayout in `<FeatureScopedVariableInputs feature={feature}>` so the
 * configured visualizations see the clicked feature's attributes under the
 * `feature.*` namespace.
 *
 * Multi-feature navigation lives in `PopupModal`'s header (via the
 * `leadingControls` prop wired up in Map.js), NOT here — keeping the chrome
 * focused on rendering the active feature's body. The parent owns the
 * active-feature state and just hands us the resolved `feature`. The open tab
 * is kept here, above the body that is remounted for each `featureIndex`, so
 * stepping through a layer's features stays on it.
 */
const PopupModalChrome = ({ feature, featureIndex, popupConfig }) => {
  const [activeTabId, setActiveTabId] = useState(null);
  return (
    <PopupBody
      key={featureIndex}
      feature={feature}
      popupConfig={popupConfig}
      activeTabId={activeTabId}
      setActiveTabId={setActiveTabId}
    />
  );
};

const featurePropType = PropTypes.shape({
  layerName: PropTypes.string,
  // eslint-disable-next-line react/forbid-prop-types
  attributes: PropTypes.object,
  // eslint-disable-next-line react/forbid-prop-types
  geometry: PropTypes.any,
});
const popupConfigPropType = PropTypes.shape({
  id: PropTypes.number,
  mode: PropTypes.oneOf(["table", "modal"]),
  // eslint-disable-next-line react/forbid-prop-types
  position: PropTypes.object,
  titleTemplate: PropTypes.string,
  // eslint-disable-next-line react/forbid-prop-types
  gridItems: PropTypes.array,
  tabs: PropTypes.arrayOf(
    PropTypes.shape({ id: PropTypes.string, name: PropTypes.string }),
  ),
});

PopupBody.propTypes = {
  feature: featurePropType,
  popupConfig: popupConfigPropType,
  activeTabId: PropTypes.string,
  setActiveTabId: PropTypes.func.isRequired,
};

PopupModalChrome.propTypes = {
  feature: featurePropType,
  // Which of the clicked features this is; the body remounts when it changes.
  featureIndex: PropTypes.number,
  popupConfig: popupConfigPropType,
};

PopupModalChrome.defaultProps = {
  feature: null,
  featureIndex: 0,
  popupConfig: null,
};

export default PopupModalChrome;
