import { render, screen, within } from "@testing-library/react";
import MapControlLayout from "components/map/MapControlLayout";

const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];

const group = (corner) => screen.getByTestId(`map-controls-${corner}`);

// The keys of the controls in a corner, in DOM order.
const controlsIn = (corner) =>
  within(group(corner))
    .queryAllByTestId(/^map-control-slot-/)
    .map((slot) =>
      slot.getAttribute("data-testid").replace("map-control-slot-", ""),
    );

const CONTROLS = {
  layers: <button>Layers</button>,
  legend: <button>Legend</button>,
};

test("each control renders in the corner its placement names", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "bottom-right" }}
      controls={CONTROLS}
    />,
  );
  expect(
    within(group("top-left")).getByRole("button", { name: "Layers" }),
  ).toBeInTheDocument();
  expect(
    within(group("bottom-right")).getByRole("button", { name: "Legend" }),
  ).toBeInTheDocument();
  expect(controlsIn("top-right")).toStrictEqual([]);
  expect(controlsIn("bottom-left")).toStrictEqual([]);
});

test.each(CORNERS)("controls sharing %s stack in registry order", (corner) => {
  render(
    <MapControlLayout
      placements={{ legend: corner, layers: corner }}
      controls={CONTROLS}
    />,
  );
  // DOM order is registry order in every corner; a bottom group reverses it
  // visually with column-reverse, so the first control is nearest the corner
  // either way.
  expect(controlsIn(corner)).toStrictEqual(["layers", "legend"]);
});

test("bottom groups stack upward, top groups downward", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "bottom-left" }}
      controls={CONTROLS}
    />,
  );
  expect(group("top-left")).toHaveStyle("flex-direction: column");
  expect(group("bottom-left")).toHaveStyle("flex-direction: column-reverse");
  expect(group("bottom-left")).toHaveStyle("margin-top: auto");
});

// The CSS generated for an element's own classes. jsdom does no layout and
// cannot compute var(), calc() or max(), so what the rule says is what can be
// checked.
const cssOf = (element) => {
  const sheets = [...document.querySelectorAll("style")]
    .map((style) => style.textContent)
    .join("\n");
  return [...element.classList]
    .flatMap(
      (name) => sheets.match(new RegExp(`\\.${name}\\{[^}]*\\}`, "g")) ?? [],
    )
    .join("\n");
};

// A fill-viewport tile under the floating toolbar sets these on itself
// (App.scss), and the bottom groups have to clear it.
test("each side's bottom clears its own toolbar inset", () => {
  render(
    <MapControlLayout
      placements={{ layers: "bottom-left", legend: "bottom-right" }}
      controls={CONTROLS}
    />,
  );
  const left = cssOf(group("bottom-left").parentElement);
  const right = cssOf(group("bottom-right").parentElement);
  expect(left).toMatch(/padding-bottom:[^;]*--ts-tile-bottom-left-inset/);
  expect(right).toMatch(/padding-bottom:[^;]*--ts-tile-bottom-right-inset/);
});

test("a hidden control renders nowhere", () => {
  render(
    <MapControlLayout
      placements={{ layers: "hidden", legend: "top-right" }}
      controls={CONTROLS}
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Layers" }),
  ).not.toBeInTheDocument();
  expect(controlsIn("top-right")).toStrictEqual(["legend"]);
});

test("a placed control with no element renders no slot", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "top-left" }}
      controls={{ layers: false, legend: CONTROLS.legend }}
    />,
  );
  expect(controlsIn("top-left")).toStrictEqual(["legend"]);
});

test("every corner is rendered even when empty", () => {
  render(
    <MapControlLayout placements={{ layers: "hidden", legend: "hidden" }} />,
  );
  CORNERS.forEach((corner) => expect(group(corner)).toBeInTheDocument());
});

test("alerts sit in their own row, outside every corner", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "top-right" }}
      controls={CONTROLS}
      alerts={<div role="alert">Something failed</div>}
    />,
  );
  const alert = screen.getByRole("alert");
  expect(screen.getByTestId("map-alerts-row")).toContainElement(alert);
  CORNERS.forEach((corner) =>
    expect(group(corner)).not.toContainElement(alert),
  );
});

test("no alerts row is rendered without alerts", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "top-right" }}
      controls={CONTROLS}
    />,
  );
  expect(screen.queryByTestId("map-alerts-row")).not.toBeInTheDocument();
});

test("the DataViewer readout comes first in the top-right corner", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-right", legend: "top-right" }}
      controls={CONTROLS}
      info={<div>Zoom: 4</div>}
    />,
  );
  expect(controlsIn("top-right")).toStrictEqual(["info", "layers", "legend"]);
});

test("the overlay passes the pointer through; the controls take it", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "hidden" }}
      controls={CONTROLS}
      alerts={<div role="alert">Something failed</div>}
    />,
  );
  expect(screen.getByTestId("map-control-layout")).toHaveStyle(
    "pointer-events: none",
  );
  expect(screen.getByTestId("map-control-slot-layers")).toHaveStyle(
    "pointer-events: auto",
  );
  expect(screen.getByTestId("map-alerts-row")).toHaveStyle(
    "pointer-events: auto",
  );
});
