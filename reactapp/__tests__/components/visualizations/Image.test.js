import PropTypes from "prop-types";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import Image from "components/visualizations/Image";

function initAndRender(props) {
  const user = userEvent.setup();

  const ImageRender = (props) => {
    return <Image source={props.source} alt={props.alt} />;
  };

  ImageRender.propTypes = {
    source: PropTypes.string,
    alt: PropTypes.string,
  };

  const { rerender } = render(ImageRender(props));

  return {
    user,
    ImageRender,
    rerender,
  };
}

it("Creates an image with the correct source and alt", () => {
  initAndRender({
    source: "https://www.aquaveo.com/images/aquaveo_logo.svg",
    alt: "Aquaveo Logo",
  });

  expect(screen.getByAltText("Aquaveo Logo")).toBeInTheDocument();
  expect(screen.getByAltText("Aquaveo Logo").src).toBe(
    "https://www.aquaveo.com/images/aquaveo_logo.svg",
  );
});

it("Doesn't render an image if the source is invalid", () => {
  initAndRender({
    source: "http://localhost:3000/non-existent-image.png",
    alt: "Invalid Logo",
  });

  const image = screen.getByAltText("Invalid Logo");

  expect(image).toBeInTheDocument();
  fireEvent.error(image); // Weird that you need to force an error but okay?

  expect(screen.getByText("Failed to get image.")).toBeInTheDocument();
});

it("Fits the image inside the tile only when its aspect ratio is locked", () => {
  const { rerender } = render(
    <Image source="https://example.com/a.png" alt="Locked" keepAspectRatio />,
  );
  expect(screen.getByAltText("Locked")).toHaveStyle("object-fit: contain");

  rerender(<Image source="https://example.com/a.png" alt="Locked" />);
  expect(screen.getByAltText("Locked")).not.toHaveStyle("object-fit: contain");
});

it("Opens the image larger when clicked if Click to Enlarge is set", async () => {
  const user = userEvent.setup();
  render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Plume" }));

  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByAltText("Plume").src).toBe(
    "https://example.com/plume.png",
  );

  await user.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});

it("Opens the enlarged image from the keyboard", async () => {
  const user = userEvent.setup();
  render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );

  screen.getByRole("button", { name: "Plume" }).focus();
  await user.keyboard("{Enter}");

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});

it("Closes the enlarged image when the image itself is clicked", async () => {
  const user = userEvent.setup();
  render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );

  await user.click(screen.getByRole("button", { name: "Plume" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByAltText("Plume"));

  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});

it("Does nothing on a click without Click to Enlarge", async () => {
  const user = userEvent.setup();
  render(<Image source="https://example.com/plume.png" alt="Plume" />);

  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  await user.click(screen.getByAltText("Plume"));

  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("Closes the enlarged image when Click to Enlarge is turned off", async () => {
  const user = userEvent.setup();
  const { rerender } = render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );
  await user.click(screen.getByRole("button", { name: "Plume" }));
  expect(await screen.findByRole("dialog")).toBeInTheDocument();

  rerender(<Image source="https://example.com/plume.png" alt="Plume" />);

  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
});

it("Opens the enlarged image with the Space key", async () => {
  const user = userEvent.setup();
  render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );

  screen.getByRole("button", { name: "Plume" }).focus();
  await user.keyboard(" ");

  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});

it("Names an enlargeable image with no alt text", () => {
  render(<Image source="https://example.com/plume.png" enlargeOnClick />);

  const button = screen.getByRole("button", { name: "Enlarge image" });
  expect(button).toHaveAttribute("aria-haspopup", "dialog");
});

it("Keeps Esc in the enlarged image from reaching what holds it", async () => {
  const user = userEvent.setup();
  const onParentKeyDown = jest.fn();
  render(
    <div onKeyDown={onParentKeyDown}>
      <Image
        source="https://example.com/plume.png"
        alt="Plume"
        enlargeOnClick
      />
    </div>,
  );

  await user.click(screen.getByRole("button", { name: "Plume" }));
  await screen.findByRole("dialog");
  await user.keyboard("{Escape}");

  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  expect(onParentKeyDown).not.toHaveBeenCalledWith(
    expect.objectContaining({ key: "Escape" }),
  );
});

it("Keeps the image in the enlarged view while it closes", async () => {
  const user = userEvent.setup();
  render(
    <Image source="https://example.com/plume.png" alt="Plume" enlargeOnClick />,
  );

  await user.click(screen.getByRole("button", { name: "Plume" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Close" }));

  // Still fading out: the image has not been taken away under it.
  const fading = screen.getByRole("dialog", { hidden: true });
  expect(within(fading).getByAltText("Plume").src).toBe(
    "https://example.com/plume.png",
  );
});

it("Closes the enlarged image if it fails, and does not reopen it", async () => {
  const user = userEvent.setup();
  const { rerender } = render(
    <Image source="https://example.com/a.png" alt="Plume" enlargeOnClick />,
  );
  await user.click(screen.getByRole("button", { name: "Plume" }));
  await screen.findByRole("dialog");

  rerender(
    <Image source="https://example.com/b.png" alt="Plume" enlargeOnClick />,
  );
  fireEvent.error(screen.getAllByAltText("Plume")[0]);
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );

  rerender(
    <Image source="https://example.com/c.png" alt="Plume" enlargeOnClick />,
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
