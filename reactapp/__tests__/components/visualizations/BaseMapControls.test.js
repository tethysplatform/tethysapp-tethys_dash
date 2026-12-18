// The map case of Base's Visualization hands the map two sources of control
// placement: the grid item's metadata and what the plugin returned. Pinned
// here because a missed prop would fall back silently to the legacy
// layerControl and look like it worked.
import "__tests__/utilities/mapVisualizationHarness";
import { createRef } from "react";
import { render, screen, within } from "@testing-library/react";
import createLoadedComponent from "__tests__/utilities/customRender";
import MapContextProvider from "components/contexts/MapContext";
import { Visualization } from "components/visualizations/Base";

const renderMapVisualization = ({ vizData, vizMetadata }) =>
  render(
    createLoadedComponent({
      children: (
        <MapContextProvider>
          <Visualization
            vizRef={createRef()}
            vizType="map"
            vizData={{
              baseMap: null,
              layers: [],
              mapConfig: {},
              map_extent: { extent: "-10686671.12,4721671.57,5" },
              ...vizData,
            }}
            vizMetadata={vizMetadata}
          />
        </MapContextProvider>
      ),
    }),
  );

const corner = (name) => within(screen.getByTestId(`map-controls-${name}`));

test("the grid item's metadata places the control", async () => {
  renderMapVisualization({
    vizData: { layerControl: true, mapControls: { layers: "top-right" } },
    vizMetadata: { mapControls: { layers: "top-left" } },
  });
  await screen.findByLabelText("Layers Control");
  expect(
    corner("top-left").getByLabelText("Layers Control"),
  ).toBeInTheDocument();
});

test("the plugin's placement applies when the metadata has none", async () => {
  renderMapVisualization({
    vizData: { layerControl: false, mapControls: { layers: "top-right" } },
    vizMetadata: {},
  });
  await screen.findByLabelText("Layers Control");
  expect(
    corner("top-right").getByLabelText("Layers Control"),
  ).toBeInTheDocument();
});
