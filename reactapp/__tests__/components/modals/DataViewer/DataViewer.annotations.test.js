import PropTypes from "prop-types";
import userEvent from "@testing-library/user-event";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import DataViewerModal from "components/modals/DataViewer/DataViewer";
import { GridItemContext, TabContext } from "components/contexts/Contexts";
import { POPUP_TAB_ID } from "components/map/viewGroup";
import createLoadedComponent from "__tests__/utilities/customRender";
import { userDashboard } from "__tests__/utilities/constants";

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

// One annotation, so deleting the group asks first.
const floodNotes = {
  name: "Flood notes",
  defaults: {},
  items: [{ id: "a1", kind: "text", coordinates: [-105, 40], text: "Gauge" }],
};

const mapTile = {
  id: 1,
  uuid: "map-uuid",
  i: "1",
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  source: "Map",
  args_string: JSON.stringify({
    baseMap:
      "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer",
    layers: [],
    layerControl: true,
    map_extent: { extent: "-10686671.12,4721671.57,4.5" },
  }),
  metadata_string: JSON.stringify({
    refreshRate: 0,
    annotations: [floodNotes],
  }),
};

// The data viewer for one map tile, on a tab of its own. `tabId` is the
// dashboard tab's id, or POPUP_TAB_ID for a map inside a popup layout.
const Viewer = ({ tabId, updateTab, handleModalClose, tile = mapTile }) => {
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
          handleModalClose={handleModalClose}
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
  handleModalClose: PropTypes.func.isRequired,
  tile: PropTypes.object,
};

let updateTab;
let handleModalClose;

const renderViewer = ({ tabId = 1, tile } = {}) => {
  updateTab = jest.fn();
  handleModalClose = jest.fn();
  render(
    createLoadedComponent({
      children: (
        <Viewer
          tabId={tabId}
          updateTab={updateTab}
          handleModalClose={handleModalClose}
          tile={tile}
        />
      ),
      options: { initialDashboard: userDashboard },
    }),
  );
};

// The Map Annotations section's header, there as soon as the map is picked.
const openSection = () =>
  screen.findByRole("button", { name: "Map Annotations" });

// Opens a group's default styles, and their sections, which start folded. An
// opened section stays open from group to group, so only folded ones are
// clicked.
const openDefaults = (groupName) => {
  fireEvent.click(
    screen.getByRole("button", { name: `${groupName} default styles` }),
  );
  for (const name of ["Lines and arrows", "Text"]) {
    const toggle = screen.queryByRole("button", { name });
    if (toggle?.getAttribute("aria-expanded") === "false") {
      fireEvent.click(toggle);
    }
  }
};

// Draw on Flood notes, once the preview has loaded and Draw is offered.
const drawFloodNotes = async () => {
  const draw = () =>
    screen.getByRole("button", { name: "Draw in Flood notes" });
  await waitFor(() => expect(draw()).toBeEnabled());
  fireEvent.click(draw());
};

const savedSettings = () =>
  JSON.parse(updateTab.mock.calls.at(-1)[1].gridItems[0].metadata_string);

test("the map's inputs list the tile's groups in a Map Annotations section", async () => {
  renderViewer();
  const header = await openSection();
  const inputs = screen.getByTestId("dataviewer-inputs");
  expect(inputs).toContainElement(header);
  expect(await screen.findByLabelText("Map Div")).not.toContainElement(header);
  // Just above Map Selection, among the map's other collapsible inputs.
  expect(
    within(inputs)
      .getAllByText(/^Map (Extent|Drawing|Annotations|Selection)$/)
      .map((element) => element.textContent),
  ).toEqual(["Map Extent", "Map Drawing", "Map Annotations", "Map Selection"]);

  fireEvent.click(header);
  expect(
    screen.getByRole("button", { name: "Draw in Flood notes" }),
  ).toBeInTheDocument();
});

// Picks a visualization type from the editor's first dropdown.
const pickType = async (label) => {
  const [typeSelect] = await screen.findAllByRole("combobox");
  await userEvent.click(typeSelect);
  fireEvent.click(await screen.findByText(label));
};

