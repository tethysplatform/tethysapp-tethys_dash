import PropTypes from "prop-types";
import { ColorPicker as RCPColorPicker, useColor } from "react-color-palette";
import { useMemo } from "react";
import debounce from "lodash.debounce";
import "react-color-palette/css";

// True for a hex color whose alpha is zero ("#rrggbb00" or "#rgb0") -- what
// the picker hands back when its alpha is dragged to zero, i.e. "no color".
export function isTransparentColor(color) {
  if (typeof color !== "string") return false;
  const hex = color.trim();
  return /^#[0-9a-f]{8}$/i.test(hex)
    ? hex.slice(7).toLowerCase() === "00"
    : /^#[0-9a-f]{4}$/i.test(hex) && hex[4] === "0";
}

const ColorPicker = ({ color, onChange, onChangeComplete, hideInput }) => {
  const [pickerColor, setPickerColor] = useColor(color);

  // debounce the change before comitting it. Without this the color picker cursor shakes and causes weird behavior
  const onColorChange = useMemo(
    () =>
      debounce((newColor) => {
        onChange(newColor.hex);
        setPickerColor(newColor);
      }, 5), // debounce at 5ms
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // The end of one pick: the release of a drag or click in the picker,
  // wherever the pointer is let go. The debounced change is flushed first, so
  // the caller has the final color in hand when it hears the pick is done.
  const onColorChangeComplete = (newColor) => {
    onColorChange.flush();
    onChangeComplete(newColor.hex);
  };

  return (
    <RCPColorPicker
      color={pickerColor}
      onChange={onColorChange}
      onChangeComplete={onChangeComplete ? onColorChangeComplete : undefined}
      hideInput={hideInput}
    />
  );
};

ColorPicker.propTypes = {
  color: PropTypes.string.isRequired, // color in hex, rgb, or hsv
  onChange: PropTypes.func.isRequired, // callback function with new color in hex
  // Called once a drag or click in the picker is let go, with the final color
  // in hex after `onChange` has had it, and when the HEX field is left, with
  // the color typed there.
  onChangeComplete: PropTypes.func,
  hideInput: PropTypes.arrayOf(PropTypes.string), // array of inputs (hex, rgb, hsv) to hide
};

export default ColorPicker;
