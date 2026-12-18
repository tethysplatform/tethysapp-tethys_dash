import { useLayoutEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import Form from "react-bootstrap/Form";
import NormalInput from "components/inputs/NormalInput";
import ColorPickerPopOver from "components/inputs/ColorPickerPopOver";
import { ANCHOR_LABELS } from "components/inputs/AnchorPicker";
import {
  coerceNumericField,
  colorValue,
} from "components/modals/MapLayer/LabelsPane";
import { LABEL_ANCHOR_OPTIONS } from "components/map/labelStyle";

export const ARROWHEAD_LABELS = {
  none: "None",
  end: "End",
  start: "Start",
  both: "Both ends",
};

export const FIELD_LABELS = {
  lineColor: "Line Color",
  lineWidth: "Line Width",
  arrowheads: "Arrowheads",
  textColor: "Text Color",
  textSize: "Text Size",
  haloColor: "Text Outline Color",
  textAnchor: "Text Placement",
  textRotation: "Text Rotation",
};

const COLOR_FIELDS = ["lineColor", "textColor", "haloColor"];
// Arrow-key bounds for each number field. A size has to be positive; a
// rotation is any angle either way round.
const NUMBER_FIELD_LIMITS = {
  lineWidth: { min: 1 },
  textSize: { min: 1 },
  textRotation: { min: -360, max: 360 },
};

// A color field. Its picker opens inside the dialog box the swatch is in, or
// on the page when it is in none -- never inside the map: the map is a
// stacking context of its own and the data viewer's preview column scrolls, so
// a picker there is painted over or cut off. Nor on the page while a dialog is
// open: a Bootstrap modal takes focus back from anything outside it, which
// leaves the picker's hex field impossible to type in. And inside the box's
// content (.modal-content), not on the dialog's outer layer (.modal): a drag
// out of the picker let go over the dialog clicks the nearest element holding
// both ends, and on the outer layer that click is taken for one on the
// backdrop, which closes the dialog. Not directly in the box (.modal-dialog)
// either: Bootstrap turns pointer events off there, so presses would fall
// through the picker to whatever is under it. It turns to whichever side of
// its swatch has room (`flip`), since a map at the screen's edge leaves none
// on the right.
const AnnotationColorControl = ({ label, value, onChange, onCommit }) => {
  const anchorRef = useRef(null);
  const [container, setContainer] = useState(null);
  useLayoutEffect(() => {
    setContainer(anchorRef.current?.closest(".modal-content") ?? document.body);
  }, []);
  const containerRef = useMemo(() => ({ current: container }), [container]);
  return (
    <ColorPickerPopOver
      label={label}
      color={value}
      onChange={(color) => onChange(colorValue(color))}
      onClose={onCommit}
      // Each pick is finished when it is let go, so the map shows it then
      // rather than at the next press.
      onChangeComplete={onCommit}
      containerRef={containerRef}
      // The swatch's row, to find the dialog from.
      divProps={{ ref: anchorRef }}
      flip
      hideLabel
    />
  );
};

AnnotationColorControl.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  onCommit: PropTypes.func,
};

/**
 * One annotation style control. `onChange` receives the new value, or
 * `undefined` for a cleared number field -- which means "unset" rather than
 * zero. It fires on every step of an edit (each move through the color
 * picker, each keystroke), for a live preview; `onCommit`, when given, fires
 * once the edit is finished: a drag or click in the color picker let go, the
 * picker closed, a number typed (an emptied field, when it is left), a
 * choice made.
 */
const AnnotationStyleControl = ({
  field,
  value,
  storedValue,
  onChange,
  ariaPrefix = "",
  arrowheadOptions,
  onCommit,
}) => {
  const label = `${ariaPrefix}${FIELD_LABELS[field]}`;
  // A choice is finished the moment it is made.
  const choose = (next) => {
    onChange(next);
    onCommit?.();
  };
  if (COLOR_FIELDS.includes(field)) {
    return (
      <AnnotationColorControl
        label={label}
        value={value}
        onChange={onChange}
        onCommit={onCommit}
      />
    );
  }
  if (field in NUMBER_FIELD_LIMITS) {
    return (
      // Bound to what is stored, not to the resolved value: clearing the field
      // to type a new number must leave it empty, not snap back to the value
      // it inherits -- which shows as the placeholder instead.
      <NormalInput
        value={storedValue ?? ""}
        placeholder={String(value)}
        type="number"
        min={NUMBER_FIELD_LIMITS[field].min}
        max={NUMBER_FIELD_LIMITS[field].max}
        onChange={(e) => {
          const next = coerceNumericField(e.target.value);
          onChange(next === "" ? undefined : next);
          // A number applies as it is typed, so the map follows. An emptied
          // field waits for the field to be left: written at once, it could
          // hide a style no longer set while its new value is being typed.
          // (A half-typed negative, a lone "-", reads as empty too.)
          if (Number.isFinite(next)) onCommit?.();
        }}
        ariaLabel={label}
        allowEmpty
        onBlur={onCommit}
      />
    );
  }
  if (field === "arrowheads") {
    return (
      <Form.Select
        aria-label={label}
        value={value}
        onChange={(e) => choose(e.target.value)}
      >
        {arrowheadOptions.map((option) => (
          <option key={option} value={option}>
            {ARROWHEAD_LABELS[option]}
          </option>
        ))}
      </Form.Select>
    );
  }
  // Text placement: a short list, which fits the editor panel and the data
  // viewer's Map Annotations section where the anchor grid would not.
  return (
    <Form.Select
      aria-label={label}
      value={value}
      onChange={(e) => choose(e.target.value)}
    >
      {LABEL_ANCHOR_OPTIONS.map((anchor) => (
        <option key={anchor} value={anchor}>
          {ANCHOR_LABELS[anchor]}
        </option>
      ))}
    </Form.Select>
  );
};

AnnotationStyleControl.propTypes = {
  field: PropTypes.string.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  // The stored value (an override, or the authored default), if any.
  storedValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onChange: PropTypes.func.isRequired,
  ariaPrefix: PropTypes.string,
  arrowheadOptions: PropTypes.arrayOf(PropTypes.string),
  /** Called once an edit is finished; see the component's comment. */
  onCommit: PropTypes.func,
};

export default AnnotationStyleControl;
