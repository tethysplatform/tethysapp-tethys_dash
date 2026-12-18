import PropTypes from "prop-types";
import styled from "styled-components";
import {
  groupMapControlsByCorner,
  mapControlsPropType,
} from "components/map/mapControls";

/**
 * Where everything floating over a map is laid out: the alerts across the top,
 * then each control in the corner its placement names.
 *
 * One overlay rather than each control positioning itself, so nothing can land
 * on anything else: controls sharing a corner stack, a top-corner control sits
 * below an alert rather than under it, and the top and bottom groups on one
 * side share that side's height -- so two open panels shrink and scroll rather
 * than overlap or run off the map. Each column is capped at half the map's
 * width for the same reason across the map.
 *
 * The overlay ignores the pointer, so the map under its empty areas still pans
 * and clicks; only the controls themselves take it.
 */

const Overlay = styled.div`
  position: absolute;
  inset: 1rem;
  /* Above the OpenLayers viewport, which is appended to the map div after
     React's children and so paints over anything left at z-index auto. Without
     this an alert showed for a frame and was then covered by the canvas --
     all but its close button, which Bootstrap gives a z-index of its own
     (.alert-dismissible .btn-close) that escapes the unpositioned alert. The
     map div is an isolated stacking context, so this orders the controls
     against the map and never against another grid item. */
  z-index: 1000;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
`;

const AlertsRow = styled.div`
  flex: none;
  pointer-events: auto;
`;

const CornersRow = styled.div`
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  /* Clears what the dashboard tile draws over the map's top edge: the item
     menu at the top right while editing, the attribution icon at the top left.
     Kept whether or not either is showing, so the controls do not jump when
     the dashboard enters edit mode. */
  padding-top: 2.25rem;
`;

// What a fill-viewport tile asks each bottom corner to clear: the floating
// toolbar, which always sits over its bottom right and, on a phone, its bottom
// left too (App.scss). The overlay's inset already gives 1rem of it.
const BOTTOM_INSET = {
  left: "--ts-tile-bottom-left-inset",
  right: "--ts-tile-bottom-right-inset",
};

const Column = styled.div`
  flex: 0 1 auto;
  max-width: 50%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: ${(props) =>
    props.$side === "left" ? "flex-start" : "flex-end"};
  padding-bottom: max(
    0px,
    calc(var(${(props) => BOTTOM_INSET[props.$side]}, 0px) - 1rem)
  );
`;

// Nearest the corner first: a top group stacks downward, a bottom group upward.
const Group = styled.div`
  flex: 0 1 auto;
  min-height: 0;
  max-width: 100%;
  display: flex;
  flex-direction: ${(props) => (props.$bottom ? "column-reverse" : "column")};
  align-items: inherit;
  gap: 0.5rem;
  ${(props) => props.$bottom && "margin-top: auto;"}
`;

const Slot = styled.div`
  pointer-events: auto;
  min-height: 0;
  max-width: 100%;
  display: flex;
  flex-direction: column;
  align-items: inherit;
`;

// Every corner is rendered, empty or not, so neither group's position in its
// column depends on whether the other one has controls.
const SIDES = [
  ["left", ["top-left", "bottom-left"]],
  ["right", ["top-right", "bottom-right"]],
];

const MapControlLayout = ({ placements, controls, alerts, info }) => {
  const groups = groupMapControlsByCorner(placements);
  const itemsFor = (corner) => {
    const items = groups[corner]
      .filter((key) => controls?.[key])
      .map((key) => [key, controls[key]]);
    // The DataViewer's readout keeps the top-right corner it always had.
    return corner === "top-right" && info ? [["info", info], ...items] : items;
  };

  return (
    <Overlay data-testid="map-control-layout">
      {alerts && <AlertsRow data-testid="map-alerts-row">{alerts}</AlertsRow>}
      <CornersRow>
        {SIDES.map(([side, corners]) => (
          <Column key={side} $side={side}>
            {corners.map((corner) => (
              <Group
                key={corner}
                data-testid={`map-controls-${corner}`}
                $bottom={corner.startsWith("bottom")}
              >
                {itemsFor(corner).map(([key, element]) => (
                  <Slot key={key} data-testid={`map-control-slot-${key}`}>
                    {element}
                  </Slot>
                ))}
              </Group>
            ))}
          </Column>
        ))}
      </CornersRow>
    </Overlay>
  );
};

MapControlLayout.propTypes = {
  /** Where each control sits, as `resolveMapControls` returns it. */
  placements: mapControlsPropType.isRequired,
  /** The element for each control key; a falsy entry renders nothing. */
  controls: PropTypes.objectOf(PropTypes.node),
  /** Alerts, laid across the top above every corner. */
  alerts: PropTypes.node,
  /** The DataViewer's map readout, first in the top-right corner. */
  info: PropTypes.node,
};

export default MapControlLayout;
