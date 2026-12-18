import PropTypes from "prop-types";
import userEvent from "@testing-library/user-event";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import selectEvent from "react-select-event";
import { rest } from "msw";
import DataViewerModal from "components/modals/DataViewer/DataViewer";
import { GridItemContext, TabContext } from "components/contexts/Contexts";
import { POPUP_TAB_ID } from "components/map/viewGroup";
import createLoadedComponent from "__tests__/utilities/customRender";
import { server } from "__tests__/utilities/server";
import {
  mockedVisualizations,
  userDashboard,
} from "__tests__/utilities/constants";

const { ResizeObserver } = window;

beforeEach(() => {
  window.ResizeObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  }));
});

afterEach(() => {
  window.ResizeObserver = ResizeObserver;
});

const BASE_MAP =
  "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer";

const mapTile = (args = {}) => ({
  id: 1,
  uuid: "map-uuid",
  i: "1",
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  source: "Map",
  args_string: JSON.stringify({
    baseMap: BASE_MAP,
    layers: [],
    map_extent: { extent: "-10686671.12,4721671.57,4.5" },
    ...args,
  }),
  metadata_string: JSON.stringify({ refreshRate: 0 }),
});

// A map from a plugin, whose own placements arrive with its preview.
const mapPlugin = {
  source: "map_plugin",
  value: "Map Plugin",
  label: "Map Plugin",
  type: "map",
  args: {},
  tags: [],
  description: "",
};

const secondMapPlugin = {
  ...mapPlugin,
  source: "second_map_plugin",
  value: "Second Map Plugin",
  label: "Second Map Plugin",
};

// The data viewer for one tile, on a tab of its own. `tabId` is the
// dashboard tab's id, or POPUP_TAB_ID for a map inside a popup layout.
const Viewer = ({ tabId, updateTab, tile }) => {
  const tab = { id: tabId, name: "Tab", gridItems: [tile] };
  return (
    <TabContext.Provider
      value={{
        tabs: [tab],
        activeTabId: tabId,
        getActiveTab: () => tab,
        getTab: () => tab,
        updateTab,
      }}
    >
      <GridItemContext.Provider
        value={{
          gridItemSource: tile.source,
          gridItemI: tile.i,
          gridItemUUID: tile.uuid,
          gridItemMetadataString: tile.metadata_string,
          gridItemArgsString: tile.args_string,
          gridItemIndex: 0,
        }}
      >
        <DataViewerModal
          showModal={true}
          handleModalClose={jest.fn()}
          setGridItemMessage={jest.fn()}
          setShowGridItemMessage={jest.fn()}
        />
      </GridItemContext.Provider>
    </TabContext.Provider>
  );
};
Viewer.propTypes = {
  tabId: PropTypes.any.isRequired,
  updateTab: PropTypes.func.isRequired,
  tile: PropTypes.object.isRequired,
};

let updateTab;

const renderViewer = ({ tabId = 1, tile = mapTile() } = {}) => {
  updateTab = jest.fn();
  render(
    createLoadedComponent({
      children: <Viewer tabId={tabId} updateTab={updateTab} tile={tile} />,
      options: {
        initialDashboard: userDashboard,
        visualizations: [
          ...mockedVisualizations,
          { label: "Maps", options: [mapPlugin, secondMapPlugin] },
        ],
      },
    }),
  );
};

// Opens the Map Controls section, which starts closed, unless it is open.
const openSection = async () => {
  const header = await screen.findByRole("button", { name: "Map Controls" });
  if (header.getAttribute("aria-expanded") === "false") {
    fireEvent.click(header);
  }
  return screen.getByLabelText("Map Controls Settings");
};

const pickType = async (label) => {
  const [typeSelect] = await screen.findAllByRole("combobox");
  await userEvent.click(typeSelect);
  fireEvent.click(await screen.findByText(label));
};

const save = async () =>
  fireEvent.click(await screen.findByLabelText("dataviewer-save-button"));
const savedTile = () => updateTab.mock.calls.at(-1)[1].gridItems[0];

const WAITING = "Placement is available once the map preview has loaded.";

test("sits right below Map Extent, and is no longer on the Settings tab", async () => {
  renderViewer();
  const header = await screen.findByRole("button", { name: "Map Controls" });
  const inputs = screen.getByTestId("dataviewer-inputs");
  expect(inputs).toContainElement(header);
  expect(header).toHaveAttribute("aria-expanded", "false");
  expect(
    within(inputs)
      .getAllByText(/^Map (Extent|Controls|Drawing|Annotations|Selection)$/)
      .map((element) => element.textContent),
  ).toEqual([
    "Map Extent",
    "Map Controls",
    "Map Drawing",
    "Map Annotations",
    "Map Selection",
  ]);

  fireEvent.click(screen.getByText("Settings"));
  const settingsTab = await screen.findByLabelText("settingsTab");
  expect(
    within(settingsTab).queryByRole("button", { name: "Map Controls" }),
  ).not.toBeInTheDocument();
});