// A map has no preview until its basemap is chosen, and picking Map again
// after another type starts it over without one. Its groups are settings, so
// the section is there all along; only drawing waits for the map.
describe("a map whose preview has not loaded", () => {
  // Picking another type clears the tile's settings in the editor, its
  // groups among them, as it always has; Close without saving keeps them.
  it("offers the section again, emptied, after a switch to another type and back", async () => {
    renderViewer();
    await openSection();
    await pickType("Custom Image");
    expect(await screen.findByText("Image Source")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Map Annotations" }),
    ).not.toBeInTheDocument();

    await pickType("Map");
    fireEvent.click(await openSection());
    expect(screen.queryByLabelText("Map Div")).not.toBeInTheDocument();
    expect(
      screen.getByText(/This map has no annotations yet/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    const draw = () =>
      screen.getByRole("button", { name: "Draw in Annotations 1" });
    expect(draw()).toBeDisabled();
    expect(
      screen.getByText("Draw is available once the map preview has loaded."),
    ).toBeInTheDocument();

    // Choosing a basemap lets the preview load, and Draw with it.
    await userEvent.click(
      screen.getByRole("combobox", { name: "Base Map Input" }),
    );
    fireEvent.click((await screen.findAllByRole("option"))[0]);
    await waitFor(() => expect(draw()).toBeEnabled());
    expect(screen.getByLabelText("Map Div")).toBeInTheDocument();
    expect(
      screen.queryByText("Draw is available once the map preview has loaded."),
    ).not.toBeInTheDocument();
  });

  it("offers the section on a new map from the moment Map is picked", async () => {
    renderViewer({
      tile: {
        ...mapTile,
        source: "",
        args_string: "{}",
        metadata_string: JSON.stringify({ refreshRate: 0 }),
      },
    });
    await pickType("Map");
    fireEvent.click(await openSection());
    expect(
      screen.getByText(/This map has no annotations yet/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(
      screen.getByRole("button", { name: "Draw in Annotations 1" }),
    ).toBeDisabled();
  });
});

test("a map inside a popup layout is not offered annotations", async () => {
  renderViewer({ tabId: POPUP_TAB_ID });
  expect(await screen.findByLabelText("Map Div")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Map Annotations" }),
  ).not.toBeInTheDocument();
});

test("a group added in the section reaches the tile only with the data viewer's Save", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  fireEvent.click(screen.getByRole("button", { name: "Add group" }));
  // Listed at once, and kept in the editor, as any other setting is, until
  // Save.
  expect(
    within(
      screen.getByRole("list", { name: "Annotation groups" }),
    ).getAllByRole("listitem"),
  ).toHaveLength(2);
  expect(updateTab).not.toHaveBeenCalled();

  fireEvent.click(screen.getByLabelText("dataviewer-save-button"));

  await waitFor(() => expect(updateTab).toHaveBeenCalled());
  const settings = savedSettings();
  expect(settings.refreshRate).toBe(0);
  expect(settings.annotations.map((group) => group.name)).toEqual([
    "Flood notes",
    expect.any(String),
  ]);
});

// A default being edited is written at the next press anywhere, so the press
// on Save writes it before Save's click reads the settings.
test("a default still being edited is saved by the data viewer's Save", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  openDefaults("Flood notes");
  fireEvent.change(screen.getByLabelText("Default Text Size"), {
    target: { value: "4" },
  });

  const save = screen.getByLabelText("dataviewer-save-button");
  fireEvent.pointerDown(save);
  fireEvent.click(save);

  await waitFor(() => expect(updateTab).toHaveBeenCalled());
  expect(savedSettings().annotations[0].defaults).toEqual({ textSize: 4 });
});

test("drawing a group shows only the map, and Done brings the viewer back", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  await drawFloodNotes();

  // Only the map and the editor's own Done/Cancel are left to act on.
  expect(
    screen.getByRole("toolbar", { name: "Annotation editor" }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Editing on the map/)).toBeInTheDocument();
  expect(
    screen.queryByLabelText("dataviewer-save-button"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("dataviewer-close-button"),
  ).not.toBeInTheDocument();
  expect(screen.getByTestId("dataviewer-inputs")).not.toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Done" }));

  expect(
    screen.queryByRole("toolbar", { name: "Annotation editor" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("Edit Visualization")).toBeInTheDocument();
  expect(screen.getByLabelText("dataviewer-save-button")).toBeInTheDocument();
  expect(screen.getByTestId("dataviewer-inputs")).toBeVisible();
  // The section is still open where the author left it.
  expect(
    screen.getByRole("button", { name: "Draw in Flood notes" }),
  ).toBeVisible();
});

// The dialog takes focus back from anything outside it, so a picker opened on
// the page itself could never be typed in.
test("a group's color picker opens inside the dialog and keeps the focus", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  openDefaults("Flood notes");
  fireEvent.click(screen.getAllByLabelText(/color popover square/)[0]);

  const picker = await screen.findByRole("tooltip");
  expect(
    screen.getByRole("dialog", { name: "DataViewer Modal" }),
  ).toContainElement(picker);
  // In the dialog's content box, which jsdom cannot show the reason for:
  // Bootstrap turns pointer events off on the box around it (.modal-dialog),
  // where every press would fall through the picker to what is under it.
  // eslint-disable-next-line testing-library/no-node-access
  expect(picker.closest(".modal-content")).not.toBeNull();
  const [hexField] = within(picker).getAllByRole("textbox");
  hexField.focus();
  await waitFor(() => expect(hexField).toHaveFocus());
  // Still there once the dialog has had its chance to take it back.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(hexField).toHaveFocus();
});

// A press in the picker and a release elsewhere make a click on the nearest
// element holding both, as a browser does. The dialog closes on a click on its
// own outer layer, which would throw away every unsaved setting.
describe("a drag out of a group's color picker", () => {
  const dragOutOfPicker = async (releaseOn) => {
    renderViewer();
    fireEvent.click(await openSection());
    openDefaults("Flood notes");
    fireEvent.click(screen.getAllByLabelText(/color popover square/)[0]);
    const saturation = (await screen.findByRole("tooltip"))
      // The picker's drag area has no role or label to find it by.
      // eslint-disable-next-line testing-library/no-node-access
      .querySelector(".rcp-interactive");
    const release = releaseOn();

    fireEvent.pointerDown(saturation);
    fireEvent.mouseDown(saturation, { button: 0 });
    fireEvent.mouseUp(release);
    let holdsBoth = saturation;
    while (!holdsBoth.contains(release)) {
      // eslint-disable-next-line testing-library/no-node-access
      holdsBoth = holdsBoth.parentElement;
    }
    fireEvent.click(holdsBoth);
  };

  it("leaves the dialog open when let go over the map", async () => {
    await dragOutOfPicker(() => screen.getByLabelText("Map Div"));
    expect(handleModalClose).not.toHaveBeenCalled();
  });

  it("leaves the dialog open when let go beside it", async () => {
    await dragOutOfPicker(() =>
      screen.getByRole("dialog", { name: "DataViewer Modal" }),
    );
    expect(handleModalClose).not.toHaveBeenCalled();
  });
});

// The dialog's Save and Close are hidden while drawing, so a click beside the
// dialog must not stand in for Close and throw the drawing away.
test("a click beside the dialog while drawing leaves it open", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  await drawFloodNotes();

  fireEvent.click(screen.getByRole("dialog", { name: "DataViewer Modal" }));

  expect(handleModalClose).not.toHaveBeenCalled();
  expect(
    screen.getByRole("toolbar", { name: "Annotation editor" }),
  ).toBeInTheDocument();
});

// The editor takes Escape while drawing (to drop a line or a selection), so
// the dialog neither closes on it nor plays its "cannot close" bounce.
test("Escape while drawing leaves the dialog open and still", async () => {
  renderViewer();
  fireEvent.click(await openSection());
  await drawFloodNotes();
  const dialog = screen.getByRole("dialog", { name: "DataViewer Modal" });

  fireEvent.keyDown(document, { key: "Escape", code: "Escape", keyCode: 27 });

  expect(handleModalClose).not.toHaveBeenCalled();
  expect(dialog).not.toHaveClass("modal-static");
});

// Escape in the section closes what is open in it -- a picker, a confirmation
// -- and never the dialog, which would discard every unsaved setting.
describe("Escape in the Map Annotations section", () => {
  // As a browser sends it: the dialog goes by the key's code.
  const ESCAPE = { key: "Escape", code: "Escape", keyCode: 27 };

  it("leaves the dialog open, from the section or from a picker", async () => {
    renderViewer();
    fireEvent.click(await openSection());
    fireEvent.keyDown(
      screen.getByRole("button", { name: "Add group" }),
      ESCAPE,
    );
    expect(handleModalClose).not.toHaveBeenCalled();

    openDefaults("Flood notes");
    fireEvent.click(screen.getAllByLabelText(/color popover square/)[0]);
    const [hexField] = within(await screen.findByRole("tooltip")).getAllByRole(
      "textbox",
    );
    fireEvent.keyDown(hexField, ESCAPE);
    expect(handleModalClose).not.toHaveBeenCalled();
  });

  // As on any other input, Escape on the section's own header closes the
  // dialog: the section keeps only the Escapes pressed inside it.
  it("still closes the dialog from the section's header", async () => {
    renderViewer();
    fireEvent.keyDown(await openSection(), ESCAPE);
    expect(handleModalClose).toHaveBeenCalled();
  });

  // A press on a swatch leaves the focus on the dialog, which the swatch
  // cannot take, so Escape reaches the dialog from outside the section.
  it("closes only an open picker when the dialog has the focus", async () => {
    renderViewer();
    fireEvent.click(await openSection());
    openDefaults("Flood notes");
    fireEvent.click(screen.getAllByLabelText(/color popover square/)[0]);
    await screen.findByRole("tooltip");
    const dialog = screen.getByRole("dialog", { name: "DataViewer Modal" });
    dialog.focus();

    fireEvent.keyDown(dialog, ESCAPE);
    fireEvent.keyUp(dialog, ESCAPE);
    expect(handleModalClose).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument(),
    );

    // With no picker open, Escape closes the dialog as it always has.
    fireEvent.keyDown(dialog, ESCAPE);
    expect(handleModalClose).toHaveBeenCalled();
  });

  it("keeps the group a delete confirmation asked about", async () => {
    renderViewer();
    fireEvent.click(await openSection());
    fireEvent.click(screen.getByRole("button", { name: "Delete Flood notes" }));
    const confirmation = screen.getByRole("alertdialog", {
      name: "Delete Flood notes?",
    });

    fireEvent.keyDown(
      within(confirmation).getByRole("button", { name: "Delete" }),
      ESCAPE,
    );

    expect(handleModalClose).not.toHaveBeenCalled();
    expect(confirmation).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Delete Flood notes" }),
    ).toHaveFocus();
    expect(
      screen.getByRole("button", { name: "Draw in Flood notes" }),
    ).toBeInTheDocument();
  });
});
