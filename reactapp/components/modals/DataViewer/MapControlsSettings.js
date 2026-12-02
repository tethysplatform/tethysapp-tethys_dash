import PropTypes from "prop-types";
import styled from "styled-components";
import DataSelect from "components/inputs/DataSelect";
import {
  MAP_CONTROLS,
  MAP_CONTROL_PLACEMENTS,
  MAP_CONTROL_PLACEMENT_LABELS,
  resolveMapControls,
} from "components/map/mapControls";
import { findSelectOptionByValue } from "components/visualizations/utilities";

const Hint = styled.p`
  font-size: 0.875rem;
  color: #6c757d;
  margin-bottom: 0.5rem;
`;

// The menu opens on the page body, above the modal (Bootstrap's sits at
// 1055), rather than inside the Settings pane. Map Controls is the last thing
// in that pane, and the pane scrolls, so a menu drawn inside it was clipped at
// its bottom edge and the last options could not be reached.
const MENU_PORTAL_PROPS = {
  menuPortalTarget: typeof document === "undefined" ? null : document.body,
  menuPlacement: "auto",
  styles: { menuPortal: (base) => ({ ...base, zIndex: 1060 }) },
};

const PLACEMENT_OPTIONS = MAP_CONTROL_PLACEMENTS.map((value) => ({
  value,
  label: MAP_CONTROL_PLACEMENT_LABELS[value],
}));

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

/**
 * Where each map control sits, chosen per grid item and saved in its metadata
 * as `mapControls`. The same for a built-in map and a plugin's.
 *
 * Only a choice that differs from what the map would do without one is saved,
 * as Map Selection does: picking the plugin's own placement removes the entry,
 * so the map keeps following the plugin if its default later changes.
 */
const MapControlsSettings = ({
  mapControls,
  pluginDefaults,
  layerControl,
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
    <div aria-label="Map Controls Settings">
      <b>Map Controls</b>
      <Hint>
        Where each control sits on the map. Controls that share a corner stack,
        the first listed here nearest the corner.
      </Hint>
      {MAP_CONTROLS.map(({ key, label }) => (
        <DataSelect
          key={key}
          label={label}
          selectedOption={findSelectOptionByValue(
            PLACEMENT_OPTIONS,
            current[key],
          )}
          onChange={onChange(key)}
          options={PLACEMENT_OPTIONS}
          creatable={false}
          {...MENU_PORTAL_PROPS}
        />
      ))}
    </div>
  );
};

MapControlsSettings.propTypes = {
  /** The grid item's saved `mapControls` metadata. */
  mapControls: PropTypes.object,
  /** The placements the map's plugin returned, if any. */
  pluginDefaults: PropTypes.object,
  /** The map's legacy `layerControl` value. */
  layerControl: PropTypes.bool,
  setSettings: PropTypes.func.isRequired,
};

export default MapControlsSettings;
