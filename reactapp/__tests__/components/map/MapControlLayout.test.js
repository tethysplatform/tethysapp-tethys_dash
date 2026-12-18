import { render, screen, within } from "@testing-library/react";
import MapControlLayout from "components/map/MapControlLayout";
import { cssOf } from "__tests__/utilities/styledCss";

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

// A fill-viewport tile under the floating toolbar sets these on itself
// (App.scss), and the bottom groups have to clear it.
test("each side's bottom clears its own toolbar inset", () => {
  render(
    <MapControlLayout
      placements={{ layers: "bottom-left", legend: "bottom-right" }}
      controls={CONTROLS}
    />,
  );
  // With the overlay's own 1rem inset, max(1rem, inset) from the map's edge.
  const clears = (side) =>
    new RegExp(
      `padding-bottom:max\\(\\s*0px,\\s*calc\\(var\\(--ts-tile-bottom-${side}-inset,\\s*0px\\)\\s*-\\s*1rem\\)\\s*\\)`,
    );
  const column = (side) => screen.getByTestId(`map-controls-${side}`);
  expect(cssOf(column("left"))).toMatch(clears("left"));
  expect(cssOf(column("right"))).toMatch(clears("right"));
});

// The controls size against it: the wrappers around them are only as wide as
// they are, so a percentage of those is circular.
test("the overlay is a width the controls can size against", () => {
  render(<MapControlLayout placements={{ layers: "top-left" }} />);
  expect(cssOf(screen.getByTestId("map-control-layout"))).toMatch(
    /container-type:\s*inline-size/,
  );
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

// Layers load on every variable change, refresh and slider frame, so a status
// in the flow would move a top-corner control down and back each time.
test("a status lies over the corners, out of the flow", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "top-right" }}
      controls={CONTROLS}
      status={<div role="status">Loading Roads</div>}
    />,
  );
  const row = screen.getByTestId("map-status-row");
  expect(row).toContainElement(screen.getByRole("status"));
  // Nothing in the flow: no alerts row, the status row positioned against
  // its own row, and no gap in the overlay to space that row from the corners.
  expect(screen.queryByTestId("map-alerts-row")).not.toBeInTheDocument();
  expect(row).toHaveStyle("position: absolute");
  const top = screen.getByTestId("map-top-row");
  expect(top).toContainElement(row);
  expect(top).toHaveStyle("position: relative");
  // Each absence below is checked against rules that were found: a lookup
  // that matched nothing would pass a bare not.toMatch.
  const overlayCss = cssOf(screen.getByTestId("map-control-layout"));
  expect(overlayCss).toMatch(/position:\s*absolute/);
  expect(overlayCss).not.toMatch(/[{;]gap:/);
  CORNERS.forEach((corner) => expect(group(corner)).not.toContainElement(row));
  // Under the controls, whose slots stack above it whatever the control sets
  // for itself, and passing the pointer to the map: it can never hide a
  // control or take its clicks.
  const rowCss = cssOf(row);
  expect(rowCss).toMatch(/pointer-events:\s*none/);
  expect(rowCss).not.toMatch(/z-index/);
  const slot = screen.getByTestId("map-control-slot-layers");
  expect(slot).toHaveStyle("position: relative");
  expect(slot).toHaveStyle("z-index: 1");
  expect(row).toHaveStyle("pointer-events: none");
});

test("a status sits below the alerts, outside their row", () => {
  render(
    <MapControlLayout
      placements={{ layers: "top-left", legend: "top-right" }}
      controls={CONTROLS}
      alerts={<div role="alert">Something failed</div>}
      status={<div role="status">Loading Roads</div>}
    />,
  );
  const alerts = screen.getByTestId("map-alerts-row");
  const row = screen.getByTestId("map-status-row");
  expect(alerts).not.toContainElement(row);
  // Positioned against the row the alerts set the height of.
  const top = screen.getByTestId("map-top-row");
  expect(top).toContainElement(row);
  expect(top).toContainElement(alerts);
  expect(
    alerts.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(row).toHaveStyle("top: 100%");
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
