import { render, screen, fireEvent } from "@testing-library/react";
import AnnotationDrawingSession from "components/map/AnnotationDrawingSession";

// The editor is exercised in AnnotationEditor.test.js. Here it stands in with
// buttons for its three callbacks, so the hand-off can be driven directly.
const editorProps = { current: null };
jest.mock("components/map/AnnotationEditor", () => {
  /* eslint-disable react/prop-types -- a test stand-in, not a component. */
  const MockEditor = (props) => {
    editorProps.current = props;
    return (
      <div data-testid="annotation-editor">
        <button type="button" onClick={() => props.onChange(["changed"])}>
          report change
        </button>
        <button type="button" onClick={() => props.onDone(["final"])}>
          done
        </button>
        <button type="button" onClick={() => props.onCancel()}>
          cancel
        </button>
      </div>
    );
  };
  /* eslint-enable react/prop-types */
  return MockEditor;
});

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

const session = {
  groupName: "Flood notes",
  layerName: "annotation-group:Flood notes",
  title: "Flood notes",
  defaults: {},
  items: [line],
  startItems: [line],
};

let onGroupsChange;
let onSessionChange;
// The groups as they are when a write lands, which its updater is applied to.
let currentGroups;
const lastWrite = () => onGroupsChange.mock.calls.at(-1)[0](currentGroups);

const renderSession = ({ groups = [floodNotes(), siteVisits()] } = {}) => {
  currentGroups = groups;
  return render(
    <AnnotationDrawingSession
      visualizationRef={{ current: null }}
      session={session}
      onGroupsChange={onGroupsChange}
      onSessionChange={onSessionChange}
    />,
  );
};

beforeEach(() => {
  onGroupsChange = jest.fn();
  onSessionChange = jest.fn();
  editorProps.current = null;
});

it("hands the open session to the editor", () => {
  renderSession();
  expect(screen.getByTestId("annotation-editor")).toBeInTheDocument();
  expect(editorProps.current.session).toBe(session);
});

it("writes each reported change into the group being edited", () => {
  renderSession();
  fireEvent.click(screen.getByRole("button", { name: "report change" }));
  expect(lastWrite()).toEqual([
    { ...floodNotes(), items: ["changed"] },
    siteVisits(),
  ]);
  expect(onSessionChange).not.toHaveBeenCalled();
});

it("writes the final items and ends the session on Done", () => {
  renderSession();
  fireEvent.click(screen.getByRole("button", { name: "done" }));
  expect(lastWrite()[0].items).toEqual(["final"]);
  expect(onSessionChange).toHaveBeenCalledWith(null);
});

it("puts the group back as the session found it on Cancel", () => {
  renderSession({
    groups: [{ ...floodNotes(), items: ["drawn since"] }, siteVisits()],
  });
  fireEvent.click(screen.getByRole("button", { name: "cancel" }));
  expect(lastWrite()).toEqual([floodNotes(), siteVisits()]);
  expect(onSessionChange).toHaveBeenCalledWith(null);
});
