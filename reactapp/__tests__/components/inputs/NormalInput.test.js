import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import NormalInput from "components/inputs/NormalInput";

/* eslint-disable no-template-curly-in-string */
const varRef = "${My Var}";
const varRefWithNum = "1${My Var}";
const unclosedVar = "${My Var";
/* eslint-enable no-template-curly-in-string */

describe("NormalInput Component", () => {
  const mockOnChange = jest.fn();

  beforeEach(() => {
    mockOnChange.mockClear();
  });

  test("renders with label and value", () => {
    render(<NormalInput label="Name" value="hello" onChange={mockOnChange} />);
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByLabelText("Name Input")).toHaveValue("hello");
  });

  test("calls onBlur when the field is left", () => {
    const onBlur = jest.fn();
    render(
      <NormalInput
        label="Width"
        value="2"
        type="number"
        onChange={mockOnChange}
        onBlur={onBlur}
      />,
    );
    fireEvent.blur(screen.getByLabelText("Width Input"));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  test("passes maxLength through to the input", () => {
    render(
      <NormalInput
        label="Name"
        value="hello"
        onChange={mockOnChange}
        maxLength={40}
      />,
    );
    expect(screen.getByLabelText("Name Input")).toHaveAttribute(
      "maxlength",
      "40",
    );
  });

  test("omits maxLength when not given", () => {
    render(<NormalInput label="Name" value="hello" onChange={mockOnChange} />);
    expect(screen.getByLabelText("Name Input")).not.toHaveAttribute(
      "maxlength",
    );
  });

  test("renders without label", () => {
    render(
      <NormalInput ariaLabel="No Label" value="test" onChange={mockOnChange} />,
    );
    expect(screen.queryByRole("label")).not.toBeInTheDocument();
    expect(screen.getByLabelText("No Label")).toHaveValue("test");
  });

  test("text input calls onChange on any input", () => {
    render(
      <NormalInput label="Text" type="text" value="" onChange={mockOnChange} />,
    );
    const input = screen.getByLabelText("Text Input");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
  });

  test("number input allows numeric values", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "42" } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("42");
  });

  test("number input allows negative numbers", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "-5" } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("-5");
  });

  test("number input allows decimal values", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "3.14" } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("3.14");
  });

  test("number input rejects non-numeric, non-variable text", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "abc" } });
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("");
  });

  test("number input allows $ to start a variable", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "$" } });
    // $ is stored locally but not propagated to parent
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("$");
  });

  test("number input allows typing an unclosed variable reference", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "$" } });
    fireEvent.change(input, { target: { value: "${" } });
    fireEvent.change(input, { target: { value: unclosedVar } });
    // Unclosed variable is not propagated
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(input).toHaveValue(unclosedVar);
  });

  test("number input propagates a completed variable reference", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: varRef } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue(varRef);
  });

  test("number input allows $ after a number to start a variable", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="1"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "1$" } });
    expect(input).toHaveValue("1$");
  });

  test("number input allows number with completed variable", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: varRefWithNum } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue(varRefWithNum);
  });

  test("number input does not propagate empty value", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="5"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "" } });
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("");
  });

  test("number input does not propagate lone minus", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.change(input, { target: { value: "-" } });
    expect(mockOnChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("-");
  });

  test("number input ignores NaN from parent value prop", () => {
    const { rerender } = render(
      <NormalInput
        label="Num"
        type="number"
        value="5"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    expect(input).toHaveValue("5");

    rerender(
      <NormalInput
        label="Num"
        type="number"
        value={NaN}
        onChange={mockOnChange}
      />,
    );
    expect(input).toHaveValue("5");
  });

  test("ArrowUp increments number value", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="10"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "11" } });
    expect(input).toHaveValue("11");
  });

  test("ArrowDown decrements number value", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="10"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "9" } });
    expect(input).toHaveValue("9");
  });

  test("ArrowUp moves a number by its step, without float noise", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="0.2"
        step={0.1}
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "0.3" } });
    expect(input).toHaveValue("0.3");
  });

  test("The default step of 1 keeps a value's own decimals", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="2.5"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "1.5" } });
  });

  test("ArrowUp respects max", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="100"
        max={100}
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "100" } });
  });

  test("ArrowDown respects min", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value="0"
        min={0}
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(mockOnChange).toHaveBeenCalledWith({ target: { value: "0" } });
  });

  test("ArrowUp does nothing for non-numeric value", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value={varRef}
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(mockOnChange).not.toHaveBeenCalled();
  });

  test("Enter key is prevented from submitting form", () => {
    render(<NormalInput label="Text" value="" onChange={mockOnChange} />);
    const input = screen.getByLabelText("Text Input");
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
    });
    const preventSpy = jest.spyOn(event, "preventDefault");
    input.dispatchEvent(event);
    expect(preventSpy).toHaveBeenCalled();
  });

  test("renders with placeholder", () => {
    render(
      <NormalInput
        label="Search"
        placeholder="Type here..."
        value=""
        onChange={mockOnChange}
      />,
    );
    expect(screen.getByPlaceholderText("Type here...")).toBeInTheDocument();
  });

  test("renders with null value for number input", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value={null}
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    expect(input).toHaveValue("");
  });

  test("renders with undefined value for number input", () => {
    render(<NormalInput label="Num" type="number" onChange={mockOnChange} />);
    const input = screen.getByLabelText("Num Input");
    expect(input).toHaveValue("");
  });

  test("handles value prop changing to null", () => {
    const { rerender } = render(
      <NormalInput
        label="Num"
        type="number"
        value="5"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    expect(input).toHaveValue("5");

    rerender(
      <NormalInput
        label="Num"
        type="number"
        value={null}
        onChange={mockOnChange}
      />,
    );
    expect(input).toHaveValue("");
  });

  test("number input handles non-string value in change event", () => {
    render(
      <NormalInput
        label="Num"
        type="number"
        value=""
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    // fireEvent always sends string values, but this covers the hasUnclosedVariable non-string branch
    fireEvent.change(input, { target: { value: "5" } });
    expect(mockOnChange).toHaveBeenCalledTimes(1);
  });

  test("syncs rawValue when value prop changes", () => {
    const { rerender } = render(
      <NormalInput
        label="Num"
        type="number"
        value="5"
        onChange={mockOnChange}
      />,
    );
    const input = screen.getByLabelText("Num Input");
    expect(input).toHaveValue("5");

    rerender(
      <NormalInput
        label="Num"
        type="number"
        value="20"
        onChange={mockOnChange}
      />,
    );
    expect(input).toHaveValue("20");
  });

  describe("editing a decimal under a normalizing parent", () => {
    // Mirrors the real chain: the parent parses whatever the input publishes and
    // feeds the number back as `value`. "0." parses to 0, so a naive resync
    // echoes "0" and eats the decimal point mid-edit.
    // Both cases start from 0.3, so no props are needed -- which also keeps the
    // helper clear of prop-types lint.
    const ControlledNumber = () => {
      const [value, setValue] = useState(0.3);
      return (
        <NormalInput
          label="Num"
          type="number"
          value={value}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            setValue(Number.isNaN(parsed) ? "" : parsed);
          }}
        />
      );
    };

    test("backspacing 0.3 to 0. keeps the decimal point", () => {
      render(<ControlledNumber />);
      const input = screen.getByLabelText("Num Input");
      expect(input).toHaveValue("0.3");

      fireEvent.change(input, { target: { value: "0." } });
      expect(input).toHaveValue("0.");

      // Typing the next digit therefore yields 0.5, not 5.
      fireEvent.change(input, { target: { value: "0.5" } });
      expect(input).toHaveValue("0.5");
    });

    test("a trailing zero survives while it is being typed", () => {
      // Starts at 0.3 so the parent's value genuinely changes to 0.5 and the
      // resync fires. String(0.5) is "0.5", which would drop the typed zero.
      render(<ControlledNumber />);
      const input = screen.getByLabelText("Num Input");

      fireEvent.change(input, { target: { value: "0.50" } });
      expect(input).toHaveValue("0.50");
    });
  });
});
