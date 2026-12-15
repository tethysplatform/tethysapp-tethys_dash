import { useState } from "react";
import styled from "styled-components";
import LegendRenderer from "components/map/LegendRenderer";
import FloatingMapControl, {
  MapSizedControlContainer,
} from "components/map/FloatingMapControl";
import { FaTimes, FaListUl } from "react-icons/fa";
import PropTypes from "prop-types";

// Positioning stays here, on the anchor FloatingMapControl leaves behind, so
// the corner is defined in one place. The control itself is portalled to the
// body: a fill-viewport tile is position:fixed and seals its subtree into a
// stacking context, which no descendant z-index can escape.
const LegendWrapper = styled(FloatingMapControl)`
  position: absolute;
  /* Above the floating toolbar when the map fills a phone's viewport (App.scss). */
  bottom: max(1rem, var(--ts-tile-bottom-left-inset, 0px));
  left: 1rem;
`;

const LegendControlContainer = styled.div`
  background-color: white;
  padding: ${(props) => (props.$isexpanded ? "10px" : "5px")};
  z-index: 1000;
  border: 1px solid #ccc;
  border-radius: 4px;
  width: ${(props) => (props.$isexpanded ? "13vw" : "40px")};
  max-width: 20vw;
  /* Three-quarters of the MAP, not of the viewport. The control is portalled to
     document.body, so a viewport-relative cap would happily overflow a short
     map tile and paint over neighbouring grid items. */
  max-height: ${(props) => props.$maxheight};
  height: ${(props) => (props.$isexpanded ? "auto" : "40px")};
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

const CloseButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  font-size: 18px;
  position: absolute;
  top: 5px;
  right: 5px;
`;

const LegendControl = ({ legendItems, mapDivRef }) => {
  const [isexpanded, setisexpanded] = useState(false);

  return (
    <div aria-label="Map Legend">
      {legendItems.filter((item) => item !== null).length > 0 && (
        <LegendWrapper mapDivRef={mapDivRef}>
          <MapSizedControlContainer
            container={LegendControlContainer}
            expanded={isexpanded}
            aria-label="Legend Control"
            className="legend-control"
          >
            {isexpanded ? (
              <>
                <b>Legend</b>
                <CloseButton
                  aria-label="Close Legend Control"
                  onClick={() => setisexpanded(false)}
                >
                  <FaTimes />
                </CloseButton>
                <div
                  style={{
                    marginTop: "20px",
                    width: "100%",
                  }}
                  aria-label="Legend Items"
                  className="legend-items-container"
                >
                  {legendItems.map((legendGroup, groupIndex) => (
                    <LegendRenderer key={groupIndex} legend={legendGroup} />
                  ))}
                </div>
              </>
            ) : (
              // Collapsed control - show the layers icon button
              <ControlButton
                aria-label="Show Legend Control"
                onClick={() => setisexpanded(true)}
              >
                <FaListUl />
              </ControlButton>
            )}
          </MapSizedControlContainer>
        </LegendWrapper>
      )}
    </div>
  );
};

LegendControl.propTypes = {
  legendItems: PropTypes.arrayOf(
    PropTypes.shape({
      title: PropTypes.string, // Title for layer legend
      items: PropTypes.arrayOf(
        PropTypes.shape({
          label: PropTypes.string, // Label for legend item
          color: PropTypes.string, // Color for legend item
          symbol: PropTypes.string, // Symbol for legend item
        }),
      ),
    }),
  ),
  /** The map div this legend belongs to, for the map-relative height cap. */
  mapDivRef: PropTypes.shape({ current: PropTypes.any }),
};

export default LegendControl;
