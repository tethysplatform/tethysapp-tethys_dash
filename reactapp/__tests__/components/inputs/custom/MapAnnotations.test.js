import { render, screen, fireEvent, within } from "@testing-library/react";
import { MapAnnotations } from "components/inputs/custom/MapAnnotations";

global.ResizeObserver = require("resize-observer-polyfill");

const line = {
  id: "a1",
  kind: "line",
  coordinates: [
    [0, 0],
    [1, 1],
  ],
};

const floodNotes = () => ({
  name: "Flood notes",
  defaults: { lineColor: "#0000ff" },
  items: [line],
});
const siteVisits = () => ({ name: "Site visits", defaults: {}, items: [] });

let onGroupsChange;
let onSessionChange;
// The groups the section was last rendered with, which an updater write is
// applied to.
let currentGroups;

const section = (groups, canDraw = true) => (
  <MapAnnotations
    groups={groups}
    onGroupsChange={onGroupsChange}
    onSessionChange={onSessionChange}
    canDraw={canDraw}
  />
);

const renderSection = ({
  groups = [floodNotes(), siteVisits()],
  canDraw = true,
} = {}) => {
  currentGroups = groups;
  return render(section(groups, canDraw));
};

const header = () => screen.getByRole("button", { name: "Map Annotations" });
const open = () => fireEvent.click(header());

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

// A write is a list or an updater; either way, the groups it leaves.
const resolve = (write) =>
  typeof write === "function" ? write(currentGroups) : write;
const lastWrite = () => resolve(onGroupsChange.mock.calls.at(-1)[0]);
const resolveFrom = (groups, write) =>
  typeof write === "function" ? write(groups) : write;

beforeEach(() => {
  onGroupsChange = jest.fn();
  onSessionChange = jest.fn();
});

describe("the section", () => {
  it("opens to the map's groups and closes again", () => {
    renderSection();
    expect(header()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Flood notes")).toBeNull();

    open();
    expect(header()).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", { name: "Annotation groups" });
    expect(within(list).getByText("Flood notes")).toBeInTheDocument();
    expect(within(list).getByText("Site visits")).toBeInTheDocument();

    fireEvent.click(header());
    expect(screen.queryByText("Flood notes")).toBeNull();
  });

  it("explains how to start on a map with no groups", () => {
    renderSection({ groups: [] });
    open();
    expect(
      screen.getByText(/This map has no annotations yet/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Annotation groups" }),
    ).toBeNull();
  });
});

describe("managing groups", () => {
  it("adds a group under the first free name", () => {
    renderSection({
      groups: [{ name: "Annotations 1", defaults: {}, items: [] }],
    });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(lastWrite()).toEqual([
      { name: "Annotations 1", defaults: {}, items: [] },
      { name: "Annotations 2", defaults: {}, items: [] },
    ]);
  });

  it("renames a group, trimming the name", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    const input = screen.getByLabelText("New name for Flood notes");
    expect(input).toHaveValue("Flood notes");
    fireEvent.change(input, { target: { value: "  Gauge notes " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(lastWrite()).toEqual([
      { ...floodNotes(), name: "Gauge notes" },
      siteVisits(),
    ]);
    expect(screen.queryByLabelText("New name for Flood notes")).toBeNull();
  });

  it("refuses an empty or taken name and says why", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    const input = screen.getByLabelText("New name for Flood notes");

    fireEvent.change(input, { target: { value: "Site visits" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      'This map already has a group named "Site visits".',
    );
    // The field says it is invalid, and points at the reason.
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAttribute(
      "aria-describedby",
      screen.getByRole("alert").id,
    );

    fireEvent.change(input, { target: { value: "  " } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a name for the group.",
    );
    expect(onGroupsChange).not.toHaveBeenCalled();
  });

  it("writes nothing when a group keeps its name, or renaming is abandoned", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(onGroupsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    fireEvent.change(screen.getByLabelText("New name for Flood notes"), {
      target: { value: "Other" },
    });
    fireEvent.keyDown(screen.getByLabelText("New name for Flood notes"), {
      key: "Escape",
    });
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel renaming" }));
    expect(onGroupsChange).not.toHaveBeenCalled();
  });

  it("keeps the rename open on any key but Enter and Escape", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    const input = screen.getByLabelText("New name for Flood notes");
    fireEvent.keyDown(input, { key: "a" });
    expect(input).toBeInTheDocument();
    expect(onGroupsChange).not.toHaveBeenCalled();
  });

  it("deletes an empty group at once", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete Site visits" }));
    expect(lastWrite()).toEqual([floodNotes()]);
  });

  it("asks before deleting a group with annotations, and can keep it", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete Flood notes" }));
    const confirm = screen.getByRole("alertdialog", {
      name: "Delete Flood notes?",
    });
    expect(confirm).toHaveTextContent(
      'Delete "Flood notes" and its 1 annotation?',
    );
    expect(
      within(confirm).getByRole("button", { name: "Delete" }),
    ).toHaveFocus();
    expect(onGroupsChange).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Keep" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onGroupsChange).not.toHaveBeenCalled();
    // Back where the question came from, not lost with the Delete button.
    expect(
      screen.getByRole("button", { name: "Delete Flood notes" }),
    ).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Delete Flood notes" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", {
        name: "Delete",
      }),
    );
    expect(lastWrite()).toEqual([siteVisits()]);
  });

  it("keeps the group when Escape answers the confirmation", () => {
    renderSection();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete Flood notes" }));
    const confirm = screen.getByRole("alertdialog");

    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(confirm).toBeInTheDocument();

    fireEvent.keyDown(confirm, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Delete Flood notes" }),
    ).toHaveFocus();
    expect(onGroupsChange).not.toHaveBeenCalled();
  });

  it("counts several annotations in the plural", () => {
    renderSection({
      groups: [{ ...floodNotes(), items: [line, { ...line, id: "a2" }] }],
    });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete Flood notes" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "its 2 annotations?",
    );
  });
});

