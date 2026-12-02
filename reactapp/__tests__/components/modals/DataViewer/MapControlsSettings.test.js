import { useState } from "react";
import PropTypes from "prop-types";
import { render, screen, within } from "@testing-library/react";
import selectEvent from "react-select-event";
import MapControlsSettings from "components/modals/DataViewer/MapControlsSettings";

// Holds the settings as the DataViewer does, and shows what would be saved.
const Harness = ({ initialSettings, pluginDefaults, layerControl }) => {
  const [settings, setSettings] = useState(initialSettings);
  return (
    <>
      <MapControlsSettings
        mapControls={settings.mapControls}
        pluginDefaults={pluginDefaults}
        layerControl={layerControl}
        setSettings={setSettings}
      />
      <p data-testid="settings">{JSON.stringify(settings)}</p>
    </>
  );
};

Harness.propTypes = {
  initialSettings: PropTypes.object,
  pluginDefaults: PropTypes.object,
  layerControl: PropTypes.bool,
};

const renderSettings = ({
  initialSettings = {},
  pluginDefaults,
  layerControl,
} = {}) =>
  render(
    <Harness
      initialSettings={initialSettings}
      pluginDefaults={pluginDefaults}
      layerControl={layerControl}
    />,
  );

const saved = () => JSON.parse(screen.getByTestId("settings").textContent);
const select = (name) =>
  within(screen.getByLabelText("Map Controls Settings")).getByLabelText(name);

test("each control shows where it sits now", () => {
  renderSettings({
    initialSettings: { mapControls: { legend: "top-left" } },
    pluginDefaults: { legend: "top-right", layers: "bottom-left" },
    layerControl: false,
  });
  // The legend from the metadata, the layers list from the plugin.
  expect(screen.getByText("Top left")).toBeInTheDocument();
  expect(screen.getByText("Bottom left")).toBeInTheDocument();
});

test.each([
  [true, "Bottom right"],
  [false, "Hidden"],
])(
  "with nothing saved, legacy layerControl %s shows the layers list as %s",
  (layerControl, label) => {
    renderSettings({ layerControl });
    // The legend shows Bottom left, so either label can only be the layers'.
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("Bottom left")).toBeInTheDocument();
  },
);

test("the menu opens outside the settings pane, so the pane cannot clip it", async () => {
  renderSettings({ layerControl: true });
  selectEvent.openMenu(select("legend"));
  const hidden = await screen.findByRole("option", { name: "Hidden" });
  expect(screen.getByLabelText("Map Controls Settings")).not.toContainElement(
    hidden,
  );
  expect(document.body).toContainElement(hidden);
});

test("a choice that differs from the default is saved", async () => {
  renderSettings({ initialSettings: { refreshRate: 5 }, layerControl: true });
  await selectEvent.select(select("legend"), ["Top right"], {
    // The menu opens on the page body, outside the pane.
    container: document.body,
  });
  expect(saved()).toStrictEqual({
    refreshRate: 5,
    mapControls: { legend: "top-right" },
  });
});

test("choosing the default removes the entry, and an empty mapControls", async () => {
  renderSettings({
    initialSettings: { refreshRate: 5, mapControls: { layers: "top-left" } },
    pluginDefaults: { layers: "top-right" },
  });
  await selectEvent.select(select("layers"), ["Top right"], {
    // The menu opens on the page body, outside the pane.
    container: document.body,
  });
  // The plugin's own placement: nothing to save, so the map keeps following
  // the plugin.
  expect(saved()).toStrictEqual({ refreshRate: 5 });
});

test("other saved entries, known or not, survive a change", async () => {
  renderSettings({
    initialSettings: {
      mapControls: { legend: "top-left", annotations: "bottom-left" },
    },
    layerControl: true,
  });
  await selectEvent.select(select("layers"), ["Hidden"], {
    // The menu opens on the page body, outside the pane.
    container: document.body,
  });
  expect(saved()).toStrictEqual({
    mapControls: {
      legend: "top-left",
      annotations: "bottom-left",
      layers: "hidden",
    },
  });
});

test("a malformed saved value is replaced, not merged", async () => {
  // The metadata is hand-editable JSON; the prop type rightly warns about a
  // string, and the component must still cope.
  const consoleError = jest
    .spyOn(console, "error")
    .mockImplementation(() => {});
  renderSettings({
    initialSettings: { mapControls: "top-left" },
    layerControl: true,
  });
  await selectEvent.select(select("legend"), ["Hidden"], {
    // The menu opens on the page body, outside the pane.
    container: document.body,
  });
  expect(saved()).toStrictEqual({ mapControls: { legend: "hidden" } });
  expect(
    consoleError.mock.calls.some((args) =>
      args.join(" ").includes("Invalid prop `mapControls` of type `string`"),
    ),
  ).toBe(true);
  consoleError.mockRestore();
});
