import { useRef } from "react";
import PropTypes from "prop-types";
import NormalInput from "components/inputs/NormalInput";
import CheckboxInput from "components/inputs/CheckboxInput";
import { ENLARGEABLE_VIZ_TYPES } from "components/visualizations/EnlargedImage";
import BorderSettings from "components/modals/DataViewer/BorderSettings";
import BackgroundSettings from "components/modals/DataViewer/BackgroundSettings";
import Alert from "react-bootstrap/Alert";
import CustomMessaging from "components/modals/DataViewer/CustomMessaging";
import PlotlySettings from "components/modals/DataViewer/PlotlySettings";
import "components/modals/wideModal.css";

function checkTransparency(color) {
  const hex = color.slice(1);

  // Must be either 6 or 8 hex digits
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) return true;

  // If it's 8-digit hex, check alpha
  if (hex.length === 8) {
    const alpha = parseInt(hex.slice(6, 8), 16);
    return alpha === 0;
  }

  return false; // 6-digit hex has no alpha = opaque
}

function getBorderStyle(borderConfig) {
  const sides = ["top", "bottom", "left", "right"];
  const filteredSides = sides.filter(
    (side) =>
      borderConfig[side]?.style && borderConfig[side].style.value !== "none",
  );

  const hasAll = "all" in borderConfig;
  const hasSides = filteredSides.length === sides.length;

  if (hasAll && hasSides) {
    const allBorder = borderConfig.all;
    const isUniform = filteredSides.every((side) => {
      const border = borderConfig[side];
      return (
        border.color === allBorder.color &&
        border.style.value === allBorder.style.value &&
        border.width === allBorder.width
      );
    });

    if (isUniform) {
      return {
        border: `${allBorder.width}px ${allBorder.style.value} ${allBorder.color}`,
      };
    }
  }

  let borderStyles = {};
  filteredSides.forEach((side) => {
    const border = borderConfig[side];
    borderStyles[`border-${side}`] =
      `${border.width}px ${border.style.value} ${border.color}`;
  });

  return borderStyles;
}

function getShadowBox(borderSettings) {
  if (borderSettings?.border) {
    return `0 4px 8px ${borderSettings.border.split(" ")[2]}`;
  } else if (Object.keys(borderSettings).length > 0) {
    const boxShadows = [];
    if ("border-right" in borderSettings) {
      boxShadows.push(
        `4px 0 8px ${borderSettings["border-right"].split(" ")[2]}`,
      );
    }
    if ("border-left" in borderSettings) {
      boxShadows.push(
        `-4px 0 8px ${borderSettings["border-left"].split(" ")[2]}`,
      );
    }
    if ("border-bottom" in borderSettings) {
      boxShadows.push(
        `0 4px 8px ${borderSettings["border-bottom"].split(" ")[2]}`,
      );
    }
    if ("border-top" in borderSettings) {
      boxShadows.push(
        `0 -4px 8px ${borderSettings["border-top"].split(" ")[2]}`,
      );
    }
    return boxShadows.join(",");
  } else {
    return "0 4px 8px rgba(0, 0, 0, 0.1)";
  }
}

function getValidMessaging(obj) {
  return Object.fromEntries(
    Object.entries(obj).filter(([_, value]) => value.trim() !== ""),
  );
}

