import { render, screen } from "@testing-library/react";
import DashboardLayout from "components/dashboard/DashboardLayout";
import {
  AppContext,
  DisabledEditingMovementContext,
  EditingContext,
  LayoutContext,
  TabContext,
} from "components/contexts/Contexts";

// Shows whether the layout lets each tile load.
jest.mock("components/dashboard/DashboardItem", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { useContext } = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const contexts = require("components/contexts/Contexts");
  const MockDashboardItem = () => {
    const { gridItemSource, shouldLoad } = useContext(contexts.GridItemContext);
    return (
      <p data-testid="tile">{`${gridItemSource}: ${Boolean(shouldLoad)}`}</p>
    );
  };
  return MockDashboardItem;
});

const visualizations = [
  {
    label: "Plugins",
    options: [
      { source: "station_picker", type: "variable_input" },
      { source: "station_plot", type: "plotly" },
    ],
  },
];
const gridItems = ["station_picker", "station_plot", "Text"].map(
  (source, index) => ({
    i: `${index}`,
    uuid: source,
    x: 0,
    y: index * 5,
    w: 5,
    h: 5,
    source,
    args_string: "{}",
    metadata_string: "{}",
  }),
);

const unopenedTab = (tabId) => {
  render(
    <AppContext.Provider value={{ visualizations }}>
      <LayoutContext.Provider value={{}}>
        <TabContext.Provider value={{ tabs: [] }}>
          <EditingContext.Provider value={{ isEditing: false }}>
            <DisabledEditingMovementContext.Provider value={{}}>
              <DashboardLayout
                tabId={tabId}
                gridItems={gridItems}
                shouldLoad={false}
              />
            </DisabledEditingMovementContext.Provider>
          </EditingContext.Provider>
        </TabContext.Provider>
      </LayoutContext.Provider>
    </AppContext.Provider>,
  );
  return screen.getAllByTestId("tile").map((node) => node.textContent);
};

test("an unopened popup tab loads only its plugins' variable inputs", () => {
  expect(unopenedTab("popup")).toEqual([
    "station_picker: true",
    "station_plot: false",
    "Text: false",
  ]);
});

test("an unopened dashboard tab loads nothing, its inputs being preloaded", () => {
  expect(unopenedTab("Tab 2")).toEqual([
    "station_picker: false",
    "station_plot: false",
    "Text: false",
  ]);
});
