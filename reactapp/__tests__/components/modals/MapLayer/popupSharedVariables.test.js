import { fireEvent, render, screen } from "@testing-library/react";
import MapLayerModal from "components/modals/MapLayer/MapLayer";
import PopupLayoutEditor from "components/modals/MapLayer/PopupLayoutEditor";
import {
  AppContext,
  GridItemContext,
  LayoutContext,
  TabContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import MapContextProvider from "components/contexts/MapContext";

// Shows what the popup layout editor tells its tiles about the dashboard.
jest.mock("components/dashboard/DashboardLayout", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useContext } = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const contexts = require("components/contexts/Contexts");
  const MockDashboardLayout = () => (
    <p data-testid="outside">
      {JSON.stringify(useContext(contexts.TabContext).outsideGridItems)}
    </p>
  );
  return MockDashboardLayout;
});

const layer = (name, popupTile) => ({
  configuration: { props: { name } },
  popupConfig: { mode: "modal", gridItems: [popupTile] },
});

const outsideItems = async (tabContext, props) => {
  render(
    <MapContextProvider>
      <AppContext.Provider
        value={{ mapLayerTemplates: [], dynamicMapLayers: [] }}
      >
        <LayoutContext.Provider value={{ uuid: "123" }}>
          <VariableInputsContext.Provider
            value={{ variableInputValues: {}, variableInputDateFormats: {} }}
          >
            <GridItemContext.Provider value={{ gridItemUUID: "this-map" }}>
              <TabContext.Provider value={tabContext}>
                <MapLayerModal
                  showModal={true}
                  handleModalClose={jest.fn()}
                  addMapLayer={jest.fn()}
                  layerInfo={{
                    sourceProps: { type: "GeoJSON", props: {} },
                    layerProps: { name: "Edited" },
                    popupConfig: { mode: "modal", gridItems: [] },
                  }}
                  {...props}
                />
              </TabContext.Provider>
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </LayoutContext.Provider>
      </AppContext.Provider>
    </MapContextProvider>,
  );
  fireEvent.click(await screen.findByText("Custom Modal Popup"));
  fireEvent.click(await screen.findByLabelText("Edit Popup Layout Button"));
  return JSON.parse((await screen.findByTestId("outside")).textContent);
};

test("a popup layout knows the dashboard outside it, with the map's unsaved layers", async () => {
  const other = { uuid: "other", source: "Text", args_string: "{}" };
  const enclosing = { uuid: "enclosing", source: "Text", args_string: "{}" };
  const unsaved = layer("Sibling", { uuid: "unsaved-tile" });

  const outside = await outsideItems(
    {
      tabs: [
        { id: 1, gridItems: [{ uuid: "this-map", source: "Map" }, other] },
        { id: 2 },
      ],
      outsideGridItems: [enclosing],
    },
    {
      mapLayers: [layer("Edited", { uuid: "own-tile" }), unsaved],
      existingLayerOriginalName: { current: "Edited" },
    },
  );

  expect(outside).toEqual([
    other,
    enclosing,
    { source: "Map", args_string: JSON.stringify({ layers: [unsaved] }) },
  ]);
});

test("a map with nothing around it has nothing outside its popup", async () => {
  const outside = await outsideItems(undefined, {});

  expect(outside).toEqual([
    { source: "Map", args_string: JSON.stringify({ layers: [] }) },
  ]);
});

test("a popup tab counts the popup's other tabs as outside it", async () => {
  const first = { uuid: "first", tabId: "a" };
  const second = { uuid: "second", tabId: "b" };
  render(
    <PopupLayoutEditor
      show={true}
      onClose={jest.fn()}
      onSave={jest.fn()}
      popupConfig={{
        tabs: [
          { id: "a", name: "A" },
          { id: "b", name: "B" },
        ],
        gridItems: [first, second],
      }}
      outsideGridItems={[{ uuid: "elsewhere" }]}
    />,
  );

  expect(
    screen
      .getAllByTestId("outside")
      .map((node) => JSON.parse(node.textContent)),
  ).toEqual([
    [{ uuid: "elsewhere" }, { uuid: "second" }],
    [{ uuid: "elsewhere" }, { uuid: "first" }],
  ]);
});
