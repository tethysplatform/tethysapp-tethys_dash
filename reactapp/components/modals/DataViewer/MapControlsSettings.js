import PropTypes from "prop-types";
import styled from "styled-components";
import CollapsibleSection from "components/inputs/CollapsibleSection";
import DataSelect from "components/inputs/DataSelect";
import {
  MAP_CONTROLS,
  MAP_CONTROL_PLACEMENTS,
  MAP_CONTROL_PLACEMENT_LABELS,
  asObject,
  resolveMapControls,
} from "components/map/mapControls";
import { findSelectOptionByValue } from "components/visualizations/utilities";

const SectionBody = styled.div`
  padding: 0.5rem 1rem;
`;

const Hint = styled.p`
  font-size: 0.875rem;
  color: #6c757d;
  margin-bottom: 0.5rem;
`;

// The lists sit side by side while the editor's column has room for both,
// and stack on a narrow screen: each is at least LIST_MIN_WIDTH wide, room
// for its longest choice ("Bottom right") and the menu's arrow. The column is
// a third of the dialog, so they stack below a window about 1290px wide.
const Lists = styled.div`
  display: flex;
  flex-wrap: wrap;
  column-gap: 1rem;
`;

const LIST_MIN_WIDTH = "10rem";
const LIST_DIV_PROPS = {
  style: { flex: `1 1 ${LIST_MIN_WIDTH}`, minWidth: 0 },
};

// The menu opens on the page body, above the modal (Bootstrap's sits at
// 1055), rather than inside the editor's column. That column scrolls, so a
// menu drawn inside it was clipped at its bottom edge and the last options
// could not be reached.
const MENU_PORTAL_PROPS = {
  menuPortalTarget: document.body,
  menuPlacement: "auto",
  styles: { menuPortal: (base) => ({ ...base, zIndex: 1060 }) },
};

const PLACEMENT_OPTIONS = MAP_CONTROL_PLACEMENTS.map((value) => ({
  value,
  label: MAP_CONTROL_PLACEMENT_LABELS[value],
}));

/**
 * The visualization editor's Map Controls section: where each map control
 * sits, chosen per grid item and saved in its metadata as `mapControls`. The
 * same for a built-in map and a plugin's.
 *
 * Only a choice that differs from what the map would do without one is saved,
 * as Map Selection does: picking the plugin's own placement removes the entry,
 * so the map keeps following the plugin if its default later changes. Until
 * that default is known (`ready`), the lists are shown empty and disabled
 * rather than offering a placement the map may not have.
 */
const MapControlsSettings = ({
  mapControls,
  pluginDefaults,
  layerControl,
  ready = true,
  setSettings,
}) => {
  const unset = resolveMapControls({ pluginDefaults, layerControl });
  const current = resolveMapControls({
    metadata: mapControls,
    pluginDefaults,
    layerControl,
  });

  const onChange = (key) => (option) =>
    setSettings((prev) => {
      const { mapControls: previous, ...rest } = prev;
      // Keys for controls this version does not know are kept, so a setting
      // saved by a newer version survives an edit here.
      const saved = { ...asObject(previous) };
      if (option.value === unset[key]) {
        delete saved[key];
      } else {
        saved[key] = option.value;
      }
      return Object.keys(saved).length ? { ...rest, mapControls: saved } : rest;
    });

  return (
    <CollapsibleSection title="Map Controls">
      <SectionBody aria-label="Map Controls Settings">
        {!ready && (
          <Hint>Placement is available once the map preview has loaded.</Hint>
        )}
        <Lists data-testid="map-controls-lists">
          {MAP_CONTROLS.map(({ key, label }) => (
            <DataSelect
              key={key}
              label={label}
              selectedOption={
                ready
                  ? findSelectOptionByValue(PLACEMENT_OPTIONS, current[key])
                  : null
              }
              onChange={onChange(key)}
              options={PLACEMENT_OPTIONS}
              creatable={false}
              isDisabled={!ready}
              divProps={{ ...LIST_DIV_PROPS, "data-testid": `list-${key}` }}
              {...MENU_PORTAL_PROPS}
            />
          ))}
        </Lists>
      </SectionBody>
    </CollapsibleSection>
  );
};

MapControlsSettings.propTypes = {
  /** The grid item's saved `mapControls` metadata. */
  mapControls: PropTypes.object,
  /** The placements the map's plugin returned, if any. */
  pluginDefaults: PropTypes.object,
  /** The map's legacy `layerControl` value. */
  layerControl: PropTypes.bool,
  /** Whether the placements above are known: a plugin's map learns them from
   *  its preview. */
  ready: PropTypes.bool,
  setSettings: PropTypes.func.isRequired,
};

/** What the visualization editor hands the section, or null when the
 *  visualization is not a map. */
export const mapControlsEditingPropType = PropTypes.shape({
  mapControls: PropTypes.object,
  pluginDefaults: PropTypes.object,
  layerControl: PropTypes.bool,
  ready: PropTypes.bool,
  setSettings: PropTypes.func.isRequired,
});

export default MapControlsSettings;