describe("default styles", () => {
  it("shows one group's defaults at a time", () => {
    renderSection();
    open();
    const toggle = screen.getByRole("button", {
      name: "Flood notes default styles",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("group", { name: "Flood notes default style settings" }),
    ).toBeInTheDocument();

    openDefaults("Site visits");
    expect(
      screen.queryByRole("group", {
        name: "Flood notes default style settings",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("group", { name: "Site visits default style settings" }),
    ).toBeInTheDocument();
  });

  it("closes a group's defaults on a second click", () => {
    renderSection();
    open();
    const toggle = screen.getByRole("button", {
      name: "Flood notes default styles",
    });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByRole("group", {
        name: "Flood notes default style settings",
      }),
    ).toBeNull();
  });

  // The next group to take the name would otherwise arrive with them open.
  it("forgets a deleted group's defaults were open", () => {
    const { rerender } = renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.click(screen.getByRole("button", { name: "Delete Site visits" }));
    rerender(section(lastWrite()));
    rerender(section([floodNotes(), siteVisits()]));

    expect(
      screen.getByRole("button", { name: "Site visits default styles" }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  // Flood notes holds one arrow; a text-only group holds only text. The
  // rules themselves are tested with defaultFieldsForGroup.
  it("shows only the default styles the group's annotations use", () => {
    renderSection({
      groups: [
        floodNotes(),
        {
          name: "Labels",
          defaults: {},
          items: [
            { id: "a1", kind: "text", coordinates: [0, 0], text: "Gauge" },
          ],
        },
      ],
    });
    open();
    openDefaults("Flood notes");
    let panel = screen.getByRole("group", {
      name: "Flood notes default style settings",
    });
    expect(within(panel).getByText("Lines and arrows")).toBeInTheDocument();
    expect(
      within(panel).getByLabelText("Default Arrowheads"),
    ).toBeInTheDocument();
    expect(within(panel).queryByText("Text")).toBeNull();
    expect(within(panel).queryByLabelText("Default Text Size")).toBeNull();

    openDefaults("Labels");
    panel = screen.getByRole("group", {
      name: "Labels default style settings",
    });
    expect(within(panel).getByText("Text")).toBeInTheDocument();
    expect(
      within(panel).getByLabelText("Default Text Size"),
    ).toBeInTheDocument();
    expect(within(panel).queryByText("Lines and arrows")).toBeNull();
  });

  // The commit lands on the press that moves on, so a section that vanished
  // with it would take that press's target with it.
  it("keeps every section of an empty group once a default is written", () => {
    const { rerender } = renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Text Size"), {
      target: { value: "20" },
    });
    fireEvent.pointerDown(document.body);
    currentGroups = lastWrite();
    expect(currentGroups[1].defaults).toEqual({ textSize: 20 });
    rerender(section(currentGroups));

    const panel = screen.getByRole("group", {
      name: "Site visits default style settings",
    });
    expect(within(panel).getByText("Lines and arrows")).toBeInTheDocument();
    expect(within(panel).getByText("Text")).toBeInTheDocument();
  });

  // What shows is read from the group as saved, not the default being edited:
  // a field being cleared stays until the edit is finished.
  it("keeps a field being cleared until the edit is written", () => {
    const labels = {
      name: "Labels",
      defaults: { lineWidth: 4 },
      items: [{ id: "a1", kind: "text", coordinates: [0, 0], text: "Gauge" }],
    };
    const { rerender } = renderSection({ groups: [labels] });
    open();
    openDefaults("Labels");
    const width = screen.getByLabelText("Default Line Width");
    fireEvent.change(width, { target: { value: "" } });
    expect(screen.getByLabelText("Default Line Width")).toBe(width);
    expect(screen.getByText("Lines and arrows")).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    currentGroups = lastWrite();
    expect(currentGroups[0].defaults).toEqual({});
    rerender(section(currentGroups));
    expect(screen.queryByText("Lines and arrows")).toBeNull();
    expect(screen.getByLabelText("Default Text Size")).toBeInTheDocument();
  });

  it("starts each section of the default styles folded, and opens it on its own", () => {
    renderSection();
    open();
    fireEvent.click(
      screen.getByRole("button", { name: "Site visits default styles" }),
    );
    const lines = screen.getByRole("button", { name: "Lines and arrows" });
    const text = screen.getByRole("button", { name: "Text" });
    expect(lines).toHaveAttribute("aria-expanded", "false");
    expect(text).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Default Text Size")).toBeNull();
    expect(screen.queryByLabelText("Default Line Width")).toBeNull();

    fireEvent.click(text);
    expect(text).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Default Text Size")).toBeInTheDocument();
    expect(screen.queryByLabelText("Default Line Width")).toBeNull();

    // A default still being typed is written as its section folds away.
    fireEvent.change(screen.getByLabelText("Default Text Size"), {
      target: { value: "20" },
    });
    fireEvent.pointerDown(text);
    fireEvent.click(text);
    expect(lastWrite()[1].defaults).toEqual({ textSize: 20 });
    expect(text).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByLabelText("Default Text Size")).toBeNull();

    // Opened stays open in another group's defaults.
    fireEvent.click(lines);
    fireEvent.click(
      screen.getByRole("button", { name: "Flood notes default styles" }),
    );
    expect(
      screen.getByRole("button", { name: "Lines and arrows" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Default Line Width")).toBeInTheDocument();
  });

  // The map shows a default once it is written, so each pick in the color
  // picker is written as it is let go: waiting for the next press would leave
  // the map one pick behind the picker.
  it("writes each pick in a default's color picker as it is let go", () => {
    const { rerender } = renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.click(
      screen.getByLabelText("Default Line Color color popover square"),
    );
    // jsdom leaves the picker 1 x 1: x 0 is white, x 1 the full hue (red).
    const pick = (clientX) => {
      // The picker's drag area has no role or label to find it by; the
      // first is the saturation square.
      const saturation = screen
        .getByRole("tooltip")
        // eslint-disable-next-line testing-library/no-node-access
        .querySelector(".rcp-interactive");
      // As a browser sends them: the press that writes anything pending
      // comes first.
      fireEvent.pointerDown(saturation);
      fireEvent.mouseDown(saturation, { button: 0, clientX, clientY: 0 });
      fireEvent.mouseUp(document, { clientX, clientY: 0 });
    };

    pick(0);
    expect(onGroupsChange).toHaveBeenCalledTimes(1);
    currentGroups = lastWrite();
    expect(currentGroups[1].defaults.lineColor).toMatch(/^#ffffff/i);
    rerender(section(currentGroups));

    pick(1);
    expect(onGroupsChange).toHaveBeenCalledTimes(2);
    expect(lastWrite()[1].defaults.lineColor).toMatch(/^#ff0000/i);
  });

  // A number applies as it is typed, so the map follows; an emptied field
  // waits to be left, so it is not hidden while a new value is typed.
  it("writes a complete hex typed into a default's color picker at once", () => {
    renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.click(
      screen.getByLabelText("Default Line Color color popover square"),
    );
    const hex = within(screen.getByRole("tooltip")).getByRole("textbox", {
      name: "HEX",
    });
    fireEvent.change(hex, { target: { value: "#00a" } });
    expect(onGroupsChange).not.toHaveBeenCalled();
    fireEvent.change(hex, { target: { value: "#00aa00" } });
    expect(onGroupsChange).toHaveBeenCalledTimes(1);
    expect(lastWrite()[1].defaults).toEqual({ lineColor: "#00aa00" });
  });

  it("writes a typed number at once, and an emptied field when it is left", () => {
    const { rerender } = renderSection();
    open();
    openDefaults("Site visits");
    const width = () => screen.getByLabelText("Default Line Width");
    fireEvent.change(width(), { target: { value: "4" } });
    expect(width()).toHaveValue("4");
    expect(onGroupsChange).toHaveBeenCalledTimes(1);
    currentGroups = lastWrite();
    expect(currentGroups).toEqual([
      floodNotes(),
      { ...siteVisits(), defaults: { lineWidth: 4 } },
    ]);
    rerender(section(currentGroups));

    fireEvent.change(width(), { target: { value: "" } });
    expect(onGroupsChange).toHaveBeenCalledTimes(1);
    fireEvent.blur(width());
    expect(onGroupsChange).toHaveBeenCalledTimes(2);
    expect(lastWrite()[1].defaults).toEqual({});
  });

  it("writes a cleared default as removed", () => {
    renderSection({
      groups: [floodNotes(), { ...siteVisits(), defaults: { lineWidth: 4 } }],
    });
    open();
    openDefaults("Site visits");
    const width = screen.getByLabelText("Default Line Width");
    fireEvent.change(width, { target: { value: "" } });
    fireEvent.blur(width);
    expect(lastWrite()).toEqual([floodNotes(), siteVisits()]);
  });

  it("writes a pending default before the next press anywhere", () => {
    renderSection({
      groups: [floodNotes(), { ...siteVisits(), defaults: { lineWidth: 4 } }],
    });
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Line Width"), {
      target: { value: "" },
    });
    expect(onGroupsChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(lastWrite()[1].defaults).toEqual({});
  });

  it("keeps every step of a pending edit, not only the last", () => {
    renderSection({
      groups: [
        floodNotes(),
        { ...siteVisits(), defaults: { lineWidth: 4, textSize: 20 } },
      ],
    });
    open();
    openDefaults("Site visits");
    for (const label of ["Default Line Width", "Default Text Size"]) {
      fireEvent.change(screen.getByLabelText(label), {
        target: { value: "" },
      });
    }
    expect(onGroupsChange).not.toHaveBeenCalled();

    fireEvent.pointerDown(document.body);
    expect(onGroupsChange).toHaveBeenCalledTimes(1);
    expect(lastWrite()[1].defaults).toEqual({});
  });

  it("writes a pending default when focus moves on, as a keyboard exit does", () => {
    renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Line Width"), {
      target: { value: "4" },
    });
    // Tabbing on to the data viewer's Save button, say.
    const save = document.createElement("button");
    document.body.appendChild(save);
    fireEvent.focusIn(save);
    expect(lastWrite()[1].defaults).toEqual({ lineWidth: 4 });
    save.remove();
  });

  it("writes a pending default under the old name before a rename", () => {
    renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Line Width"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Rename Site visits" }));
    fireEvent.change(screen.getByLabelText("New name for Site visits"), {
      target: { value: "Visits" },
    });
    fireEvent.keyDown(screen.getByLabelText("New name for Site visits"), {
      key: "Enter",
    });

    // Applied in order to the groups as they are, both writes land.
    const [draftWrite, renameWrite] = onGroupsChange.mock.calls
      .slice(-2)
      .map(([write]) => write);
    expect(renameWrite(draftWrite(currentGroups))).toEqual([
      floodNotes(),
      { name: "Visits", defaults: { lineWidth: 4 }, items: [] },
    ]);
  });

  it("finishes one group's pending default when another group's is started", () => {
    renderSection({
      groups: [floodNotes(), { ...siteVisits(), defaults: { lineWidth: 4 } }],
    });
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Line Width"), {
      target: { value: "" },
    });
    // Starting on the other group's defaults (without a press or focus move
    // in between, which would have written the first one already).
    openDefaults("Flood notes");
    expect(onGroupsChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Default Line Width"), {
      target: { value: "9" },
    });
    // Starting the second wrote the first, then the typed number itself.
    expect(onGroupsChange).toHaveBeenCalledTimes(2);
    const final = onGroupsChange.mock.calls
      .map(([write]) => write)
      .reduce(resolveFrom, currentGroups);
    expect(final).toEqual([
      { ...floodNotes(), defaults: { lineColor: "#0000ff", lineWidth: 9 } },
      { ...siteVisits(), defaults: {} },
    ]);
  });

  it("writes a choice from a list at once", () => {
    renderSection();
    open();
    openDefaults("Site visits");
    fireEvent.change(screen.getByLabelText("Default Arrowheads"), {
      target: { value: "both" },
    });
    expect(lastWrite()[1].defaults).toEqual({ arrowheads: "both" });

    fireEvent.change(screen.getByLabelText("Default Text Placement"), {
      target: { value: "n" },
    });
    expect(lastWrite()[1].defaults).toEqual({ textAnchor: "n" });
  });

  it("never offers no arrowheads as a default: a line with none is a line", () => {
    renderSection();
    open();
    openDefaults("Site visits");
    const options = within(screen.getByLabelText("Default Arrowheads"))
      .getAllByRole("option")
      .map((option) => option.value);
    expect(options).not.toContain("none");
  });

  it("keeps a renamed group's defaults open", () => {
    const { rerender } = renderSection();
    open();
    openDefaults("Flood notes");
    fireEvent.click(screen.getByRole("button", { name: "Rename Flood notes" }));
    fireEvent.change(screen.getByLabelText("New name for Flood notes"), {
      target: { value: "Gauge notes" },
    });
    fireEvent.keyDown(screen.getByLabelText("New name for Flood notes"), {
      key: "Enter",
    });
    expect(lastWrite()[0].name).toBe("Gauge notes");

    // The owner saves the write and renders the renamed group back.
    currentGroups = lastWrite();
    rerender(section(currentGroups));
    expect(
      screen.getByRole("group", { name: "Gauge notes default style settings" }),
    ).toBeInTheDocument();
  });
});

