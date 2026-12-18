import { render, screen, fireEvent } from "@testing-library/react";
import CollapsibleSection from "components/inputs/CollapsibleSection";

const renderSection = () =>
  render(
    <CollapsibleSection title="Map Things">
      <p>Inside</p>
    </CollapsibleSection>,
  );
const header = () => screen.getByRole("button", { name: "Map Things" });

it("starts closed, with its content not rendered", () => {
  renderSection();
  expect(header()).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("Inside")).not.toBeInTheDocument();
});

it("opens and closes from its header", () => {
  renderSection();
  fireEvent.click(header());
  expect(header()).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByText("Inside")).toBeInTheDocument();

  fireEvent.click(header());
  expect(header()).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByText("Inside")).not.toBeInTheDocument();
});

// A button, so a section opens from the keyboard as well as the mouse.
it("is a button that does not submit a form it is in", () => {
  const onSubmit = jest.fn((event) => event.preventDefault());
  render(
    <form onSubmit={onSubmit}>
      <CollapsibleSection title="Map Things">
        <p>Inside</p>
      </CollapsibleSection>
    </form>,
  );
  fireEvent.click(header());
  expect(header()).toHaveAttribute("type", "button");
  expect(onSubmit).not.toHaveBeenCalled();
});