function SettingsPane({
  settings,
  setSettings,
  visualizationRef,
  vizInputsValues,
  vizType,
  optionalArgs,
}) {
  const settingsPaneRef = useRef(null);

  // Minutes, to one decimal place: 0.5 refreshes every 30 seconds. A second
  // decimal is rounded away as it is typed.
  const onRefreshRateChange = (e) => {
    const value = Math.round(parseFloat(e.target.value) * 10) / 10;
    if (value >= 0) {
      setSettings((prev) => ({ ...prev, refreshRate: value }));
    }
  };

  const onBoxShadowChange = (checked) => {
    setSettings((prev) => {
      if (checked) {
        return {
          ...prev,
          boxShadow: getShadowBox(prev.border ?? {}),
        };
      } else {
        const { boxShadow, ...rest } = prev;
        return rest;
      }
    });
  };

  const onAttributionChange = (checked) => {
    setSettings((prev) => {
      if (checked) {
        const { attribution, ...rest } = prev;
        return rest;
      } else {
        return { ...prev, attribution: false };
      }
    });
  };

  const onBackgroundColorChange = (color) => {
    setSettings((prev) => {
      const isTransparent = checkTransparency(color);
      const { backgroundColor, ...rest } = prev;
      return isTransparent ? rest : { ...rest, backgroundColor: color };
    });
  };

  const onBorderChange = (borderConfig) => {
    const newBorder = getBorderStyle(borderConfig);
    setSettings((prev) => {
      const hasBorder = Object.keys(newBorder).length > 0;
      const updated = {
        ...prev,
        ...(hasBorder ? { border: newBorder } : { border: undefined }),
        ...(prev.boxShadow ? { boxShadow: getShadowBox(newBorder) } : {}),
      };
      return updated;
    });
  };

  const onCustomMessagingChange = (customMessaging) => {
    const cleaned = getValidMessaging(customMessaging);
    setSettings((prev) => {
      const { customMessaging, ...rest } = prev;
      return Object.keys(cleaned).length > 0
        ? { ...rest, customMessaging: cleaned }
        : rest;
    });
  };

  const onFillViewportChange = (checked) => {
    setSettings((prev) => {
      if (checked) {
        return { ...prev, fillViewport: true };
      } else {
        const { fillViewport, ...rest } = prev;
        return rest;
      }
    });
  };

  const onHideScrollbarChange = (checked) => {
    setSettings((prev) => {
      if (checked) {
        return { ...prev, hideScrollbar: true };
      }
      const { hideScrollbar, ...rest } = prev;
      return rest;
    });
  };

  const onEnlargeOnClickChange = (checked) => {
    setSettings((prev) => {
      if (checked) {
        return { ...prev, enlargeOnClick: true };
      }
      const { enlargeOnClick, ...rest } = prev;
      return rest;
    });
  };

  const onEnforceAspectRatioChange = (checked) => {
    if (
      checked &&
      visualizationRef.current?.naturalWidth &&
      visualizationRef.current?.naturalHeight
    ) {
      const aspectRatio =
        visualizationRef.current.naturalWidth /
        visualizationRef.current.naturalHeight;

      setSettings((prev) => ({
        ...prev,
        aspectRatio,
        enforceAspectRatio: true,
      }));
    } else {
      setSettings((prev) => {
        const { enforceAspectRatio, ...rest } = prev;
        return rest;
      });
    }
  };

  // Text has no settings that wait on a loaded visualization, and its preview
  // is the editor -- which would leave the load warning up forever. Nor has a
  // map: its settings are in the Visualization tab, and its ref holds an
  // OpenLayers map, not an element, so the warning would never clear.
  const waitsForLoad = vizType !== "text" && vizType !== "map";

  return (
    <div ref={settingsPaneRef}>
      <NormalInput
        label="Refresh Rate (Minutes)"
        type="number"
        value={settings.refreshRate ?? 0}
        min={0}
        step={0.1}
        onChange={onRefreshRateChange}
        divProps={{ style: { marginBottom: ".5rem" } }}
      />
      <BorderSettings
        initialBorder={settings.border}
        onChange={onBorderChange}
        settingsPaneRef={settingsPaneRef}
      />
      <BackgroundSettings
        initialBackgroundColor={settings.backgroundColor}
        onChange={onBackgroundColorChange}
        settingsPaneRef={settingsPaneRef}
      />
      <CheckboxInput
        label="Use Box Shadow Styling"
        type="checkbox"
        value={!!settings.boxShadow}
        onChange={onBoxShadowChange}
        divProps={{ style: { marginBottom: ".5rem" } }}
      />
      <CheckboxInput
        label="Show Attribution"
        type="checkbox"
        value={settings.attribution !== false}
        onChange={onAttributionChange}
        divProps={{ style: { marginBottom: ".5rem" } }}
      />
      <CheckboxInput
        label="Fill Viewport"
        type="checkbox"
        value={!!settings.fillViewport}
        onChange={onFillViewportChange}
        divProps={{ style: { marginBottom: ".5rem" } }}
        infoTip="Fills the screen below the navigation when viewed, on any screen size. Stacking follows item order — items placed in front of it stay visible; reorder from the item menu where available."
      />
      {vizType === "text" && (
        <CheckboxInput
          label="Hide Scrollbar"
          type="checkbox"
          value={!!settings.hideScrollbar}
          onChange={onHideScrollbarChange}
          divProps={{ style: { marginBottom: ".5rem" } }}
          infoTip="Text that does not fit still scrolls with the mouse wheel or touch; only the scrollbar is hidden."
        />
      )}
      {ENLARGEABLE_VIZ_TYPES.includes(vizType) && (
        <CheckboxInput
          label="Click to Enlarge"
          type="checkbox"
          value={!!settings.enlargeOnClick}
          onChange={onEnlargeOnClickChange}
          divProps={{ style: { marginBottom: ".5rem" } }}
          infoTip="Clicking the image opens it larger, in front of the dashboard. Works while viewing the dashboard, not while editing it."
        />
      )}
      <CustomMessaging
        vizInputsValues={vizInputsValues}
        optionalArgs={optionalArgs}
        initialCustomMessaging={settings.customMessaging}
        onChange={onCustomMessagingChange}
      />
      {!waitsForLoad ? null : visualizationRef.current?.tagName ? (
        <>
          {visualizationRef.current.tagName.toLowerCase() === "img" &&
            visualizationRef.current.naturalWidth && (
              <CheckboxInput
                label="Enforce Aspect Ratio"
                type="checkbox"
                value={!!settings.enforceAspectRatio}
                onChange={onEnforceAspectRatioChange}
                inputProps={{ disabled: !!settings.fillViewport }}
                divProps={{ style: { marginBottom: "1rem" } }}
              />
            )}
        </>
      ) : (visualizationRef.current?.el?.className || "").includes("plotly") ? (
        <PlotlySettings
          settings={settings}
          setSettings={setSettings}
          visualizationRef={visualizationRef}
        />
      ) : (
        <Alert key={"warning"} variant={"warning"}>
          Visualization must be loaded to change additional settings.
        </Alert>
      )}
    </div>
  );
}

SettingsPane.propTypes = {
  settings: PropTypes.object,
  setSettings: PropTypes.func,
  vizType: PropTypes.string,
  vizInputsValues: PropTypes.object,
  optionalArgs: PropTypes.arrayOf(PropTypes.string), // the plugin's optional args
  visualizationRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
};

export default SettingsPane;
