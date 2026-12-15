import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import useAnnotationEditing from "components/map/useAnnotationEditing";

const floodNotes = { name: "Flood notes", defaults: {}, items: [] };
const gaugeNotes = { name: "Gauge notes", defaults: {}, items: [] };

// The data viewer's side: its settings state, and the hook working on it.
const useViewer = ({ initialSettings, offered }) => {
  const [settings, setSettings] = useState(initialSettings);
  const control = useAnnotationEditing({ settings, setSettings, offered });
  return { settings, control };
};

const renderViewer = ({
  initialSettings = { refreshRate: 0, annotations: [floodNotes] },
  offered = true,
} = {}) =>
  renderHook((props) => useViewer(props), {
    initialProps: { initialSettings, offered },
  });

describe("when the button is offered", () => {
  it("offers the groups in the settings being edited, with no session", () => {
    const { result } = renderViewer();
    expect(result.current.control.groups).toEqual([floodNotes]);
    expect(result.current.control.session).toBeNull();
  });

  it("is not offered when the preview cannot be annotated", () => {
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

  it("ends when the button stops being offered, keeping what it wrote", () => {
    const { result, rerender } = renderViewer();
    act(() => {
      result.current.control.onSessionChange(session);
      result.current.control.onGroupsChange(() => [gaugeNotes]);
    });

    // Another visualization type picked, then the map again.
    rerender({ offered: false });
    rerender({ offered: true });

    expect(result.current.control.session).toBeNull();
    expect(result.current.control.groups).toEqual([gaugeNotes]);
  });
});
