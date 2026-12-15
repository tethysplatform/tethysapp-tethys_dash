import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { act, render, screen } from "@testing-library/react";
import MapComponent from "components/map/Map";
import MapContextProvider, {
  useMapContext,
} from "components/contexts/MapContext";
import { VariableInputsContext } from "components/contexts/Contexts";
import {
  annotationGroupLayerName,
  buildAnnotationGroupLayers,
} from "components/map/annotationGroups";

global.ResizeObserver = require("resize-observer-polyfill");

// A map with one annotation group, as visualizations/Map.js hands it to
// MapComponent in the data viewer's preview.
const group = {
  name: "Callouts",
  defaults: {},
  items: [{ id: "a1", kind: "text", coordinates: [-105, 40], text: "Gauge" }],
};
const groupLayer = () => {
  const [entry] = buildAnnotationGroupLayers([group]);
  return {
    ...entry.configuration,
    props: { ...entry.configuration.props, zIndex: 1 },
  };
};

let setSession;
const Harness = ({ withDrawing, withControl }) => {
  const visualizationRef = useRef();
  const drawing = useRef(false);
  const [session, setSessionState] = useState(null);
  setSession = setSessionState;
  const { mapReady } = useMapContext();
  return (
    <div>
      <MapComponent
        visualizationRef={visualizationRef}
        layers={[groupLayer()]}
        baseMap={null}
        mapDrawing={withDrawing ? { options: ["Point"] } : undefined}
        drawing={drawing}
        annotationControl={
          withControl
            ? {
                groups: [group],
                onGroupsChange: jest.fn(),
                session,
                onSessionChange: setSessionState,
              }
            : null
        }
      />
      <p>{mapReady ? "Map Ready" : "Map Not Ready"}</p>
    </div>
  );
};
Harness.propTypes = {
  withDrawing: PropTypes.bool,
  withControl: PropTypes.bool,
};

const renderMap = ({ withDrawing = false, withControl = true } = {}) =>
  render(
    <VariableInputsContext.Provider
      value={{ setVariableInputValues: jest.fn() }}
    >
      <MapContextProvider>
        <Harness withDrawing={withDrawing} withControl={withControl} />
      </MapContextProvider>
    </VariableInputsContext.Provider>,
  );

const startSession = () =>
  act(() =>
    setSession({
      groupName: group.name,
      layerName: annotationGroupLayerName(group.name),
      title: group.name,
      defaults: group.defaults,
      items: group.items,
      startItems: group.items,
    }),
  );

test("a map given no annotation control draws no editor", async () => {
  renderMap({ withControl: false });
  expect(await screen.findByText("Map Ready")).toBeInTheDocument();
  expect(
    screen.queryByRole("toolbar", { name: "Annotation editor" }),
  ).not.toBeInTheDocument();
});

// The groups are listed in the data viewer's Annotations section, so the map
// shows nothing of them until one is being drawn.
test("the editor shows only during a session", async () => {
  renderMap();
  expect(await screen.findByText("Map Ready")).toBeInTheDocument();
  expect(
    screen.queryByRole("toolbar", { name: "Annotation editor" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /annotation/i }),
  ).not.toBeInTheDocument();

  startSession();
  expect(
    screen.getByRole("toolbar", { name: "Annotation editor" }),
  ).toBeInTheDocument();
});

test("the viewer drawing tool steps aside during a session and returns after", async () => {
  renderMap({ withDrawing: true });
  expect(await screen.findByTitle("Draw Point")).toBeInTheDocument();

  startSession();
  expect(screen.queryByTitle("Draw Point")).not.toBeInTheDocument();

  act(() => setSession(null));
  expect(await screen.findByTitle("Draw Point")).toBeInTheDocument();
});
