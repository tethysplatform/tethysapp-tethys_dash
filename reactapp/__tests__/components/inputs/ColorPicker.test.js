import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ColorPicker, { isTransparentColor } from "components/inputs/ColorPicker";

global.ResizeObserver = require("resize-observer-polyfill");

it("ColorPicker", async () => {
  const mockOnChange = jest.fn();
  render(<ColorPicker color="#ff0000" onChange={mockOnChange} />);

  expect(screen.getByText("HEX")).toBeInTheDocument();
  expect(screen.getByText("RGB")).toBeInTheDocument();
  expect(screen.getByText("HSV")).toBeInTheDocument();

  const hexInput = screen.getByRole("textbox", { name: "HEX" });
  expect(hexInput.value).toBe("#ff0000");

  fireEvent.change(hexInput, { target: { value: "#0000ff" } });

  await waitFor(() => {
    expect(mockOnChange).toHaveBeenCalledWith("#0000ff");
  });
});

it("ColorPicker Hide Input", async () => {
  const mockOnChange = jest.fn();
  render(
    <ColorPicker
      color="#ff0000"
      onChange={mockOnChange}
      hideInput={["rgb", "hsv"]}
    />,
  );

  expect(screen.getByText("HEX")).toBeInTheDocument();
  expect(screen.queryByText("RGB")).not.toBeInTheDocument();
  expect(screen.queryByText("HSV")).not.toBeInTheDocument();
});

// The picker reads where a drag is let go against its own size, which jsdom
// leaves at the library's 1 x 1 default with no offset: x 0 picks no
// saturation (white, at the top), x 1 the full hue.
describe("the end of a pick", () => {
  const pick = (container, { from, to, through = [] }) => {
    // The picker's drag area has no role or label to find it by; the first
    // is the saturation square.
    // eslint-disable-next-line testing-library/no-node-access
    const saturation = container.querySelector(".rcp-interactive");
    fireEvent.mouseDown(saturation, { button: 0, ...from });
    for (const point of through) fireEvent.mouseMove(document, point);
    fireEvent.mouseUp(document, to);
  };

  it("hands over the final color, then says the pick is done", () => {
    const onChange = jest.fn();
    const onChangeComplete = jest.fn();
    const { container } = render(
      <ColorPicker
        color="#ff0000"
        onChange={onChange}
        onChangeComplete={onChangeComplete}
      />,
    );
    pick(container, {
      from: { clientX: 1, clientY: 0 },
      through: [{ clientX: 0.5, clientY: 0 }],
      to: { clientX: 0, clientY: 0 },
    });

    // Once for the whole drag, with the color it ended on, which onChange
    // already had: the debounce is not left to deliver it afterwards.
    expect(onChangeComplete).toHaveBeenCalledTimes(1);
    const [finalColor] = onChangeComplete.mock.calls[0];
    expect(finalColor).toMatch(/^#ffffff/i);
    expect(onChange).toHaveBeenLastCalledWith(finalColor);
    expect(onChange.mock.invocationCallOrder.at(-1)).toBeLessThan(
      onChangeComplete.mock.invocationCallOrder[0],
    );
  });

  it("works as before for a caller that does not ask", async () => {
    // The library calls back from its own document listener, so a throw
    // there is only reported, not thrown into the test.
    const onError = jest.fn();
    window.addEventListener("error", onError);
    const onChange = jest.fn();
    const { container } = render(
      <ColorPicker color="#ff0000" onChange={onChange} />,
    );
    pick(container, {
      from: { clientX: 1, clientY: 0 },
      to: { clientX: 0, clientY: 0 },
    });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(
        expect.stringMatching(/^#ffffff/i),
      ),
    );
    window.removeEventListener("error", onError);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("isTransparentColor", () => {
  test("detects zero-alpha hex colors", () => {
    expect(isTransparentColor("#ff000000")).toBe(true);
    expect(isTransparentColor("#F000")).toBe(true);
    expect(isTransparentColor("#ff000080")).toBe(false);
    expect(isTransparentColor("#ff0000")).toBe(false);
    expect(isTransparentColor("red")).toBe(false);
    expect(isTransparentColor(undefined)).toBe(false);
  });
});
