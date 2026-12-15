import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import useAnnotationEditing from "components/map/useAnnotationEditing";

const floodNotes = { name: "Flood notes", defaults: {}, items: [] };
const gaugeNotes = { name: "Gauge notes", defaults: {}, items: [] };

// The data viewer's side: its settings state, and the hook working on it.
const useViewer = ({ initialSettings, offered, canDraw }) => {
  const [settings, setSettings] = useState(initialSettings);
  const control = useAnnotationEditing({
    settings,
    setSettings,
    offered,
    canDraw,
  });
  return { settings, control };
};

const renderViewer = ({
  initialSettings = { refreshRate: 0, annotations: [floodNotes] },
  offered = true,
  canDraw = true,
} = {}) =>
  renderHook((props) => useViewer(props), {
    initialProps: { initialSettings, offered, canDraw },
  });

describe("when a map's annotations are edited here", () => {
  it("offers the groups in the settings being edited, with no session", () => {
    const { result } = renderViewer();
    expect(result.current.control.groups).toEqual([floodNotes]);
    expect(result.current.control.session).toBeNull();
    expect(result.current.control.canDraw).toBe(true);
  });

  // A new map has no preview until its basemap is chosen: its groups can be
  // set up meanwhile, but not drawn.
  it("offers the groups before the preview can be drawn on", () => {
    const { result } = renderViewer({ canDraw: false });
    expect(result.current.control.groups).toEqual([floodNotes]);
    expect(result.current.control.canDraw).toBe(false);
  });

  it("is null for anything but a map outside a popup layout", () => {
    const { result } = renderViewer({ offered: false });
    expect(result.current.control).toBeNull();
  });

  it("offers an empty list for settings with no groups", () => {
    const { result } = renderViewer({ initialSettings: { refreshRate: 0 } });
    expect(result.current.control.groups).toEqual([]);
  });
});

describe("writing groups", () => {
  it("changes only the groups in the settings", () => {
    const { result } = renderViewer();
    act(() => result.current.control.onGroupsChange(() => [gaugeNotes]));
    expect(result.current.settings).toEqual({
      refreshRate: 0,
      annotations: [gaugeNotes],
    });
    expect(result.current.control.groups).toEqual([gaugeNotes]);
  });

  it("applies each updater to the groups as they are when it lands", () => {
    const { result } = renderViewer();
    const { onGroupsChange } = result.current.control;
    // Two writes in one tick, as one key press can make: both count.
    act(() => {
      onGroupsChange((groups) => [...groups, gaugeNotes]);
      onGroupsChange((groups) => groups.map((group) => group.name));
    });
    expect(result.current.settings.annotations).toEqual([
      "Flood notes",
      "Gauge notes",
    ]);
  });

  it("removes the setting when the last group goes", () => {
    const { result } = renderViewer();
    act(() => result.current.control.onGroupsChange(() => []));
    expect(result.current.settings).toEqual({ refreshRate: 0 });
  });
});

describe("the drawing session", () => {
  const session = {
    groupName: "Flood notes",
    layerName: "annotation-group:Flood notes",
    items: [],
  };

  it("is held until it ends", () => {
    const { result } = renderViewer();
    act(() => result.current.control.onSessionChange(session));
    expect(result.current.control.session).toBe(session);
    act(() => result.current.control.onSessionChange(null));
    expect(result.current.control.session).toBeNull();
  });

  it("does not start while the preview cannot be drawn on", () => {
    const { result } = renderViewer({ canDraw: false });
    act(() => result.current.control.onSessionChange(session));
    expect(result.current.control.session).toBeNull();
  });

  it("ends when the map stops being offered, keeping what it wrote", () => {
    const { result, rerender } = renderViewer();
    act(() => {
      result.current.control.onSessionChange(session);
      result.current.control.onGroupsChange(() => [gaugeNotes]);
    });

    // Another visualization type picked, then the map again.
    rerender({ offered: false, canDraw: true });
    rerender({ offered: true, canDraw: true });

    expect(result.current.control.session).toBeNull();
    expect(result.current.control.groups).toEqual([gaugeNotes]);
  });

  it("ends when the preview can no longer be drawn on, keeping what it wrote", () => {
    const { result, rerender } = renderViewer();
    act(() => {
      result.current.control.onSessionChange(session);
      result.current.control.onGroupsChange(() => [gaugeNotes]);
    });

    // The preview reloading, as when its basemap is cleared.
    rerender({ offered: true, canDraw: false });
    expect(result.current.control.session).toBeNull();
    expect(result.current.control.canDraw).toBe(false);
    rerender({ offered: true, canDraw: true });

    expect(result.current.control.session).toBeNull();
    expect(result.current.control.groups).toEqual([gaugeNotes]);
  });
});
