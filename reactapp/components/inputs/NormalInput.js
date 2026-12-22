import { useState, useEffect } from "react";
import Form from "react-bootstrap/Form";
import PropTypes from "prop-types";

const hasUnclosedVariable = (val) => {
  const lastOpen = val.lastIndexOf("${");
  if (lastOpen === -1) return false;
  const closeAfter = val.indexOf("}", lastOpen + 2);
  return closeAfter === -1;
};

// How many digits a number has after its decimal point.
const decimalPlaces = (number) => (String(number).split(".")[1] ?? "").length;

const NormalInput = ({
  label,
  onChange,
  value,
  type,
  ariaLabel,
  placeholder,
  divProps,
  labelProps,
  min,
  max,
  step = 1,
  maxLength,
  allowEmpty = false,
  onBlur,
}) => {
  const isNumber = type === "number";
  const [rawValue, setRawValue] = useState(String(value ?? ""));

  useEffect(() => {
    const strValue = String(value ?? "");
    if (strValue === "NaN") return;
    // Don't overwrite an in-progress entry that already denotes this number.
    // The parent normalizes what it receives, so backspacing "0.3" to "0."
    // publishes 0 and echoes "0" back -- which would eat the decimal point the
    // user deliberately left, making the next keystroke read 5 instead of 0.5.
    // Trailing zeros ("0.50") are preserved for the same reason.
    if (isNumber && rawValue !== "" && Number(rawValue) === Number(value)) {
      return;
    }
    setRawValue(strValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const handleChange = (e) => {
    const val = e.target.value;

    if (!isNumber) {
      onChange(e);
      return;
    }

    if (!hasUnclosedVariable(val)) {
      const nonVarParts = val.replace(/\$\{[^}]*\}/g, "");
      if (
        nonVarParts !== "" &&
        nonVarParts !== "-" &&
        nonVarParts !== "." &&
        nonVarParts !== "-." &&
        isNaN(Number(nonVarParts)) &&
        !nonVarParts.endsWith("$")
      )
        return;
    }

    setRawValue(val);

    if (
      !allowEmpty &&
      (val === "" ||
        val === "-" ||
        val === "." ||
        val === "-." ||
        hasUnclosedVariable(val) ||
        val === "$")
    )
      return;

    onChange(e);
  };

  return (
    <div {...divProps}>
      {label && (
        <Form.Label className="no-caret" {...labelProps}>
          <b>{label}</b>:
        </Form.Label>
      )}
      <Form.Control
        aria-label={ariaLabel || label + " Input"}
        type={isNumber ? "text" : type}
        onChange={handleChange}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
          }
          if (isNumber && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
            const num = Number(rawValue);
            if (isNaN(num)) return;
            // Rounded to the finer of the step's and the value's decimals,
            // so 0.2 + 0.1 reads 0.3 rather than 0.30000000000000004.
            const places = Math.max(decimalPlaces(step), decimalPlaces(num));
            let newVal = Number(
              (num + (e.key === "ArrowUp" ? step : -step)).toFixed(places),
            );
            if (min !== undefined && newVal < min) newVal = min;
            if (max !== undefined && newVal > max) newVal = max;
            const newStr = String(newVal);
            setRawValue(newStr);
            onChange({ target: { value: newStr } });
            e.preventDefault();
          }
        }}
        value={isNumber ? rawValue : value}
        placeholder={placeholder}
        min={min !== undefined ? min : null}
        max={max !== undefined ? max : null}
        maxLength={maxLength}
      />
    </div>
  );
};

NormalInput.propTypes = {
  placeholder: PropTypes.string,
  ariaLabel: PropTypes.string,
  label: PropTypes.string, // label for the input
  onChange: PropTypes.func, // callback function when the input changes
  value: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), // state for input value
  type: PropTypes.string, // type of input to use
  divProps: PropTypes.object, // additional props to pass to the parent div
  labelProps: PropTypes.object, // additional props to pass to the label
  min: PropTypes.number, // minimum value for the input
  max: PropTypes.number, // maximum value for the input
  step: PropTypes.number, // how far the arrow keys move a number (default 1)
  maxLength: PropTypes.number, // maximum number of characters accepted
  onBlur: PropTypes.func, // called when the field loses focus
  allowEmpty: PropTypes.bool, // propagate empty-string / "-" / "$" values to the parent. Off by default to preserve last-valid-value during mid-edit typing
};

export default NormalInput;
