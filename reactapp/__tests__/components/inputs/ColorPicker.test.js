import { useState } from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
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

// The picker works in hue, saturation and value, and a hex color cannot carry
// all of it: a grey has no hue, and a pale color's hue rounds away. A caller
// that hands back each color the picker reports, as the annotation panel does,
// must not reset the picker to what the hex can carry.
describe("a color handed back as the picker reports it", () => {
  const { ResizeObserver } = window;
  beforeEach(() => {
    // Never reports a size, so the picker keeps its 1 x 1 default and a
    // position in the square maps to a color.
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    window.ResizeObserver = ResizeObserver;
  });

  const hueKnob = (container) =>
    // The knobs have no role or label to find them by.
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    container.querySelector(".rcp-hue-cursor").getAttribute("style");
  const settle = () => act(() => new Promise((r) => setTimeout(r, 20)));

  const Echo = () => {
    const [color, setColor] = useState("#3399cc");
    return <ColorPicker color={color} onChange={setColor} />;
  };

  it("keeps the picker's hue through a drag to the left of the square", async () => {
    const { container } = render(<Echo />);
    const start = hueKnob(container);
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    const saturation = container.querySelector(".rcp-interactive");
    const seen = [];
    fireEvent.mouseDown(saturation, { button: 0, clientX: 0.5, clientY: 0.3 });
    await settle();
    seen.push(hueKnob(container));
    for (const clientX of [0.2, 0.05, 0.01, 0]) {
      fireEvent.mouseMove(document, { clientX, clientY: 0.3 });
      await settle();
      seen.push(hueKnob(container));
    }
    fireEvent.mouseUp(document, { clientX: 0, clientY: 0.3 });

    expect(seen).toEqual(seen.map(() => start));
  });

  it("still takes a color the caller sets itself", async () => {
    const { container, rerender } = render(
      <ColorPicker color="#3399cc" onChange={jest.fn()} />,
    );
    const start = hueKnob(container);
    rerender(<ColorPicker color="#ff0000" onChange={jest.fn()} />);
    await settle();
    expect(hueKnob(container)).not.toBe(start);
    expect(hueKnob(container)).toBe("left: 0px;");
  });
});

// Typed into the HEX field, a complete color applies as it is typed, like a
// drag let go; a shorter value may be the start of a longer one.
describe("a color typed into the HEX field", () => {
  const renderTyped = () => {
    const onChange = jest.fn();
    const onChangeComplete = jest.fn();
    render(
      <ColorPicker
        color="#ff0000"
        onChange={onChange}
        onChangeComplete={onChangeComplete}
      />,
    );
    const hex = screen.getByRole("textbox", { name: "HEX" });
    return { onChange, onChangeComplete, hex };
  };

  it("is a finished pick as soon as it is complete", () => {
    const { onChange, onChangeComplete, hex } = renderTyped();
    fireEvent.change(hex, { target: { value: "#00a" } });
    expect(onChangeComplete).not.toHaveBeenCalled();

    fireEvent.change(hex, { target: { value: "#00aa00" } });
    expect(onChangeComplete).toHaveBeenCalledTimes(1);
    expect(onChangeComplete).toHaveBeenCalledWith("#00aa00");
    expect(onChange).toHaveBeenLastCalledWith("#00aa00");
  });

  it("takes 8 digits, alpha included", () => {
    const { onChangeComplete, hex } = renderTyped();
    fireEvent.change(hex, { target: { value: "#00aa0080" } });
    expect(onChangeComplete).toHaveBeenCalledWith("#00aa0080");
  });

  it("is read from its digits when typed without the #", () => {
    const { onChange, onChangeComplete, hex } = renderTyped();
    fireEvent.change(hex, { target: { value: "00aa00" } });
    expect(onChangeComplete).toHaveBeenCalledWith("#00aa00");
    expect(onChange).toHaveBeenLastCalledWith("#00aa00");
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
