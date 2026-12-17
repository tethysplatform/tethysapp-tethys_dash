import PropTypes from "prop-types";
import {
  ColorPicker as RCPColorPicker,
  ColorService,
} from "react-color-palette";
import { useEffect, useMemo, useRef, useState } from "react";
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

// A complete color typed into the HEX field: 6 digits, or 8 with alpha, with
// or without the "#".
const COMPLETE_HEX = /^#?([0-9a-f]{6}|[0-9a-f]{8})$/i;

const ColorPicker = ({ color, onChange, onChangeComplete, hideInput }) => {
  // The picker works in hue, saturation and value, which a hex color cannot
  // always carry: a grey has no hue, and a pale color's hue rounds away. So
  // it keeps its own, and takes `color` only when that is not the hex it last
  // reported. A caller handing back each report, as one showing the color
  // being picked does, used to reset the picker to what the hex could carry
  // at every step: near the left of the square the hue flipped back and
  // forth, and the picker jittered.
  const [pickerColor, setPickerColor] = useState(() =>
    ColorService.convert("hex", color),
  );
  const reportedRef = useRef(null);
  useEffect(() => {
    if (color === reportedRef.current) return;
    setPickerColor(ColorService.convert("hex", color));
  }, [color]);

  // The caller hears of a drag at most every 5 ms, not at every pointer move.
  const onColorChange = useMemo(
    () =>
      debounce((newColor) => {
        reportedRef.current = newColor.hex;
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

  // A complete hex typed into the HEX field is a finished pick too, taken
  // as it is typed rather than when the field is left. A shorter value may
  // be the start of a longer one (00a on the way to 00aa00), so it waits for
  // the field to be left, as before. The color is read here from the digits:
  // the library hands a value without "#" to the browser, which reads it as
  // no color. The field's own change has reached the library by the time it
  // bubbles here; this report replaces the one it left pending.
  const onFieldChange = (event) => {
    if (!onChangeComplete || event.target.id !== "hex") return;
    const digits = COMPLETE_HEX.exec(event.target.value.trim())?.[1];
    if (!digits) return;
    onColorChange(ColorService.convert("hex", `#${digits}`));
    onColorChange.flush();
    onChangeComplete(reportedRef.current);
  };

  return (
    <div onChange={onFieldChange}>
      <RCPColorPicker
        color={pickerColor}
        onChange={onColorChange}
        onChangeComplete={onChangeComplete ? onColorChangeComplete : undefined}
        hideInput={hideInput}
      />
    </div>
  );
};

ColorPicker.propTypes = {
  color: PropTypes.string.isRequired, // color in hex, rgb, or hsv
  onChange: PropTypes.func.isRequired, // callback function with new color in hex
  // Called once a drag or click in the picker is let go, with the final color
  // in hex after `onChange` has had it; as soon as a complete hex (6 or 8
  // digits) is typed into the HEX field; and when that field is left.
  onChangeComplete: PropTypes.func,
  hideInput: PropTypes.arrayOf(PropTypes.string), // array of inputs (hex, rgb, hsv) to hide
};

export default ColorPicker;
