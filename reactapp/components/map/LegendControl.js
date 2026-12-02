import { useState } from "react";
import styled from "styled-components";
import LegendRenderer from "components/map/LegendRenderer";
import FloatingMapControl, {
  MapSizedControlContainer,
} from "components/map/FloatingMapControl";
import { FaTimes, FaListUl } from "react-icons/fa";
import PropTypes from "prop-types";

// The corner is MapControlLayout's to choose. These only let the control
// shrink when its corner runs short of height, so an open legend scrolls
// rather than running off the map.
const LegendRoot = styled.div`
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-width: 100%;
`;

const LegendWrapper = styled(FloatingMapControl)`
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-width: 100%;
`;

const LegendControlContainer = styled.div`
  background-color: white;
  padding: ${(props) => (props.$isexpanded ? "10px" : "5px")};
  z-index: 1000;
  border: 1px solid #ccc;
  border-radius: 4px;
  width: ${(props) => (props.$isexpanded ? "13vw" : "40px")};
  /* Never wider than its column, which is half the map. */
  max-width: 100%;
  /* Three-quarters of the MAP, not of the viewport, so a viewport-relative cap
     cannot overflow a short map tile. */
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
    <LegendRoot aria-label="Map Legend">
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
    </LegendRoot>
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