describe("drawing", () => {
  it("starts a session on the chosen group", () => {
    renderSection();
    open();
    fireEvent.click(
      screen.getByRole("button", { name: "Draw in Flood notes" }),
    );
    expect(onSessionChange).toHaveBeenCalledWith({
      groupName: "Flood notes",
      layerName: "annotation-group:Flood notes",
      title: "Flood notes",
      defaults: { lineColor: "#0000ff" },
      items: [line],
      startItems: [line],
    });
  });

  // A new map has no preview until its basemap is chosen: its groups can be
  // set up meanwhile, but there is no map to draw them on yet.
  it("waits for the preview before offering Draw, and says so", () => {
    renderSection({ canDraw: false });
    open();
    const draw = screen.getByRole("button", { name: "Draw in Flood notes" });
    expect(draw).toBeDisabled();
    expect(draw).toHaveAccessibleDescription(
      "Draw is available once the map preview has loaded.",
    );
    fireEvent.click(draw);
    expect(onSessionChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(lastWrite()).toHaveLength(3);
  });

  it("says nothing about the preview once Draw is offered", () => {
    renderSection();
    open();
    expect(
      screen.getByRole("button", { name: "Draw in Flood notes" }),
    ).toBeEnabled();
    expect(screen.queryByText(/once the map preview has loaded/)).toBeNull();
  });
});