test("a new map's lists start where its controls will sit, before any preview", async () => {
  renderViewer({
    tile: { ...mapTile(), source: "", args_string: "{}" },
  });
  await pickType("Map");
  const section = await openSection();
  // No basemap yet, so no preview: the lists come from the map's own args.
  expect(screen.queryByLabelText("Map Div")).not.toBeInTheDocument();
  expect(screen.queryByText(WAITING)).not.toBeInTheDocument();
  expect(within(section).getByText("Bottom right")).toBeInTheDocument();
  expect(within(section).getByText("Bottom left")).toBeInTheDocument();

  // Nothing on the Settings tab waits for a map's preview, so it never says
  // to wait for one.
  fireEvent.click(screen.getByText("Settings"));
  expect(
    await screen.findByLabelText("Refresh Rate (Minutes) Input"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(
      "Visualization must be loaded to change additional settings.",
    ),
  ).not.toBeInTheDocument();
});

test("a map saved with the old Layer Control unticked starts from Hidden, and a choice is saved in its settings", async () => {
  renderViewer({ tile: mapTile({ layerControl: false }) });
  const section = await openSection();
  expect(within(section).getByText("Hidden")).toBeInTheDocument();

  await selectEvent.select(
    within(section).getByLabelText("layers"),
    ["Bottom right"],
    // The menu opens on the page body, outside the section.
    { container: document.body },
  );
  await save();
  await waitFor(() => expect(updateTab).toHaveBeenCalled());
  expect(JSON.parse(savedTile().metadata_string)).toStrictEqual({
    refreshRate: 0,
    mapControls: { layers: "bottom-right" },
  });
  // The old arg stays, as the default the choice is measured against.
  expect(JSON.parse(savedTile().args_string).layerControl).toBe(false);
});

// A plugin map's preview, naming its own placements.
const mapReply = (ctx, mapControls, layerControl = false) => [
  ctx.status(200),
  ctx.json({
    success: true,
    viz_type: "map",
    data: {
      baseMap: BASE_MAP,
      map_extent: { extent: "-10686671.12,4721671.57,4.5" },
      mapConfig: {},
      layers: [],
      layerControl,
      mapControls,
    },
  }),
  ctx.set("Content-Type", "application/json"),
];

test("a plugin's map offers no choice until its preview brings the plugin's placements", async () => {
  let release;
  const previewHeld = new Promise((resolve) => {
    release = resolve;
  });
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      async (req, res, ctx) => {
        await previewHeld;
        return res(...mapReply(ctx, { legend: "top-right" }));
      },
    ),
  );
  renderViewer({
    tile: {
      ...mapTile(),
      source: "map_plugin",
      args_string: "{}",
    },
  });

  const section = await openSection();
  const layers = () => within(section).getByLabelText("layers");
  expect(screen.getByText(WAITING)).toBeInTheDocument();
  expect(layers()).toBeDisabled();
  expect(within(section).getByLabelText("legend")).toBeDisabled();

  release();
  await waitFor(() => expect(layers()).toBeEnabled());
  expect(screen.queryByText(WAITING)).not.toBeInTheDocument();
  // The plugin's legend placement, and its layerControl false.
  expect(within(section).getByText("Top right")).toBeInTheDocument();
  expect(within(section).getByText("Hidden")).toBeInTheDocument();

  await selectEvent.select(layers(), ["Top left"], {
    container: document.body,
  });
  await save();
  await waitFor(() => expect(updateTab).toHaveBeenCalled());
  expect(JSON.parse(savedTile().metadata_string).mapControls).toStrictEqual({
    layers: "top-left",
  });
});

test("a switch to another map plugin offers no choice until the new preview arrives", async () => {
  let release;
  const secondHeld = new Promise((resolve) => {
    release = resolve;
  });
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      async (req, res, ctx) => {
        const { source } = await req.json();
        if (source === "second_map_plugin") {
          await secondHeld;
          return res(...mapReply(ctx, { layers: "top-left" }, true));
        }
        return res(...mapReply(ctx, { legend: "top-right" }));
      },
    ),
  );
  renderViewer({
    tile: { ...mapTile(), source: "map_plugin", args_string: "{}" },
  });
  const section = await openSection();
  const layers = () => within(section).getByLabelText("layers");
  await waitFor(() => expect(layers()).toBeEnabled());
  expect(within(section).getByText("Top right")).toBeInTheDocument();

  // The first plugin's placements are not carried over to the second.
  await pickType("Second Map Plugin");
  const reopened = await openSection();
  expect(screen.getByText(WAITING)).toBeInTheDocument();
  expect(within(reopened).getByLabelText("layers")).toBeDisabled();
  expect(within(reopened).queryByText("Top right")).not.toBeInTheDocument();

  release();
  await waitFor(() =>
    expect(within(reopened).getByLabelText("layers")).toBeEnabled(),
  );
  expect(within(reopened).getByText("Top left")).toBeInTheDocument();
});

test("a map inside a popup layout is offered Map Controls", async () => {
  renderViewer({ tabId: POPUP_TAB_ID });
  const section = await openSection();
  expect(within(section).getByText("Bottom right")).toBeInTheDocument();
});
