import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EnlargedImage, {
  enlargedImageOf,
} from "components/visualizations/EnlargedImage";
import { cssOf, generatedCss } from "__tests__/utilities/styledCss";

const PLUME = "https://example.com/plume.png";

const renderView = (props = {}) => {
  const onHide = jest.fn();
  const onError = jest.fn();
  const utils = render(
    <EnlargedImage
      show
      source={PLUME}
      alt="Plume"
      onHide={onHide}
      onError={onError}
      {...props}
    />,
  );
  return { ...utils, onHide, onError };
};

// The image inside the open view.
const enlarged = () =>
  within(screen.getByRole("dialog", { hidden: true })).getByAltText("Plume");

describe("EnlargedImage", () => {
  it("shows the image, and closes from the close button and from the image", async () => {
    const user = userEvent.setup();
    const { onHide } = renderView();

    expect(enlarged().src).toBe(PLUME);
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Close",
      }),
    );
    expect(onHide).toHaveBeenCalledTimes(1);

    fireEvent.click(enlarged(), { detail: 1 });
    expect(onHide).toHaveBeenCalledTimes(2);
  });

  it("closes on Esc, which goes no further than the view", async () => {
    const user = userEvent.setup();
    const onParentKeyDown = jest.fn();
    const onHide = jest.fn();
    render(
      <div onKeyDown={onParentKeyDown}>
        <EnlargedImage show source={PLUME} alt="Plume" onHide={onHide} />
      </div>,
    );
    await screen.findByRole("dialog");

    // Other keys leave it open.
    await user.keyboard("a");
    expect(onHide).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(onHide).toHaveBeenCalled());
    expect(onParentKeyDown).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: "Escape" }),
    );
  });

  it("keeps the last image while the item reloads, and while it closes", () => {
    const { rerender, onHide } = renderView();

    // Reloading: no image given, the view stays open on the last one.
    rerender(<EnlargedImage show source={null} onHide={onHide} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(enlarged().src).toBe(PLUME);

    // Closed with no image given, as a collection closes: still fading out,
    // the image has not been taken away under it.
    rerender(<EnlargedImage show={false} source={null} onHide={onHide} />);
    expect(enlarged().src).toBe(PLUME);
  });

  it("ignores the second click of a double-click, on the image and beside it", () => {
    const { onHide } = renderView();

    fireEvent.click(enlarged(), { detail: 2 });
    fireEvent.click(screen.getByRole("dialog"), { detail: 2 });
    expect(onHide).not.toHaveBeenCalled();

    // A single click beside the image still closes it, and so does a click
    // from the keyboard, which counts no clicks.
    fireEvent.click(screen.getByRole("dialog"), { detail: 1 });
    expect(onHide).toHaveBeenCalledTimes(1);
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Close",
      }),
      { detail: 0 },
    );
    expect(onHide).toHaveBeenCalledTimes(2);
  });

  it("reports an image that fails to load", () => {
    const { onError } = renderView();

    fireEvent.error(enlarged());

    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("fits the image in the room the dialog leaves, centred on any screen", () => {
    renderView();

    // jsdom computes no calc() or var(), so the rule itself is checked: the
    // window less the dialog's margins, header, padding and borders.
    const css = cssOf(enlarged()).replace(/\s+/g, " ");
    for (const part of [
      "max-height:calc(100vh - (2 * var(--bs-modal-margin)",
      "max-height:calc(100dvh - (2 * var(--bs-modal-margin)",
      "+ 2 * var(--bs-modal-header-padding-y) + 1em",
      "+ var(--bs-modal-header-border-width) + 1rem",
      "+ 2 * var(--bs-modal-border-width)))",
    ]) {
      expect(css).toContain(part);
    }
    // Bootstrap centres a dialog with auto side margins only from its small
    // breakpoint up; these apply below it too.
    expect(generatedCss()).toMatch(
      /\.modal-dialog\{[^}]*max-width:95vw;[^}]*margin-left:auto;\s*margin-right:auto;/,
    );
  });
});

describe("enlargedImageOf", () => {
  const urls = ["https://example.com/a.png", "https://example.com/b.png"];

  it.each([
    [
      "a single image",
      "image",
      { source: PLUME, alt: "Plume" },
      0,
      { source: PLUME, alt: "Plume" },
    ],
    [
      "a single image whatever the position, as after a collection",
      "image",
      { source: PLUME, alt: "Plume" },
      1,
      { source: PLUME, alt: "Plume" },
    ],
    [
      "a sequence's current frame",
      "imageSequence",
      { urls, activeUrl: urls[1], alt: "Frames" },
      0,
      { source: urls[1], alt: "Frames" },
    ],
    [
      "the image at a collection's clicked position",
      "imageCollection",
      { urls },
      1,
      { source: urls[1], alt: "image-1" },
    ],
    ["nothing past a collection's end", "imageCollection", { urls }, 2, null],
    ["nothing for an image with no source", "image", { alt: "None" }, 0, null],
    ["nothing while reloading", "loader", {}, 0, null],
    ["nothing for other types", "text", { text: "Hi" }, 0, null],
  ])("gives %s", (_, vizType, vizData, index, expected) => {
    expect(enlargedImageOf(vizType, vizData, index)).toStrictEqual(expected);
  });
});
