// Tabs in the popup layout editor, with the real layout and tile menus.
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import createLoadedComponent from "__tests__/utilities/customRender";
import PopupLayoutEditor from "components/modals/MapLayer/PopupLayoutEditor";
import { confirm } from "components/inputs/DeleteConfirmation";

jest.mock("components/inputs/DeleteConfirmation", () => ({
  confirm: jest.fn(),
}));

const tile = (uuid, tabId) => ({
  i: uuid,
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  source: "Text",
  args_string: JSON.stringify({ text: `text of ${uuid}` }),
  metadata_string: "{}",
  uuid,
  id: null,
  ...(tabId && { tabId }),
});
// The second id starts with a digit: an id must be matched whole.
const twoTabs = {
  mode: "modal",
  tabs: [
    { id: "a", name: "Plot" },
    { id: "3f2a", name: "Images" },
  ],
  gridItems: [tile("1", "a"), tile("2", "a"), tile("3", "3f2a")],
};

const openEditor = async (popupConfig) => {
  const onSave = jest.fn();
  const onClose = jest.fn();
  render(
    createLoadedComponent({
      children: (
        <PopupLayoutEditor
          show={true}
          onClose={onClose}
          onSave={onSave}
          popupConfig={popupConfig}
        />
      ),
    }),
  );
  await screen.findByLabelText("Save Popup Layout Editor");
  const save = async () => {
    await userEvent.click(screen.getByLabelText("Save Popup Layout Editor"));
    const [gridItems, tabs] = onSave.mock.calls[0];
    return { gridItems, tabs };
  };
  return { save, onClose };
};
const tab = (name) =>
  screen.getAllByRole("tab").find((node) => node.textContent.includes(name));
// Every panel is on the page; the stylesheet that hides the others is not.
const openPanel = () =>
  screen
    .getAllByRole("tabpanel")
    .find((node) => node.classList.contains("active"));
const gridHeight = () =>
  Number(
    screen
      .getByTestId("popup-layout-editor-preview-body")
      .getAttribute("data-grid-height"),
  );

test("a layout with one tab shows no tab bar and is saved without tabs", async () => {
  const { save } = await openEditor({ gridItems: [tile("1")] });

  expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
  expect(await save()).toEqual({ gridItems: [tile("1")], tabs: undefined });
});

test("Add Tab opens an empty tab that Add Visualization then adds to", async () => {
  const { save } = await openEditor({ gridItems: [tile("1")] });
  const heightWithoutBar = gridHeight();

  await userEvent.click(screen.getByLabelText("Add Popup Tab Button"));

  expect(tab("Tab 2")).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText(/This tab is empty/)).toBeInTheDocument();
  expect(gridHeight()).toBe(heightWithoutBar - 44);

  await userEvent.click(
    screen.getByLabelText("Add Popup Visualization Button"),
  );
  expect(screen.queryByText(/is empty/)).not.toBeInTheDocument();

  const { gridItems, tabs } = await save();
  expect(tabs.map(({ name }) => name)).toEqual(["Tab 1", "Tab 2"]);
  expect(gridItems.map(({ tabId, i }) => [tabId, i])).toEqual([
    [tabs[0].id, "1"],
    [tabs[1].id, "2"],
  ]);
});

test("Escape while renaming leaves the name and the editor as they were", async () => {
  const { save, onClose } = await openEditor(twoTabs);

  await userEvent.click(screen.getByLabelText("tab-title-a"));
  await userEvent.type(
    screen.getByLabelText("name-input-a"),
    " and more{Escape}",
  );

  expect(onClose).not.toHaveBeenCalled();
  expect((await save()).tabs).toEqual(twoTabs.tabs);
});

test("tabs can be renamed and reordered", async () => {
  const { save } = await openEditor(twoTabs);

  await userEvent.click(screen.getByLabelText("tab-title-a"));
  const input = screen.getByLabelText("name-input-a");
  await userEvent.clear(input);
  await userEvent.type(input, "Streamflow{Enter}");
  const dataTransfer = {};
  fireEvent.dragStart(screen.getByTitle("Images"), { dataTransfer });
  fireEvent.drop(screen.getByTitle("Streamflow"), { dataTransfer });

  expect((await save()).tabs).toEqual([
    { id: "3f2a", name: "Images" },
    { id: "a", name: "Streamflow" },
  ]);
});

test("the open tab stays open when another is dragged ahead of it", async () => {
  await openEditor(twoTabs);

  const dataTransfer = {};
  fireEvent.dragStart(screen.getByTitle("Images"), { dataTransfer });
  fireEvent.drop(screen.getByTitle("Plot"), { dataTransfer });

  expect(screen.getAllByRole("tab")[0]).toHaveTextContent("Images");
  expect(tab("Plot")).toHaveAttribute("aria-selected", "true");
});

test("deleting the open tab opens the first, and one tab left is saved without tabs", async () => {
  confirm.mockResolvedValue(true);
  const { save } = await openEditor(twoTabs);
  await userEvent.click(tab("Images"));
  expect(tab("Images")).toHaveAttribute("aria-selected", "true");

  await userEvent.click(
    within(screen.getByTitle("Images")).getByRole("button"),
  );

  await waitFor(() =>
    expect(screen.queryByText("Images")).not.toBeInTheDocument(),
  );
  expect(within(openPanel()).getByText("text of 1")).toBeInTheDocument();
  expect(await save()).toEqual({
    gridItems: [tile("1"), tile("2")],
    tabs: undefined,
  });
});

test("a tile's menu moves it to another tab", async () => {
  const { save } = await openEditor(twoTabs);

  const menus = within(openPanel()).getAllByLabelText(
    "dashboard-item-dropdown-toggle",
  );
  await userEvent.click(menus[1]);
  expect(await screen.findByText("Move to Tab")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Images" }));

  expect(within(openPanel()).queryByText("text of 2")).toBeNull();
  const { gridItems } = await save();
  expect(gridItems).toEqual([
    tile("1", "a"),
    tile("3", "3f2a"),
    { ...tile("2", "3f2a"), i: "4", y: 20 },
  ]);
});

test("a tile's menu offers no tab to move to when there is one", async () => {
  await openEditor({ gridItems: [tile("1")] });

  await userEvent.click(
    await screen.findByLabelText("dashboard-item-dropdown-toggle"),
  );

  expect(await screen.findByText("Delete")).toBeInTheDocument();
  expect(screen.queryByText("Move to Tab")).not.toBeInTheDocument();
});
