import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { act, useContext, useMemo, useState } from "react";
import PropTypes from "prop-types";
import userEvent from "@testing-library/user-event";
import { addDays } from "date-fns";
import {
  mockedApiImageBase,
  mockedCardBase,
  mockedCardData,
  mockedCustomImageBase,
  mockedPlotBase,
  mockedPlotData,
  mockedTableBase,
  mockedTableData,
  mockedTextBase,
  mockedCustomData,
  mockedTextVariable,
  mockedDateHourVariable,
  mockedUnknownBase,
  userDashboard,
  mockedMapBase,
  mockedLiveChatBase,
  mockedDashboards,
} from "__tests__/utilities/constants";
import BaseVisualization, {
  Visualization,
} from "components/visualizations/Base";
import createLoadedComponent, {
  InputVariablePComponent,
} from "__tests__/utilities/customRender";
import { Map } from "ol";
import * as utilities from "components/visualizations/utilities";
import { server } from "__tests__/utilities/server";
import { rest } from "msw";
import {
  GridItemContext,
  AppContext,
  EditingContext,
  LayoutContext,
  VariableInputsContext,
} from "components/contexts/Contexts";
import { WebsocketContext } from "components/contexts/WebSocketContext";
import appAPI from "services/api/app";
import * as runtimeLayerFetcher from "components/visualizations/runtimeLayerFetcher";
import * as layerExtent from "components/map/layerExtent";
import * as mapUtilities from "components/map/utilities";
import PopupModalChrome from "components/modals/PopupModal/PopupModalChrome";

jest.mock("components/visualizations/ModuleLoader", () => {
  const MockModuleLoader = () => <div>ModuleLoader Mock</div>;
  MockModuleLoader.displayName = "ModuleLoader"; // Set the display name to resolve the linting warning
  return MockModuleLoader;
});

// Mock date-fns functions to work with our mocked Date
jest.mock("date-fns", () => {
  const originalDateFns = jest.requireActual("date-fns");
  const mockBaseDate = new Date("2025-01-15T12:00:00-06:00");

  return {
    ...originalDateFns,
    addDays: (date, days) => {
      // If date is mockBaseDate, use it directly, otherwise use original logic
      const baseDate = date instanceof Date ? date : mockBaseDate;
      const result = new Date(baseDate);
      result.setDate(result.getDate() + days);
      return result;
    },
    format: (date, formatStr) => {
      const dateToFormat = date instanceof Date ? date : mockBaseDate;

      if (formatStr === "MM/dd/yyyy h:mm a") {
        const month = String(dateToFormat.getMonth() + 1).padStart(2, "0");
        const day = String(dateToFormat.getDate()).padStart(2, "0");
        const year = dateToFormat.getFullYear();
        let hours = dateToFormat.getHours();
        const minutes = String(dateToFormat.getMinutes()).padStart(2, "0");
        const ampm = hours >= 12 ? "PM" : "AM";
        hours = hours % 12;
        hours = hours ? hours : 12; // the hour '0' should be '12'
        return `${month}/${day}/${year} ${hours}:${minutes} ${ampm}`;
      } else if (formatStr === "yyyy-MM-dd'T'HH:mm:ss'-06:00'") {
        const year = dateToFormat.getFullYear();
        const month = String(dateToFormat.getMonth() + 1).padStart(2, "0");
        const day = String(dateToFormat.getDate()).padStart(2, "0");
        const hours = String(dateToFormat.getHours()).padStart(2, "0");
        const minutes = String(dateToFormat.getMinutes()).padStart(2, "0");
        const seconds = String(dateToFormat.getSeconds()).padStart(2, "0");
        return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}-06:00`;
      }
      return originalDateFns.format(dateToFormat, formatStr);
    },
  };
});

const { ResizeObserver } = window;

beforeEach(() => {
  // Reset the module-level image-viz cache so a cached image result from one
  // test doesn't short-circuit another test that reuses the same source+args
  // to return a different viz type (all the "plugin_source" fixtures share a
  // cache key).
  utilities.clearImageVizCache();
  delete window.ResizeObserver;
  window.ResizeObserver = jest.fn().mockImplementation(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  }));
});

afterEach(() => {
  window.ResizeObserver = ResizeObserver;
  jest.restoreAllMocks();
});

function expectLastGetVisualizationCallDate(spy, expectedDateString) {
  const lastCall = spy.mock.calls.at(-1)[0];
  const actualDate = new Date(lastCall.itemData.args.plugin_arg);
  expect(actualDate.getTime()).toBe(new Date(expectedDateString).getTime());
}

it("Initializes a Base Item with an empty div", async () => {
  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: "",
            gridItemArgsString: "{}",
            gridItemMetadataString: "{}",
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  expect(await screen.findByTestId("Source_Unknown")).toBeInTheDocument();
});

it("Initializes a Base Item with an empty div and updates it with an image and progress message", async () => {
  // Set REDIS_WS_URL so WebSocket logic is used
  process.env.REDIS_WS_URL = "ws://localhost:1234";
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(500),
          ctx.status(200),
          ctx.json({
            success: true,
            data: "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
            viz_type: "image",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedApiImageBase.source,
            gridItemArgsString: mockedApiImageBase.args_string,
            gridItemMetadataString: mockedApiImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  await waitFor(() => {
    expect(global.__wsInstances[0]).toBeDefined();
  });
  const wsInstance = global.__wsInstances[0];
  wsInstance.send({
    requestId: "12345678",
    message: "Progress Bar Testing...",
  });

  const progressMessage = await screen.findByText("Progress Bar Testing...");
  expect(progressMessage).toBeInTheDocument();

  wsInstance.send({
    requestId: "12345678",
    message: "Progress Bar Testing With Percent...",
    percentageComplete: 50,
  });

  const progressMessage2 = await screen.findByText(
    "Progress Bar Testing With Percent...",
  );
  expect(progressMessage2).toBeInTheDocument();
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  expect(screen.getByText("50%")).toBeInTheDocument();

  const image = await screen.findByAltText(mockedApiImageBase.source);
  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );
});

it("Creates an Base Item with a Custom Image but does not load", async () => {
  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedCustomImageBase.source,
            gridItemArgsString: mockedCustomImageBase.args_string,
            gridItemMetadataString: mockedCustomImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: false,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  expect(screen.queryByAltText("custom_image")).not.toBeInTheDocument();
});

it("Creates an Base Item with a Custom Image", async () => {
  const { rerender } = render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedCustomImageBase.source,
            gridItemArgsString: mockedCustomImageBase.args_string,
            gridItemMetadataString: mockedCustomImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const image = await screen.findByAltText("custom_image");
  expect(image.src).toBe("https://www.aquaveo.com/images/aquaveo_logo.svg");

  mockedCustomImageBase.args_string = JSON.stringify({
    // eslint-disable-next-line
    image_source: "${test_variable}",
  });

  rerender(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedCustomImageBase.source,
            gridItemArgsString: mockedCustomImageBase.args_string,
            gridItemMetadataString: mockedCustomImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  expect(
    await screen.findByText("test_variable variable is empty"),
  ).toBeInTheDocument();

  mockedCustomImageBase.metadata_string = JSON.stringify({
    refreshRate: 0,
    customMessaging: { test_variable: "missing variable" },
  });

  rerender(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedCustomImageBase.source,
            gridItemArgsString: mockedCustomImageBase.args_string,
            gridItemMetadataString: mockedCustomImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  expect(await screen.findByText("missing variable")).toBeInTheDocument();
});

it("Creates an Base Item with a Text Box", async () => {
  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedTextBase.source,
            gridItemArgsString: mockedTextBase.args_string,
            gridItemMetadataString: mockedTextBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const text = await screen.findByText("Custom Text");
  expect(text).toBeInTheDocument();
});

it("Creates an Base Item with a Map", async () => {
  jest.spyOn(Map.prototype, "renderSync").mockImplementation(() => {});

  render(
    createLoadedComponent({
      children: (
        <div>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedMapBase.source,
              gridItemArgsString: mockedMapBase.args_string,
              gridItemMetadataString: mockedMapBase.metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </div>
      ),
    }),
  );

  const mapDiv = await screen.findByLabelText("Map Div");
  expect(mapDiv).toBeInTheDocument();
  expect(mapDiv).toHaveStyle("width: 100%");

  expect(await screen.findByLabelText("Map Legend")).toBeInTheDocument();
  expect(
    await screen.findByLabelText("Show Layers Control"),
  ).toBeInTheDocument();
});

it("Passes a Map's saved Map Selection setting through to the map", async () => {
  jest.spyOn(Map.prototype, "renderSync").mockImplementation(() => {});
  const argsString = JSON.stringify({
    ...JSON.parse(mockedMapBase.args_string),
    mapSelection: { selectedFeature: { legend: true } },
  });

  render(
    createLoadedComponent({
      children: (
        <div>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedMapBase.source,
              gridItemArgsString: argsString,
              gridItemMetadataString: mockedMapBase.metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </div>
      ),
    }),
  );

  fireEvent.click(await screen.findByLabelText("Show Legend Control"));
  // The layer's own entry, then the setting's.
  expect(await screen.findByText("Some Title")).toBeInTheDocument();
  expect(await screen.findByText("Selected feature")).toBeInTheDocument();
  expect(screen.queryByText("Clicked location")).not.toBeInTheDocument();
});

it("Creates an Base Item with a Live Chat", async () => {
  const date = Date.now();
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: {
              chatHistory: [
                {
                  message: "Hello world!",
                  author: "alice",
                  sender: "Alice",
                  timestamp: date,
                  messageId: "msg-1",
                  edited: false,
                },
              ],
              requestId: "some-request-id",
            },
            viz_type: "Live Chat",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <div>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedLiveChatBase.source,
              gridItemArgsString: mockedLiveChatBase.args_string,
              gridItemMetadataString: mockedLiveChatBase.metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </div>
      ),
    }),
  );

  expect(await screen.findByText("Hello world!")).toBeInTheDocument();
  expect(await screen.findByText("Alice")).toBeInTheDocument();
  // The chat waits to be joined before it takes a message
  expect(screen.getByPlaceholderText("Connecting...")).toBeDisabled();
});

it("Creates an Base Item with a variable input text box", async () => {
  const dashboard = JSON.parse(JSON.stringify(userDashboard));
  dashboard.tabs[0].gridItems = [mockedTextVariable];
  const user = userEvent.setup();

  render(
    createLoadedComponent({
      children: (
        <>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedTextVariable.source,
              gridItemArgsString: mockedTextVariable.args_string,
              gridItemMetadataString: mockedTextVariable.metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
          <InputVariablePComponent />
        </>
      ),
      options: { dashboards: { dashboards: [dashboard] } },
    }),
  );

  expect(await screen.findByText("Test Variable")).toBeInTheDocument();

  const variableInput = await screen.findByRole("textbox");
  expect(variableInput).toBeInTheDocument();
  await user.type(variableInput, "Hello World");

  expect(variableInput).toHaveValue("Hello World");
  expect(await screen.findByTestId("input-variables")).toHaveTextContent(
    JSON.stringify({ "Test Variable": "" }),
  );

  const refreshButton = screen.getByRole("button");
  expect(refreshButton).toBeInTheDocument();
  await user.click(refreshButton);

  expect(await screen.findByTestId("input-variables")).toHaveTextContent(
    JSON.stringify({ "Test Variable": "Hello World" }),
  );
});

it("Creates an Base Item with an image obtained from the api, 1 min refresh rate", async () => {
  jest.useFakeTimers();
  jest.spyOn(utilities, "getVisualization");
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
            viz_type: "image",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const apiImageBase = JSON.parse(JSON.stringify(mockedApiImageBase));
  apiImageBase.metadata_string = JSON.stringify({
    refreshRate: 1,
  });

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: apiImageBase.source,
            gridItemArgsString: apiImageBase.args_string,
            gridItemMetadataString: apiImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  act(() => {
    jest.runOnlyPendingTimers();
  });

  const image = await screen.findByAltText(mockedApiImageBase.source);
  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );
  expect(utilities.getVisualization).toHaveBeenCalledTimes(2);

  // go past refresh rate so getVisualization is called again
  act(() => {
    jest.advanceTimersByTime(90000);
  });

  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );
  expect(utilities.getVisualization).toHaveBeenCalledTimes(3);

  jest.useRealTimers();
});

it("Creates an Base Item with an image obtained from the api, half-minute refresh rate", async () => {
  jest.useFakeTimers();
  jest.spyOn(utilities, "getVisualization");
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
            viz_type: "image",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const apiImageBase = JSON.parse(JSON.stringify(mockedApiImageBase));
  apiImageBase.metadata_string = JSON.stringify({
    refreshRate: 0.5,
  });

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: apiImageBase.source,
            gridItemArgsString: apiImageBase.args_string,
            gridItemMetadataString: apiImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  act(() => {
    jest.runOnlyPendingTimers();
  });
  const image = await screen.findByAltText(mockedApiImageBase.source);
  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );

  // Every 30 seconds after the first load: none yet at 29, one by 31, the
  // next by 61. Counted from the loads so far, which this test does not pin.
  const loads = () => utilities.getVisualization.mock.calls.length;
  const loaded = loads();
  act(() => {
    jest.advanceTimersByTime(29000);
  });
  expect(loads()).toBe(loaded);
  act(() => {
    jest.advanceTimersByTime(2000);
  });
  expect(loads()).toBe(loaded + 1);
  act(() => {
    jest.advanceTimersByTime(30000);
  });
  expect(loads()).toBe(loaded + 2);

  jest.useRealTimers();
});

it("Creates an Base Item with an image obtained from the api, no refresh when editing", async () => {
  jest.useFakeTimers();
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
            viz_type: "image",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  const apiImageBase = JSON.parse(JSON.stringify(mockedApiImageBase));
  apiImageBase.metadata_string = JSON.stringify({
    refreshRate: 1,
  });

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: apiImageBase.source,
            gridItemArgsString: apiImageBase.args_string,
            gridItemMetadataString: apiImageBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
      options: { inEditing: true },
    }),
  );

  const image = await screen.findByAltText(mockedApiImageBase.source);
  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );

  // for refresh rate of 1 minute, doesnt update after 50 seconds
  act(() => {
    jest.advanceTimersByTime(50000);
  });
  expect(screen.queryByTestId("Loading...")).not.toBeInTheDocument();

  // for refresh rate of 1 minute, updates after 10 more seconds
  act(() => {
    jest.advanceTimersByTime(10000);
  });
  expect(screen.queryByTestId("Loading...")).not.toBeInTheDocument();

  jest.useRealTimers();
});

it("Creates an Base Item with a plot obtained from the api", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: mockedPlotData,
            viz_type: "plotly",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedPlotBase.source,
            gridItemArgsString: mockedPlotBase.args_string,
            gridItemMetadataString: mockedPlotBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  const plot = await screen.findByText("bar chart example");
  expect(plot).toBeInTheDocument();
});

it("Creates an Base Item with a custom module obtained from the api", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: mockedCustomData,
            viz_type: "custom",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedTableBase.source,
            gridItemArgsString: mockedTableBase.args_string,
            gridItemMetadataString: mockedTableBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  const customModule = await screen.findByText("ModuleLoader Mock");
  expect(customModule).toBeInTheDocument();
});

it("Creates an Base Item with a table obtained from the api", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: mockedTableData,
            viz_type: "table",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedTableBase.source,
            gridItemArgsString: mockedTableBase.args_string,
            gridItemMetadataString: mockedTableBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  const table = await screen.findByText("User Information");
  expect(table).toBeInTheDocument();
});

it("Creates an Base Item with a card obtained from the api", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: mockedCardData,
            viz_type: "card",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedCardBase.source,
            gridItemArgsString: mockedCardBase.args_string,
            gridItemMetadataString: mockedCardBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  const card = await screen.findByText("Company Statistics");
  expect(card).toBeInTheDocument();
});

it("Gives the user an error message if an unknown viz type is obtained from the api", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            data: {},
            viz_type: "random_viz_type",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedUnknownBase.source,
            gridItemArgsString: mockedUnknownBase.args_string,
            gridItemMetadataString: mockedUnknownBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
      options: {
        visualizations: [
          {
            label: "Visualization Group",
            options: [
              {
                source: "unknown_api",
                value: "plugin_value",
                label: "plugin_label",
                args: { plugin_arg: "text" },
                type: "some type",
                tags: ["test", "plugin"],
                description: "some description",
              },
            ],
          },
        ],
      },
    }),
  );

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  const message = await screen.findByText(
    "random_viz_type visualizations still need to be configured",
  );
  expect(message).toBeInTheDocument();
});

it("Gives the user an error message if the api couldn't retrieve data", async () => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({
            success: false,
            data: {},
            viz_type: "",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedUnknownBase.source,
            gridItemArgsString: mockedUnknownBase.args_string,
            gridItemMetadataString: mockedUnknownBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
      options: {
        visualizations: [
          {
            label: "Visualization Group",
            options: [
              {
                source: "unknown_api",
                value: "plugin_value",
                label: "plugin_label",
                args: { plugin_arg: "text" },
                type: "some type",
                tags: ["test", "plugin"],
                description: "some description",
              },
            ],
          },
        ],
      },
    }),
  );

  const message = await screen.findByText("Failed to retrieve data");
  expect(message).toBeInTheDocument();
});

// Before, a data request answered with an HTTP error that was not the
// server's own refusal rejected, and the tile stayed on its loader.
it.each([
  [
    "a CSRF failure page",
    403,
    "<h1>Forbidden (403)</h1><p>CSRF verification failed.</p>",
  ],
  ["a gateway's 502", 502, "<h1>502 Bad Gateway</h1>"],
])("%s shows the tile's error message", async (_, status, page) => {
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) =>
        res(
          ctx.status(status),
          ctx.set("Content-Type", "text/html"),
          ctx.body(page),
        ),
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: mockedUnknownBase.source,
            gridItemArgsString: mockedUnknownBase.args_string,
            gridItemMetadataString: mockedUnknownBase.metadata_string,
            gridItemUUID: "12345678",
            shouldLoad: true,
          }}
        >
          <BaseVisualization />
        </GridItemContext.Provider>
      ),
      options: {
        visualizations: [
          {
            label: "Visualization Group",
            options: [
              {
                source: "unknown_api",
                value: "plugin_value",
                label: "plugin_label",
                args: { plugin_arg: "text" },
                type: "some type",
                tags: ["test", "plugin"],
                description: "some description",
              },
            ],
          },
        ],
      },
    }),
  );

  expect(
    await screen.findByText("Failed to retrieve data"),
  ).toBeInTheDocument();
  expect(screen.queryByTestId("Loading...")).not.toBeInTheDocument();
});

it("Base - update text variable input", async () => {
  const user = userEvent.setup();
  const apiImageBase = JSON.parse(JSON.stringify(mockedApiImageBase));
  apiImageBase.args_string = JSON.stringify({
    // eslint-disable-next-line
    url: "${Test Variable}",
  });
  const textVariable = JSON.parse(JSON.stringify(mockedTextVariable));
  textVariable.args_string = JSON.stringify({
    initial_value: "https://www.aquaveo.com/images/aquaveo_logo.svg",
    variable_name: "Test Variable",
    variable_options_source: "text",
  });

  const mockedDashboard = {
    id: 1,
    name: "editable",
    label: "test_label",
    notes: "test_notes",
    editable: true,
    publicDashboard: false,
    tabs: [
      {
        id: "1",
        name: "Tab 1",
        gridItems: [textVariable, apiImageBase],
      },
    ],
  };
  const dashboards = { dashboards: [mockedDashboard] };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            // eslint-disable-next-line
            data: "${Test Variable}",
            viz_type: "image",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[0].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[0].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[0].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[1].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[1].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[1].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </>
      ),
      options: { dashboards, initialDashboard: mockedDashboard },
    }),
  );

  let image = await screen.findByAltText(mockedApiImageBase.source);
  await waitFor(async () => {
    expect(image.src).toBe("https://www.aquaveo.com/images/aquaveo_logo.svg");
  });

  const variableInput = await screen.findByLabelText("undefined Input");
  expect(variableInput).toBeInTheDocument();
  fireEvent.change(variableInput, {
    target: {
      value:
        "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
    },
  });
  const refreshButton = screen.getByRole("button");
  expect(refreshButton).toBeInTheDocument();
  await user.click(refreshButton);

  const spinner = await screen.findByTestId("Loading...");
  expect(spinner).toBeInTheDocument();

  image = await screen.findByAltText(mockedApiImageBase.source);
  expect(image.src).toBe(
    "https://www.cnrfc.noaa.gov/images/ensembles/PLBC1.ens_accum10day.png",
  );
});

it("Base - update date variable input", async () => {
  // Mock Date constructor to return a fixed date when called without arguments
  const mockDate = new Date("2025-01-15T12:00:00-06:00");
  const originalDate = global.Date;

  // Mock Date constructor
  global.Date = class extends originalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(mockDate.getTime());
        return;
      }
      super(...args);
    }

    static now = jest.fn(() => mockDate.getTime());
    static UTC = originalDate.UTC;
    static parse = originalDate.parse;
  };

  const spyGetVisualization = jest.spyOn(utilities, "getVisualization");

  const dateDependentGridItem = {
    i: "1",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "plugin_source",
    args_string: JSON.stringify({
      // eslint-disable-next-line
      plugin_arg: "${Test Variable}",
    }),
    metadata_string: JSON.stringify({
      refreshRate: 0,
    }),
  };
  const dateHourVariable = JSON.parse(JSON.stringify(mockedDateHourVariable));
  const initialDate = "01/01/2025 12:00 AM";
  dateHourVariable.args_string = JSON.stringify({
    initial_value: initialDate,
    variable_name: "Test Variable",
    variable_options_source: "date",
  });

  const mockedDashboard = {
    id: 1,
    name: "editable",
    label: "test_label",
    notes: "test_notes",
    editable: true,
    publicDashboard: false,
    tabs: [
      {
        id: "1",
        name: "Tab 1",
        gridItems: [dateHourVariable, dateDependentGridItem],
      },
    ],
  };
  const dashboards = { dashboards: [mockedDashboard] };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            // eslint-disable-next-line
            data: "${Test Variable}",
            viz_type: "text",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[0].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[0].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[0].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[1].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[1].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[1].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </>
      ),
      options: {
        dashboards,
        initialDashboard: mockedDashboard,
        visualizations: [
          {
            label: "Visualization Group",
            options: [
              {
                source: "plugin_source",
                value: "plugin_value",
                label: "plugin_label",
                args: { plugin_arg: "date" },
                type: "plotly",
                tags: ["test", "plugin"],
                description: "some description",
              },
            ],
          },
        ],
      },
    }),
  );

  // check getVisualization call with date
  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          "Test Variable": initialDate,
        },
        vizLoadingIcon: undefined,
      }),
    );
  });

  expectLastGetVisualizationCallDate(spyGetVisualization, initialDate);

  // update the datepicker textbox to a static date
  const input = await screen.findByRole("textbox");
  await userEvent.click(input);

  let expectedDateString = "01/01/2020";
  fireEvent.change(input, {
    target: { value: expectedDateString },
  });
  const refreshButton = screen.getByLabelText("Refresh variable input");
  expect(refreshButton).toBeInTheDocument();

  // Clear previous calls and get initial call count
  spyGetVisualization.mockClear();

  await userEvent.click(refreshButton);

  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          "Test Variable": "01/01/2020 12:00 AM",
        },
        vizLoadingIcon: undefined,
      }),
    );
  });
  expectLastGetVisualizationCallDate(spyGetVisualization, expectedDateString);

  // Verify getVisualization was called after first refresh
  let callCountAfterFirstRefresh = spyGetVisualization.mock.calls.length;
  expect(callCountAfterFirstRefresh).toBeGreaterThan(0);

  // update the datepicker textbox to a relative date
  fireEvent.change(input, {
    target: { value: "now-1D" },
  });

  // Clear previous calls and get initial call count
  spyGetVisualization.mockClear();
  await userEvent.click(refreshButton);

  // Verify getVisualization was called after second refresh
  callCountAfterFirstRefresh = spyGetVisualization.mock.calls.length;
  expect(callCountAfterFirstRefresh).toBeGreaterThan(0);

  expectedDateString = addDays(mockDate, -1);
  let expectedVariableDateString = addDays(mockDate, -1);

  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          // Stored as typed; the plugin still gets the date it names.
          "Test Variable": "now-1D",
        },
        vizLoadingIcon: undefined,
      }),
    );
  });
  expectLastGetVisualizationCallDate(
    spyGetVisualization,
    expectedVariableDateString,
  );

  // Clear calls again to test no additional calls when clicking refresh without value change
  spyGetVisualization.mockClear();

  // Click refresh button again without changing the input value
  await userEvent.click(refreshButton);

  // Wait a bit to ensure any potential async operations complete
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Verify that getVisualization was NOT called again since value didn't change
  expect(spyGetVisualization).not.toHaveBeenCalled();

  // update the datepicker textbox to a new relative date
  fireEvent.change(input, {
    target: { value: "now-2D" },
  });
  await userEvent.click(refreshButton);

  // Verify getVisualization was called after fourth refresh
  callCountAfterFirstRefresh = spyGetVisualization.mock.calls.length;
  expect(callCountAfterFirstRefresh).toBeGreaterThan(0);

  expectedDateString = addDays(mockDate, -2);
  expectedVariableDateString = addDays(mockDate, -2);
  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          // Stored as typed; the plugin still gets the date it names.
          "Test Variable": "now-2D",
        },
        vizLoadingIcon: undefined,
      }),
    );
  });
  expectLastGetVisualizationCallDate(
    spyGetVisualization,
    expectedVariableDateString,
  );

  spyGetVisualization.mockRestore();
  // Restore original Date
  global.Date = originalDate;
});

it("Base - initial relative date variable input", async () => {
  // Mock Date constructor to return a fixed date when called without arguments
  const mockDate = new Date("2025-01-15T12:00:00-06:00");
  const originalDate = global.Date;

  // Mock Date constructor
  global.Date = class extends originalDate {
    constructor(...args) {
      if (args.length === 0) {
        super(mockDate.getTime());
        return;
      }
      super(...args);
    }

    static now = jest.fn(() => mockDate.getTime());
    static UTC = originalDate.UTC;
    static parse = originalDate.parse;
  };

  const spyGetVisualization = jest.spyOn(utilities, "getVisualization");

  const dateDependentGridItem = {
    i: "1",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "plugin_source",
    args_string: JSON.stringify({
      // eslint-disable-next-line
      plugin_arg: "${Test Variable}",
    }),
    metadata_string: JSON.stringify({
      refreshRate: 0,
    }),
  };
  const dateHourVariable = JSON.parse(JSON.stringify(mockedDateHourVariable));
  dateHourVariable.args_string = JSON.stringify({
    initial_value: "now",
    variable_name: "Test Variable",
    variable_options_source: "date",
    "variable_options_source.metadata": {
      format: "MM/dd/yyyy h:mm aa",
    },
  });

  const mockedDashboard = {
    id: 1,
    name: "editable",
    label: "test_label",
    notes: "test_notes",
    editable: true,
    publicDashboard: false,
    tabs: [
      {
        id: "1",
        name: "Tab 1",
        gridItems: [dateHourVariable, dateDependentGridItem],
      },
    ],
  };
  const dashboards = { dashboards: [mockedDashboard] };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/visualizations/get/",
      (req, res, ctx) => {
        return res(
          ctx.delay(5),
          ctx.status(200),
          ctx.json({
            success: true,
            // eslint-disable-next-line
            data: "${Test Variable}",
            viz_type: "text",
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[0].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[0].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[0].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
          <GridItemContext.Provider
            value={{
              gridItemSource: mockedDashboard.tabs[0].gridItems[1].source,
              gridItemArgsString:
                mockedDashboard.tabs[0].gridItems[1].args_string,
              gridItemMetadataString:
                mockedDashboard.tabs[0].gridItems[1].metadata_string,
              gridItemUUID: "12345678",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        </>
      ),
      options: {
        dashboards,
        initialDashboard: mockedDashboard,
        visualizations: [
          {
            label: "Visualization Group",
            options: [
              {
                source: "plugin_source",
                value: "plugin_value",
                label: "plugin_label",
                args: { plugin_arg: "date" },
                type: "plotly",
                tags: ["test", "plugin"],
                description: "some description",
              },
            ],
          },
        ],
      },
    }),
  );

  const refreshButton = await screen.findByLabelText("Refresh variable input");
  const input = await screen.findByRole("textbox");

  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          "Test Variable": "now",
        },
        vizLoadingIcon: undefined,
        variableInputDateFormats: {
          "Test Variable": "MM/dd/yyyy h:mm aa",
        },
      }),
    );
  });

  expectLastGetVisualizationCallDate(spyGetVisualization, Date.now());

  // Clear calls again to test no additional calls when clicking refresh without value change
  spyGetVisualization.mockClear();

  // Click refresh button again without changing the input value
  await userEvent.click(refreshButton);

  // Wait a bit to ensure any potential async operations complete
  await new Promise((resolve) => setTimeout(resolve, 100));

  // Verify that getVisualization was NOT called again since value didn't change
  expect(spyGetVisualization).not.toHaveBeenCalled();

  // update the datepicker textbox to a new relative date
  fireEvent.change(input, {
    target: { value: "now-1D" },
  });
  await userEvent.click(refreshButton);

  // Verify getVisualization was called after fourth refresh
  const callCountAfterFirstRefresh = spyGetVisualization.mock.calls.length;
  expect(callCountAfterFirstRefresh).toBeGreaterThan(0);

  const expectedVariableDateString = addDays(mockDate, -1);
  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        // eslint-disable-next-line
        argsString: '{"plugin_arg":"${Test Variable}"}',
        dashboardView: true,
        itemData: {
          args: {
            plugin_arg: expect.any(String),
          },
          requestId: "12345678",
          source: "plugin_source",
        },
        metadataString: '{"refreshRate":0}',
        sourceType: "plotly",
        variableInputValues: {
          // Stored as typed; the plugin still gets the date it names.
          "Test Variable": "now-1D",
        },
        vizLoadingIcon: undefined,
      }),
    );
  });
  expectLastGetVisualizationCallDate(
    spyGetVisualization,
    expectedVariableDateString,
  );

  spyGetVisualization.mockRestore();
  // Restore original Date
  global.Date = originalDate;
});

it("renders ImageSequence when vizType is imageSequence", () => {
  const urls = [
    "https://example.com/img1.gif",
    "https://example.com/img2.gif",
    "https://example.com/img3.gif",
  ];
  render(
    <Visualization
      vizType="imageSequence"
      vizData={{
        urls,
        activeUrl: urls[1],
        alt: "custom_image",
        imageError: "Failed",
      }}
      vizMetadata={{}}
    />,
  );

  // All images should be rendered in the DOM (preloaded)
  const images = screen.getAllByAltText("custom_image");
  expect(images).toHaveLength(3);
  // The active image should be visible
  const activeImg = images.find(
    (img) => img.src === "https://example.com/img2.gif",
  );
  expect(activeImg).toBeTruthy();
});

describe("featurePending Visualization", () => {
  it("source given", () => {
    render(
      <Visualization
        vizType="featurePending"
        vizData={{
          source: "geoglows_forecast_plot",
          pendingTokens: ["feature.comid", "feature.return_period"],
        }}
        vizMetadata={{}}
      />,
    );

    const tile = screen.getByTestId("feature-pending-tile");
    expect(tile).toBeInTheDocument();
    expect(tile).toHaveTextContent(/awaiting feature selection/i);
    expect(tile).toHaveTextContent(/geoglows_forecast_plot/);
    expect(tile).toHaveTextContent(/feature\.comid/);
    expect(tile).toHaveTextContent(/feature\.return_period/);
  });

  it("source missing", () => {
    render(
      <Visualization
        vizType="featurePending"
        vizData={{ pendingTokens: ["feature.x"] }}
        vizMetadata={{}}
      />,
    );

    const tile = screen.getByTestId("feature-pending-tile");
    expect(tile).toBeInTheDocument();
    expect(tile).toHaveTextContent(/awaiting feature selection/i);
    expect(tile).toHaveTextContent(/feature\.x/);
  });

  it("no pending tokens", () => {
    render(
      <Visualization
        vizType="featurePending"
        vizData={{ source: "some_source", pendingTokens: [] }}
        vizMetadata={{}}
      />,
    );

    const tile = screen.getByTestId("feature-pending-tile");
    expect(tile).toBeInTheDocument();
    expect(tile).toHaveTextContent(/awaiting feature selection/i);
    expect(tile).toHaveTextContent(/some_source/);
  });
});

it("ImageSequence fast-path updates activeUrl without calling getVisualization", async () => {
  const spyGetVisualization = jest.spyOn(utilities, "getVisualization");

  const sliderUrls = [
    "https://example.com/frame1.gif",
    "https://example.com/frame2.gif",
    "https://example.com/frame3.gif",
  ];

  // Mock getVisualization to set imageSequence on first call
  spyGetVisualization.mockImplementation(
    ({ setVizType, setVizData, itemData }) => {
      if (itemData.source === "Custom Image") {
        setVizType("imageSequence");
        setVizData({
          urls: sliderUrls,
          activeUrl: itemData.args.image_source,
          alt: "custom_image",
        });
      }
    },
  );

  const argsString = JSON.stringify({
    // eslint-disable-next-line
    image_source: "${Slider}",
  });
  const metadataString = JSON.stringify({ refreshRate: 0 });

  const baseContexts = (variableInputValues) => (
    <AppContext.Provider value={{ visualizations: [] }}>
      <EditingContext.Provider value={{ isEditing: false }}>
        <WebsocketContext.Provider value={{ getMessageForRequest: () => null }}>
          <VariableInputsContext.Provider
            value={{
              variableInputValues,
              variableInputDateFormats: {},
              variableInputSliderMeta: {
                Slider: { values: sliderUrls },
              },
            }}
          >
            <GridItemContext.Provider
              value={{
                gridItemSource: "Custom Image",
                gridItemArgsString: argsString,
                gridItemMetadataString: metadataString,
                gridItemUUID: "img-seq-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </WebsocketContext.Provider>
      </EditingContext.Provider>
    </AppContext.Provider>
  );

  // First render with Slider=frame1 → getVisualization sets imageSequence
  const { rerender } = render(
    baseContexts({ Slider: "https://example.com/frame1.gif" }),
  );
  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenCalledTimes(1);
  });

  spyGetVisualization.mockClear();

  // Rerender with Slider=frame2 (which IS in sliderUrls)
  // The fast-path should update activeUrl directly and NOT call getVisualization
  rerender(baseContexts({ Slider: "https://example.com/frame2.gif" }));

  // Wait for effects to flush, then verify fast-path skipped getVisualization
  await waitFor(() => {
    expect(spyGetVisualization).not.toHaveBeenCalled();
  });

  // The "Loading Images..." text confirms ImageSequence is rendered
  // (images don't fire onLoad in jsdom, so they stay in loading state)
  expect(screen.getByText("Loading Images...")).toBeInTheDocument();

  // Rerender with same Slider value (frame2 again) → newActiveUrl equals
  // vizData.activeUrl, so the setVizData call on line 401 is skipped (branch 399 false)
  rerender(baseContexts({ Slider: "https://example.com/frame2.gif" }));
  await waitFor(() => {
    expect(spyGetVisualization).not.toHaveBeenCalled();
  });

  spyGetVisualization.mockClear();

  // Now rerender with a URL NOT in sliderUrls → fast-path detects mismatch,
  // sets refresh=true, falls through to getVisualization
  rerender(baseContexts({ Slider: "https://example.com/NEW_frame.gif" }));

  await waitFor(() => {
    expect(spyGetVisualization).toHaveBeenCalled();
  });

  spyGetVisualization.mockRestore();
});

it("a fetch that resolves late does not undo metadata from a newer variable value", async () => {
  // The metadata references a variable the args do not, as a plot's
  // vertical line references a slider its plugin never sees: a change to it
  // updates the metadata without fetching again.
  let resolveFetch;
  const spyGetVisualization = jest
    .spyOn(utilities, "getVisualization")
    .mockImplementation(
      ({ setVizType, setVizData }) =>
        new Promise((resolve) => {
          setVizType("loader");
          resolveFetch = () => {
            setVizType("text");
            setVizData({ text: "station A" });
            resolve();
          };
        }),
    );

  const argsString = JSON.stringify({ station: "A" });
  // eslint-disable-next-line no-template-curly-in-string
  const metadataString = JSON.stringify({ verticalAlign: "${Align}" });
  const baseContexts = (variableInputValues) => (
    <AppContext.Provider value={{ visualizations: [] }}>
      <EditingContext.Provider value={{ isEditing: false }}>
        <WebsocketContext.Provider value={{ getMessageForRequest: () => null }}>
          <VariableInputsContext.Provider
            value={{
              variableInputValues,
              variableInputDateFormats: {},
              variableInputSliderMeta: {},
            }}
          >
            <GridItemContext.Provider
              value={{
                gridItemSource: "text_plugin",
                gridItemArgsString: argsString,
                gridItemMetadataString: metadataString,
                gridItemUUID: "late-fetch-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </WebsocketContext.Provider>
      </EditingContext.Provider>
    </AppContext.Provider>
  );

  const { rerender } = render(baseContexts({ Align: "middle" }));
  await waitFor(() => expect(spyGetVisualization).toHaveBeenCalledTimes(1));

  // The variable moves on while the first fetch is still out.
  rerender(baseContexts({ Align: "bottom" }));
  await act(async () => resolveFetch());

  const text = await screen.findByTestId("text-content");
  expect(text).toHaveStyle("margin-top: auto");
  expect(text).not.toHaveStyle("margin-bottom: auto");
  expect(spyGetVisualization).toHaveBeenCalledTimes(1);

  spyGetVisualization.mockRestore();
});

it("a refresh uses the current variable input values, not the ones it started with", async () => {
  jest.useFakeTimers();
  const spyGetVisualization = jest
    .spyOn(utilities, "getVisualization")
    .mockImplementation(async ({ setVizType, setVizData }) => {
      setVizType("text");
      setVizData({ text: "station" });
    });

  // eslint-disable-next-line no-template-curly-in-string
  const argsString = JSON.stringify({ station: "${Station}" });
  const baseContexts = (variableInputValues) => (
    <AppContext.Provider value={{ visualizations: [] }}>
      <EditingContext.Provider value={{ isEditing: false }}>
        <WebsocketContext.Provider value={{ getMessageForRequest: () => null }}>
          <VariableInputsContext.Provider
            value={{
              variableInputValues,
              variableInputDateFormats: {},
              variableInputSliderMeta: {},
            }}
          >
            <GridItemContext.Provider
              value={{
                gridItemSource: "text_plugin",
                gridItemArgsString: argsString,
                gridItemMetadataString: JSON.stringify({ refreshRate: 1 }),
                gridItemUUID: "refresh-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        </WebsocketContext.Provider>
      </EditingContext.Provider>
    </AppContext.Provider>
  );
  const lastStation = () =>
    spyGetVisualization.mock.calls.at(-1)[0].itemData.args.station;

  const { rerender } = render(baseContexts({ Station: "A" }));
  await waitFor(() => expect(spyGetVisualization).toHaveBeenCalledTimes(1));
  expect(lastStation()).toBe("A");

  rerender(baseContexts({ Station: "B" }));
  await waitFor(() => expect(spyGetVisualization).toHaveBeenCalledTimes(2));
  expect(lastStation()).toBe("B");

  await act(async () => {
    jest.advanceTimersByTime(60000);
  });
  await waitFor(() => expect(spyGetVisualization).toHaveBeenCalledTimes(3));
  expect(lastStation()).toBe("B");

  spyGetVisualization.mockRestore();
  jest.useRealTimers();
});

it("renders ImageCollection", () => {
  const urls = [
    "https://example.com/img1.gif",
    "https://example.com/img2.gif",
    "https://example.com/img3.gif",
  ];
  render(
    <Visualization
      vizType="imageCollection"
      vizData={{
        urls,
        title: "Example Image Collection",
        columns: 2,
        imageError: "Failed",
      }}
      vizMetadata={{}}
    />,
  );

  expect(screen.getByText("Example Image Collection")).toBeInTheDocument();
  const images = screen.getAllByRole("img");
  expect(images).toHaveLength(3);
});

describe("featurePending placeholder", () => {
  it("renders the placeholder shell when vizType=featurePending", () => {
    render(
      <Visualization
        vizType="featurePending"
        vizData={{
          source: "geoglows_forecast_plot",
          pendingTokens: ["feature.comid", "feature.return_period"],
        }}
        vizMetadata={{}}
      />,
    );

    const tile = screen.getByTestId("feature-pending-tile");
    expect(tile).toBeInTheDocument();
    expect(tile).toHaveTextContent(/awaiting feature selection/i);
    expect(tile).toHaveTextContent(/geoglows_forecast_plot/);
    expect(tile).toHaveTextContent(/feature\.comid/);
    expect(tile).toHaveTextContent(/feature\.return_period/);
  });

  it("renders the placeholder without source-name lead when source is missing", () => {
    render(
      <Visualization
        vizType="featurePending"
        vizData={{ pendingTokens: ["feature.x"] }}
        vizMetadata={{}}
      />,
    );

    const tile = screen.getByTestId("feature-pending-tile");
    expect(tile).toHaveTextContent(/^Awaiting feature selection/);
    expect(tile).toHaveTextContent(/feature\.x/);
  });

  it("BaseVisualization gates the fetch when args contain unresolved feature.* tokens", async () => {
    const spyGetVisualization = jest.spyOn(utilities, "getVisualization");

    // The plotBase fixture targets geoglows_forecast_plot; replace its
    // args_string with an arg referencing a feature.* token. With no
    // FeatureScopedVariableInputs in the surrounding tree, the host
    // substitution preserves the token, the gate fires, and we should
    // see the placeholder instead of an attempted plugin call.
    const plotBase = JSON.parse(JSON.stringify(mockedPlotBase));
    plotBase.args_string = JSON.stringify({
      // eslint-disable-next-line no-template-curly-in-string
      river_id: "${feature.comid}",
    });

    render(
      createLoadedComponent({
        children: (
          <GridItemContext.Provider
            value={{
              gridItemSource: plotBase.source,
              gridItemArgsString: plotBase.args_string,
              gridItemMetadataString: plotBase.metadata_string,
              gridItemUUID: "feature-pending-1",
              shouldLoad: true,
            }}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        ),
      }),
    );

    // Placeholder mounts.
    const tile = await screen.findByTestId("feature-pending-tile");
    expect(tile).toHaveTextContent(/awaiting feature selection/i);
    expect(tile).toHaveTextContent(/feature\.comid/);

    // Plugin was NOT invoked — the gate skipped it.
    expect(spyGetVisualization).not.toHaveBeenCalled();
    spyGetVisualization.mockRestore();
  });
});

describe("source change with identical resolved args", () => {
  // Regression test: popup gridItems from different map layers share RGL `i`
  // keys, so a BaseVisualization instance can be reused for a different
  // source whose resolved args are deep-equal (e.g. colocated stations whose
  // plots share {station, start_time, end_time}). The fetch guard must treat
  // the source as part of the request identity, or the previous source's
  // data stays on screen.
  it("BaseVisualization re-fetches when only the source changes", async () => {
    const spyGetVisualization = jest
      .spyOn(utilities, "getVisualization")
      .mockImplementation(() => Promise.resolve());

    const buildGridItemValue = (source) => ({
      gridItemSource: source,
      gridItemArgsString: JSON.stringify({
        station: "CFC",
        start_time: "01/13/2025T00:00",
        end_time: "01/15/2025T00:00",
      }),
      gridItemMetadataString: JSON.stringify({}),
      gridItemUUID: "source-swap-1",
      shouldLoad: true,
    });

    const { rerender } = render(
      createLoadedComponent({
        children: (
          <GridItemContext.Provider value={buildGridItemValue("mrr_plot")}>
            <BaseVisualization />
          </GridItemContext.Provider>
        ),
      }),
    );

    await waitFor(() => expect(spyGetVisualization).toHaveBeenCalled());
    const callsBefore = spyGetVisualization.mock.calls.length;
    expect(spyGetVisualization.mock.calls.at(-1)[0].itemData.source).toBe(
      "mrr_plot",
    );

    rerender(
      createLoadedComponent({
        children: (
          <GridItemContext.Provider
            value={buildGridItemValue("disdrometer_plot")}
          >
            <BaseVisualization />
          </GridItemContext.Provider>
        ),
      }),
    );

    await waitFor(() =>
      expect(spyGetVisualization.mock.calls.length).toBeGreaterThan(
        callsBefore,
      ),
    );
    expect(spyGetVisualization.mock.calls.at(-1)[0].itemData.source).toBe(
      "disdrometer_plot",
    );
    spyGetVisualization.mockRestore();
  });
});

/* eslint-disable no-template-curly-in-string */
// Grid-item args below reference variable inputs with literal `${...}`.
describe("plugin variable inputs preloaded before render", () => {
  const pluginVisualizations = [
    {
      label: "Plugins",
      options: [
        ...["picker_a", "picker_b", "picker_c", "picker_d"].map((source) => ({
          source,
          value: source,
          label: source,
          type: "variable_input",
          args: { region: "text", station: "text", other: "text" },
          tags: [],
          description: "",
        })),
        {
          source: "picker_dated",
          value: "picker_dated",
          label: "picker_dated",
          type: "variable_input",
          args: { since: "date" },
          tags: [],
          description: "",
        },
      ],
    },
    {
      label: "Plots",
      options: [
        {
          source: "text_plugin",
          value: "text_plugin",
          label: "text_plugin",
          type: "text",
          args: { station: "text" },
          tags: [],
          description: "",
        },
        ...[
          ["network_chart", ["area"]],
          ["strict_chart", undefined],
        ].map(([source, optional_args]) => ({
          source,
          value: source,
          label: source,
          type: "text",
          args: { network: "text", area: "text" },
          optional_args,
          tags: [],
          description: "",
        })),
      ],
    },
  ];

  const gridItem = (i, source, args) => ({
    id: i,
    uuid: `uuid-${i}`,
    i: `${i}`,
    x: 0,
    y: 0,
    w: 10,
    h: 10,
    source,
    args_string: JSON.stringify(args),
    metadata_string: JSON.stringify({ refreshRate: 0 }),
  });

  const variableInputResponse = (variable_name, initial_value) => ({
    success: true,
    viz_type: "variable_input",
    data: { variable_name, initial_value, variable_options_source: "text" },
  });

  const renderDashboard = (gridItems, extraChildren = null) => {
    const dashboard = {
      ...JSON.parse(JSON.stringify(userDashboard)),
      tabs: [{ id: 1, name: "Tab 1", gridItems }],
    };
    return render(
      createLoadedComponent({
        children: (
          <>
            {gridItems.map((item) => (
              <GridItemContext.Provider
                key={item.uuid}
                value={{
                  gridItemSource: item.source,
                  gridItemArgsString: item.args_string,
                  gridItemMetadataString: item.metadata_string,
                  gridItemUUID: item.uuid,
                  shouldLoad: true,
                }}
              >
                <BaseVisualization />
              </GridItemContext.Provider>
            ))}
            <InputVariablePComponent />
            {extraChildren}
          </>
        ),
        options: {
          dashboards: { dashboards: [dashboard] },
          initialDashboard: dashboard,
          visualizations: pluginVisualizations,
        },
      }),
    );
  };

  const callsFor = (spy, source) =>
    spy.mock.calls
      .map(([itemData]) => itemData)
      .filter((itemData) => itemData.source === source);

  // Records whether an empty-variable warning was ever on screen, not just
  // whether one is there at the end.
  const watchForEmptyVariableWarnings = () => {
    const seen = [];
    const observer = new MutationObserver(() => {
      // eslint-disable-next-line testing-library/no-node-access
      const text = document.body.textContent;
      if (text.includes("variable is empty")) seen.push(text);
    });
    // eslint-disable-next-line testing-library/no-node-access
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    return { seen, stop: () => observer.disconnect() };
  };

  it("loads a chain before render, so its dependent fetches once with the value", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockImplementation(({ source, args }) => {
        if (source === "picker_a") {
          return Promise.resolve(variableInputResponse("Region", "west"));
        }
        if (source === "picker_b") {
          return Promise.resolve(
            variableInputResponse("Station", `${args.region}-station`),
          );
        }
        return Promise.resolve({
          success: true,
          viz_type: "text",
          data: { text: `Station ${args.station}` },
        });
      });
    const warnings = watchForEmptyVariableWarnings();

    renderDashboard([
      gridItem(1, "text_plugin", { station: "${Station}" }),
      gridItem(2, "picker_b", { region: "${Region}" }),
      gridItem(3, "picker_a", {}),
    ]);

    expect(await screen.findByText("Station west-station")).toBeInTheDocument();
    expect(await screen.findByTestId("input-variables")).toHaveTextContent(
      JSON.stringify({ Region: "west", Station: "west-station" }),
    );
    warnings.stop();

    // A ran first, then B with A's value; neither ran again for its own tile.
    expect(callsFor(spy, "picker_a")).toHaveLength(1);
    // The preload names the dashboard and the variable input's own tile.
    expect(callsFor(spy, "picker_b")).toEqual([
      {
        dashboard: "user-uuid",
        tile: "uuid-2",
        source: "picker_b",
        args: { region: "west" },
        requestId: "uuid-2",
        allArgs: true,
      },
    ]);
    expect(spy.mock.calls[0][0].source).toBe("picker_a");
    // The dependent fetched once, with the resolved value, and never warned.
    expect(callsFor(spy, "text_plugin")).toEqual([
      {
        dashboard: "user-uuid",
        tile: "uuid-1",
        source: "text_plugin",
        args: { station: "west-station" },
        requestId: "uuid-1",
        allArgs: true,
      },
    ]);
    expect(warnings.seen).toEqual([]);
    // Both variable inputs rendered from their preloaded responses.
    expect(await screen.findByText("Region")).toBeInTheDocument();
    expect(screen.getByText("Station")).toBeInTheDocument();
  });

  it("leaves cyclic, unresolvable, and failing plugins to load normally after render", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockImplementation(({ source }) => {
        if (source === "picker_d") {
          return Promise.resolve({
            success: false,
            data: { error: "Plugin exploded" },
          });
        }
        return Promise.resolve(variableInputResponse(source, "value"));
      });

    renderDashboard([
      gridItem(1, "picker_a", { region: "${picker_b}" }),
      gridItem(2, "picker_b", { station: "${picker_a}" }),
      gridItem(3, "picker_c", { other: "${Never Set}" }),
      gridItem(4, "picker_d", {}),
    ]);

    // Each tile reports what it always has.
    expect(
      await screen.findByText("picker_b variable is empty"),
    ).toBeInTheDocument();
    expect(screen.getByText("picker_a variable is empty")).toBeInTheDocument();
    expect(screen.getByText("Never Set variable is empty")).toBeInTheDocument();
    expect(await screen.findByText("Plugin exploded")).toBeInTheDocument();

    // The preload never ran the stuck ones; the failure ran once, in the
    // preload, and its tile reported it from that same request.
    expect(callsFor(spy, "picker_a")).toHaveLength(0);
    expect(callsFor(spy, "picker_b")).toHaveLength(0);
    expect(callsFor(spy, "picker_c")).toHaveLength(0);
    expect(callsFor(spy, "picker_d")).toHaveLength(1);
  });

  it("runs a plugin slower than the budget once, its tile awaiting the preload's request", async () => {
    jest.useFakeTimers();
    try {
      let resolveSlow;
      const spy = jest.spyOn(appAPI, "getVisualizationData").mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSlow = resolve;
          }),
      );

      renderDashboard([gridItem(1, "picker_a", {})]);

      // The dashboard renders once the budget runs out, the plugin still
      // running, and its tile shows the loader rather than fetching again.
      expect(
        await screen.findByTestId("input-variables", {}, { timeout: 10000 }),
      ).toHaveTextContent(JSON.stringify({}));
      expect(await screen.findByTestId("Loading...")).toBeInTheDocument();
      expect(spy).toHaveBeenCalledTimes(1);

      await act(async () =>
        resolveSlow(variableInputResponse("Region", "west")),
      );
      expect(await screen.findByText("Region")).toBeInTheDocument();
      expect(screen.getByTestId("input-variables")).toHaveTextContent(
        JSON.stringify({ Region: "west" }),
      );
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("does not run a plugin twice for date math resolved later by its tile", async () => {
    jest.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    try {
      const spy = jest
        .spyOn(appAPI, "getVisualizationData")
        .mockImplementation(() => {
          // The tile resolves "now" well after the preload did.
          jest.setSystemTime(Date.now() + 60 * 60 * 1000);
          return Promise.resolve(variableInputResponse("Region", "west"));
        });

      renderDashboard([gridItem(1, "picker_dated", { since: "now-1D" })]);

      expect(await screen.findByText("Region")).toBeInTheDocument();
      expect(callsFor(spy, "picker_dated")).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("refetches when the args a preloaded tile resolves change", async () => {
    const spy = jest
      .spyOn(appAPI, "getVisualizationData")
      .mockImplementation(({ source, args }) =>
        Promise.resolve(
          source === "picker_a"
            ? variableInputResponse("Region", "west")
            : variableInputResponse("Station", `${args.region}-station`),
        ),
      );
    const SetRegion = () => {
      const { setVariableInputValues } = useContext(VariableInputsContext);
      return (
        <button
          data-testid="setRegionButton"
          onClick={() =>
            setVariableInputValues((prev) => ({ ...prev, Region: "east" }))
          }
        ></button>
      );
    };

    renderDashboard(
      [
        gridItem(1, "picker_a", {}),
        gridItem(2, "picker_b", { region: "${Region}" }),
      ],
      <SetRegion />,
    );
    expect(await screen.findByText("Station")).toBeInTheDocument();
    expect(callsFor(spy, "picker_b")).toHaveLength(1);

    await userEvent.click(screen.getByTestId("setRegionButton"));
    await waitFor(() => expect(callsFor(spy, "picker_b")).toHaveLength(2));
    expect(callsFor(spy, "picker_b")[1].args).toEqual({ region: "east" });
  });

  describe("an optional arg bound to an empty variable", () => {
    const AREA = { projection: "EPSG:3857", geometries: [] };

    const DrawArea = () => {
      const { setVariableInputValues } = useContext(VariableInputsContext);
      return (
        <button
          type="button"
          onClick={() =>
            setVariableInputValues((previous) => ({ ...previous, Area: AREA }))
          }
        >
          Draw area
        </button>
      );
    };

    const answerWithArea = () =>
      jest
        .spyOn(appAPI, "getVisualizationData")
        .mockImplementation(({ args }) =>
          Promise.resolve({
            success: true,
            viz_type: "text",
            data: { text: `Area ${JSON.stringify(args.area)}` },
          }),
        );

    it("runs the tile while the variable is empty, and again once it has a value", async () => {
      const spy = answerWithArea();
      const warnings = watchForEmptyVariableWarnings();

      renderDashboard(
        [
          gridItem(1, "network_chart", {
            network: "Willamette",
            area: "${Area}",
          }),
        ],
        <DrawArea />,
      );
      expect(await screen.findByText('Area ""')).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Draw area" }));
      expect(
        await screen.findByText(`Area ${JSON.stringify(AREA)}`),
      ).toBeInTheDocument();
      warnings.stop();

      expect(callsFor(spy, "network_chart").map(({ args }) => args)).toEqual([
        { network: "Willamette", area: "" },
        { network: "Willamette", area: AREA },
      ]);
      expect(warnings.seen).toEqual([]);
    });

    it("still warns for a plugin that does not declare the arg optional", async () => {
      const spy = answerWithArea();

      renderDashboard([
        gridItem(1, "strict_chart", { network: "Willamette", area: "${Area}" }),
      ]);

      expect(
        await screen.findByText("Area variable is empty"),
      ).toBeInTheDocument();
      expect(callsFor(spy, "strict_chart")).toEqual([]);
    });
  });
});

describe("a dynamic map layer whose arguments name the map's own extent variable", () => {
  // End to end through Base: the Map grid item's args are substituted there,
  // and getVisualization hands the layer's plugin args on raw, so the fetcher
  // sees the same tokens whatever the extent is, masks that variable out of
  // its zoom key, and a change to the extent refetches without zooming.
  //
  // A plain string stands in for the extent here. What the map publishes is
  // an object, which Base's substitution of the whole layers array cannot
  // put inside a nested string arg; that is outside what this pins.
  const rawPluginArgs = { bbox: "${Map Extent}", network: "${Network}" };
  const argsString = JSON.stringify({
    baseMap: null,
    layers: [
      {
        configuration: {
          type: "VectorLayer",
          props: {
            name: "Gauges",
            layerId: "gauges-1",
            zoomToLayerOnChange: true,
            pluginSource: { source: "teacup", args: rawPluginArgs },
            source: {
              type: "GeoJSON",
              props: {},
              geojson: {
                type: "FeatureCollection",
                features: [],
                crs: { type: "name", properties: { name: "EPSG:4326" } },
              },
            },
          },
        },
      },
    ],
    layerControl: false,
    map_extent: { extent: "-10686671.12,4721671.57,5", variable: "Map Extent" },
    mapConfig: {},
  });
  const noDateFormats = {};

  // The variable inputs this grid item sees, changed only by the test. The
  // map's own extent publishes go nowhere, so every change is the test's.
  let setValues;
  const ScopedVariableInputs = ({ children }) => {
    const [values, setScopedValues] = useState({
      "Map Extent": "0,0,1,1",
      Network: "a",
    });
    setValues = setScopedValues;
    const context = useMemo(
      () => ({
        variableInputValues: values,
        variableInputDateFormats: noDateFormats,
        variableInputSliderMeta: {},
        setVariableInputValues: () => {},
      }),
      [values],
    );
    return (
      <VariableInputsContext.Provider value={context}>
        {children}
      </VariableInputsContext.Provider>
    );
  };
  ScopedVariableInputs.propTypes = { children: PropTypes.node };

  it("refetches on an extent change without zooming, and zooms on any other", async () => {
    // A sized map, so a zoom owed is asked for at once rather than deferred.
    // It draws no frames: jsdom's canvas cannot render a sized map's layers.
    jest.spyOn(Map.prototype, "getSize").mockReturnValue([800, 600]);
    jest.spyOn(Map.prototype, "render").mockImplementation(() => {});
    jest.spyOn(Map.prototype, "renderSync").mockImplementation(() => {});
    const getFeatures = jest
      .spyOn(appAPI, "getVisualizationFeatures")
      .mockResolvedValue({
        success: true,
        data: {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { id: 1 },
              geometry: { type: "Point", coordinates: [-122, 44] },
            },
          ],
        },
      });
    const swapSpy = jest.spyOn(mapUtilities, "swapVectorLayerFeatures");
    const zoomSpy = jest
      .spyOn(layerExtent, "zoomToLayer")
      .mockResolvedValue(true);
    const fetcherSpy = jest.spyOn(runtimeLayerFetcher, "default");
    const lastFetcherCall = () => fetcherSpy.mock.calls.at(-1)[0];

    render(
      createLoadedComponent({
        children: (
          <ScopedVariableInputs>
            <GridItemContext.Provider
              value={{
                gridItemSource: "Map",
                gridItemArgsString: argsString,
                gridItemMetadataString: JSON.stringify({ refreshRate: 0 }),
                gridItemUUID: "zoom-on-change-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </ScopedVariableInputs>
        ),
      }),
    );

    await waitFor(() => expect(zoomSpy).toHaveBeenCalledTimes(1));
    expect(getFeatures).toHaveBeenLastCalledWith(
      expect.objectContaining({ args: { bbox: "0,0,1,1", network: "a" } }),
    );
    expect(lastFetcherCall().mapExtentVariable).toBe("Map Extent");
    expect(
      lastFetcherCall().layers[0].configuration.props.pluginSource.args,
    ).toEqual(rawPluginArgs);

    // The map publishes its extent after a fit settles; here, by hand.
    const swapsBefore = swapSpy.mock.calls.length;
    act(() => setValues({ "Map Extent": "2,2,3,3", Network: "a" }));
    await waitFor(() =>
      expect(getFeatures).toHaveBeenLastCalledWith(
        expect.objectContaining({ args: { bbox: "2,2,3,3", network: "a" } }),
      ),
    );
    await waitFor(() =>
      expect(swapSpy.mock.calls.length).toBeGreaterThan(swapsBefore),
    );
    // Base handed the fetcher the same raw tokens, so nothing zooms.
    expect(
      lastFetcherCall().layers[0].configuration.props.pluginSource.args,
    ).toEqual(rawPluginArgs);
    expect(zoomSpy).toHaveBeenCalledTimes(1);

    // Any other bound variable still zooms.
    act(() => setValues({ "Map Extent": "2,2,3,3", Network: "b" }));
    await waitFor(() => expect(zoomSpy).toHaveBeenCalledTimes(2));
  });
});

describe("a static map layer whose source names a variable input", () => {
  // End to end through Base: getVisualization hands the map the layer's raw
  // source beside the resolved one, the map visualization stamps it, and
  // MapComponent reports the layer it builds, which is what zooms.
  const argsString = JSON.stringify({
    baseMap: null,
    layers: [
      {
        configuration: {
          type: "VectorLayer",
          props: {
            name: "Basins",
            zoomToLayerOnChange: true,
            source: {
              type: "GeoJSON",
              props: {},
              geojson: "https://example.test/${Network}.geojson",
            },
          },
        },
      },
    ],
    layerControl: false,
    map_extent: { extent: "-10686671.12,4721671.57,5" },
    mapConfig: {},
  });

  let setValues;
  const ScopedVariableInputs = ({ children }) => {
    const [values, setScopedValues] = useState({ Network: "a" });
    setValues = setScopedValues;
    const context = useMemo(
      () => ({
        variableInputValues: values,
        variableInputDateFormats: {},
        variableInputSliderMeta: {},
        setVariableInputValues: () => {},
      }),
      [values],
    );
    return (
      <VariableInputsContext.Provider value={context}>
        {children}
      </VariableInputsContext.Provider>
    );
  };
  ScopedVariableInputs.propTypes = { children: PropTypes.node };

  it("zooms on load, and to the rebuilt layer when the variable changes", async () => {
    // A sized map that draws no frames, as in the dynamic layer test above.
    jest.spyOn(Map.prototype, "getSize").mockReturnValue([800, 600]);
    jest.spyOn(Map.prototype, "render").mockImplementation(() => {});
    jest.spyOn(Map.prototype, "renderSync").mockImplementation(() => {});
    const zoomSpy = jest
      .spyOn(layerExtent, "zoomToLayer")
      .mockResolvedValue(true);
    const fittedUrl = (call) => call[1].getSource().getUrl();

    render(
      createLoadedComponent({
        children: (
          <ScopedVariableInputs>
            <GridItemContext.Provider
              value={{
                gridItemSource: "Map",
                gridItemArgsString: argsString,
                gridItemMetadataString: JSON.stringify({ refreshRate: 0 }),
                gridItemUUID: "static-zoom-on-change-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </ScopedVariableInputs>
        ),
      }),
    );

    await waitFor(() => expect(zoomSpy).toHaveBeenCalledTimes(1));
    expect(zoomSpy.mock.calls[0][1].get("name")).toBe("Basins");
    expect(fittedUrl(zoomSpy.mock.calls[0])).toBe(
      "https://example.test/a.geojson",
    );

    act(() => setValues({ Network: "b" }));
    await waitFor(() => expect(zoomSpy).toHaveBeenCalledTimes(2));
    expect(fittedUrl(zoomSpy.mock.calls[1])).toBe(
      "https://example.test/b.geojson",
    );
  });
});

describe("a tile's data request", () => {
  const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";

  // Answers every data request with `answer` and keeps each body it was sent.
  const captureDataRequests = (answer) => {
    const bodies = [];
    server.use(
      rest.post(DATA_URL, async (req, res, ctx) => {
        bodies.push(await req.json());
        return answer(req, res, ctx);
      }),
    );
    return bodies;
  };

  const plotAnswer = (req, res, ctx) =>
    res(
      ctx.status(200),
      ctx.json({ success: true, data: { text: "Plotted" }, viz_type: "text" }),
    );

  const stationValues = {
    variableInputValues: { Station: "ABC" },
    variableInputDateFormats: {},
    variableInputSliderMeta: {},
    setVariableInputValues: () => {},
  };

  const renderTile = ({ argsString, metadataString = "{}" }) =>
    render(
      createLoadedComponent({
        children: (
          <VariableInputsContext.Provider value={stationValues}>
            <GridItemContext.Provider
              value={{
                gridItemSource: "station_plot",
                gridItemArgsString: argsString,
                gridItemMetadataString: metadataString,
                gridItemUUID: "tile-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </VariableInputsContext.Provider>
        ),
      }),
    );

  it("names the dashboard and the tile, and carries the resolved args", async () => {
    const bodies = captureDataRequests(plotAnswer);

    renderTile({ argsString: JSON.stringify({ station: "${Station}" }) });

    expect(await screen.findByText("Plotted")).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        dashboard: "user-uuid",
        tile: "tile-uuid",
        source: "station_plot",
        args: { station: "ABC" },
        requestId: "tile-uuid",
        allArgs: true,
      },
    ]);
  });

  it("from a layer popup names the popup tile, under the same dashboard", async () => {
    const bodies = captureDataRequests(plotAnswer);
    const popupTile = {
      i: "1",
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      uuid: "popup-tile-uuid",
      source: "station_plot",
      args_string: JSON.stringify({ station: "${feature.station_id}" }),
      metadata_string: "{}",
    };

    render(
      createLoadedComponent({
        children: (
          <PopupModalChrome
            feature={{
              layerName: "Stations",
              attributes: { station_id: "XYZ" },
            }}
            popupConfig={{ gridItems: [popupTile] }}
          />
        ),
      }),
    );

    expect(await screen.findByText("Plotted")).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        dashboard: "user-uuid",
        tile: "popup-tile-uuid",
        source: "station_plot",
        args: { station: "XYZ" },
        requestId: "popup-tile-uuid",
        // A popup's tiles are never in edit mode, but its caller may edit
        // the dashboard, so the request carries every arg and says so.
        allArgs: true,
      },
    ]);
  });

  it.each([
    "Dashboard not found.",
    "This dashboard has changed. Reload it to see the latest version.",
    "This tile needs a secret that hasn't been set up yet.",
  ])("shows the refusal %p in the tile", async (message) => {
    captureDataRequests((req, res, ctx) =>
      res(
        ctx.status(200),
        ctx.json({ success: false, data: { error: message }, viz_type: null }),
      ),
    );

    renderTile({ argsString: JSON.stringify({ station: "${Station}" }) });

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it.each([
    [
      "the server's 413",
      (req, res, ctx) =>
        res(
          ctx.status(413),
          ctx.json({
            success: false,
            data: {
              error:
                "The values sent are too large. A request must be smaller than 2.5 MB.",
            },
            viz_type: null,
          }),
        ),
      "The values sent are too large. A request must be smaller than 2.5 MB.",
    ],
    [
      "a proxy's bare 413",
      (req, res, ctx) =>
        res(
          ctx.status(413),
          ctx.set("Content-Type", "text/html"),
          ctx.body("<html><h1>413 Request Entity Too Large</h1></html>"),
        ),
      "The values sent are too large.",
    ],
    [
      "a 405",
      (req, res, ctx) =>
        res(
          ctx.status(405),
          ctx.set("Content-Type", "text/html"),
          ctx.body("<html><h1>405 Not Allowed</h1></html>"),
        ),
      "This page is out of date. Reload it to see the latest version.",
    ],
  ])("shows %s in the tile", async (_, answer, message) => {
    captureDataRequests(answer);

    renderTile({ argsString: JSON.stringify({ station: "${Station}" }) });

    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe("a tile's secrets", () => {
  const DATA_URL = "http://api.test/apps/tethysdash/visualizations/get/";
  const SECRET = "typed-tile-s3cret";

  const captureDataRequests = () => {
    const bodies = [];
    server.use(
      rest.post(DATA_URL, async (req, res, ctx) => {
        bodies.push(await req.json());
        return res(
          ctx.status(200),
          ctx.json({
            success: true,
            data: { text: "Shown" },
            viz_type: "text",
          }),
        );
      }),
    );
    return bodies;
  };

  // Enters a secret for the tile, as its editor's secret field does.
  const EnterSecret = () => {
    const { setPendingSecret } = useContext(LayoutContext);
    return (
      <button
        onClick={() =>
          setPendingSecret({
            tile: "tile-uuid",
            layer: "",
            arg: "api_key",
            source: "secret_plot",
            value: SECRET,
          })
        }
      >
        Enter secret
      </button>
    );
  };

  // The plugin as the dashboard's visualization list declares it, its
  // api_key a secret.
  const secretPlotList = [
    {
      label: "Test",
      options: [
        {
          source: "secret_plot",
          value: "Secret Plot",
          label: "Secret Plot",
          args: { station: "text", api_key: "secret" },
          type: "text",
        },
      ],
    },
  ];
  // The dashboard as someone who may only view it loads it.
  const viewersDashboard = {
    ...mockedDashboards.dashboards[0],
    userPermission: "viewer",
  };

  const renderTile = (options) =>
    render(
      createLoadedComponent({
        options: { visualizations: secretPlotList, ...options },
        children: (
          <>
            <EnterSecret />
            <GridItemContext.Provider
              value={{
                gridItemSource: "secret_plot",
                gridItemArgsString: JSON.stringify({
                  station: "A",
                  api_key: "",
                }),
                gridItemMetadataString: "{}",
                gridItemUUID: "tile-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </>
        ),
      }),
    );

  it("an editor's request sends the secret entered for the tile, and entering one refetches it", async () => {
    const bodies = captureDataRequests();
    renderTile({ inEditing: true });
    expect(await screen.findByText("Shown")).toBeInTheDocument();
    // Every arg, for a caller who may edit, but no blank secret.
    expect(bodies.map((body) => body.args)).toEqual([{ station: "A" }]);

    await userEvent.click(screen.getByText("Enter secret"));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toEqual({
      dashboard: "user-uuid",
      tile: "tile-uuid",
      source: "secret_plot",
      args: { station: "A", api_key: SECRET },
      requestId: "tile-uuid",
      allArgs: true,
    });
  });

  it("after a save the tile runs with the secret stored", async () => {
    const bodies = captureDataRequests();
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/dashboards/update/",
        async (req, res, ctx) => {
          const { id, ...saved } = await req.json();
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
              updated_dashboard: {
                ...userDashboard,
                ...saved,
                id,
                storedSecrets: [
                  { tile: "tile-uuid", layer: "", arg: "api_key" },
                ],
              },
            }),
          );
        },
      ),
    );
    const Save = () => {
      const { saveLayoutContext } = useContext(LayoutContext);
      return (
        <button onClick={() => saveLayoutContext({ tabs: userDashboard.tabs })}>
          Save dashboard
        </button>
      );
    };
    render(
      createLoadedComponent({
        children: (
          <>
            <EnterSecret />
            <Save />
            <GridItemContext.Provider
              value={{
                gridItemSource: "secret_plot",
                gridItemArgsString: JSON.stringify({
                  station: "A",
                  api_key: "",
                }),
                gridItemMetadataString: "{}",
                gridItemUUID: "tile-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </>
        ),
        options: { inEditing: true },
      }),
    );
    expect(await screen.findByText("Shown")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Enter secret"));
    await waitFor(() => expect(bodies).toHaveLength(2));

    await userEvent.click(screen.getByText("Save dashboard"));

    await waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies.map((body) => body.args.api_key)).toEqual(["", SECRET, ""]);
  });

  it("a secret entered for another tile neither refetches this one nor reruns its fetch check", async () => {
    const bodies = captureDataRequests();
    const EnterOtherSecret = () => {
      const { setPendingSecret } = useContext(LayoutContext);
      return (
        <button
          onClick={() =>
            setPendingSecret({
              tile: "other-tile-uuid",
              layer: "",
              arg: "api_key",
              source: "secret_plot",
              value: SECRET,
            })
          }
        >
          Enter another tile's secret
        </button>
      );
    };
    render(
      createLoadedComponent({
        children: (
          <>
            <EnterOtherSecret />
            <GridItemContext.Provider
              value={{
                gridItemSource: "secret_plot",
                gridItemArgsString: JSON.stringify({
                  station: "A",
                  api_key: "",
                }),
                gridItemMetadataString: "{}",
                gridItemUUID: "tile-uuid",
                shouldLoad: true,
              }}
            >
              <BaseVisualization />
            </GridItemContext.Provider>
          </>
        ),
        options: { inEditing: true },
      }),
    );
    expect(await screen.findByText("Shown")).toBeInTheDocument();
    const substitute = jest.spyOn(utilities, "updateObjectWithVariableInputs");
    try {
      await userEvent.click(screen.getByText("Enter another tile's secret"));
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

      expect(substitute).not.toHaveBeenCalled();
      expect(bodies).toHaveLength(1);
      expect(screen.getByText("Shown")).toBeInTheDocument();
    } finally {
      substitute.mockRestore();
    }
  });

  it("a viewer's request never sends a pending secret", async () => {
    const bodies = captureDataRequests();
    renderTile({ initialDashboard: viewersDashboard });
    expect(await screen.findByText("Shown")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Enter secret"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    // Nothing but what a viewer's request can change: the station is not
    // wired to a variable input, and the secret is the server's.
    expect(bodies.map((body) => body.args)).toEqual([{}]);
  });
});

describe("Click to Enlarge", () => {
  const renderImage = ({ isEditing, dataviewerViz } = {}) =>
    render(
      <EditingContext.Provider value={{ isEditing: !!isEditing }}>
        <Visualization
          vizType="image"
          vizData={{ source: "https://example.com/plume.png", alt: "Plume" }}
          vizMetadata={{ enlargeOnClick: true }}
          dataviewerViz={dataviewerViz}
        />
      </EditingContext.Provider>,
    );

  it("lets a viewer click the image", () => {
    renderImage();

    expect(screen.getByAltText("Plume")).toHaveAttribute(
      "data-enlargeable",
      "true",
    );
  });

  it("is off while the dashboard is being edited", () => {
    renderImage({ isEditing: true });

    expect(screen.getByAltText("Plume")).not.toHaveAttribute(
      "data-enlargeable",
    );
  });

  it("is off in the editor's preview", () => {
    renderImage({ dataviewerViz: true });

    expect(screen.getByAltText("Plume")).not.toHaveAttribute(
      "data-enlargeable",
    );
  });
  // The view is kept by Visualization, above the switch that puts the loader
  // in place of the image component while the item refreshes.
  describe("the enlarged view", () => {
    const PLUME_2 = "https://example.com/plume-2.png";

    const renderViz = (props) => {
      const ui = (nextProps, isEditing) => (
        <EditingContext.Provider value={{ isEditing }}>
          <Visualization
            vizMetadata={{ enlargeOnClick: true }}
            {...nextProps}
          />
        </EditingContext.Provider>
      );
      const { rerender } = render(ui(props, false));
      return {
        update: (nextProps, isEditing = false) =>
          rerender(ui(nextProps, isEditing)),
      };
    };
    const image = (source) => ({
      vizType: "image",
      vizData: { source, alt: "Plume" },
    });
    const enlarged = (alt) =>
      within(screen.getByRole("dialog")).getByAltText(alt);
    const closed = () =>
      waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
      );

    it("opens the clicked image larger", async () => {
      const user = userEvent.setup();
      renderViz(image("https://example.com/plume.png"));

      await user.click(screen.getByAltText("Plume"));

      expect(enlarged("Plume").src).toBe("https://example.com/plume.png");
    });

    it("stays open through a refresh and shows the refreshed image", async () => {
      const user = userEvent.setup();
      const { update } = renderViz(image("https://example.com/plume.png"));
      await user.click(screen.getByAltText("Plume"));

      // The loader replaces the image in the tile while it fetches.
      update({ vizType: "loader", vizData: {} });
      expect(screen.getByTestId("Loading...")).toBeInTheDocument();
      expect(enlarged("Plume").src).toBe("https://example.com/plume.png");

      update(image(PLUME_2));
      expect(enlarged("Plume").src).toBe(PLUME_2);
    });

    it("stays open while the loader shows a plugin's progress", async () => {
      const user = userEvent.setup();
      const { update } = renderViz(image("https://example.com/plume.png"));
      await user.click(screen.getByAltText("Plume"));

      update({
        vizType: "loader",
        vizData: {},
        progressMessage: JSON.stringify({
          message: "Fetching",
          percentageComplete: 40,
        }),
      });

      expect(screen.getByText("Fetching")).toBeInTheDocument();
      expect(enlarged("Plume").src).toBe("https://example.com/plume.png");
    });

    it("follows an image sequence's slider", async () => {
      const user = userEvent.setup();
      const urls = [
        "https://example.com/frame1.gif",
        "https://example.com/frame2.gif",
      ];
      const sequence = (activeUrl) => ({
        vizType: "imageSequence",
        vizData: { urls, activeUrl, alt: "Frames" },
      });
      const { update } = renderViz(sequence(urls[0]));
      screen.getAllByAltText("Frames").forEach((img) => fireEvent.load(img));
      await user.click(screen.getByRole("img", { name: "Frames" }));
      expect(enlarged("Frames").src).toBe(urls[0]);

      update(sequence(urls[1]));

      expect(enlarged("Frames").src).toBe(urls[1]);
    });

    it("keeps a collection's clicked place through a refresh, and closes when it is gone", async () => {
      const user = userEvent.setup();
      const collection = (urls) => ({
        vizType: "imageCollection",
        vizData: { urls },
      });
      const { update } = renderViz(
        collection(["https://example.com/a.png", "https://example.com/b.png"]),
      );
      await user.click(screen.getByAltText("image-1"));
      expect(enlarged("image-1").src).toBe("https://example.com/b.png");

      update({ vizType: "loader", vizData: {} });
      update(
        collection([
          "https://example.com/new-a.png",
          "https://example.com/new-b.png",
        ]),
      );
      expect(enlarged("image-1").src).toBe("https://example.com/new-b.png");

      update(collection(["https://example.com/only.png"]));
      await closed();
    });

    it("closes when the refreshed item holds no image", async () => {
      const user = userEvent.setup();
      const { update } = renderViz(image("https://example.com/plume.png"));
      await user.click(screen.getByAltText("Plume"));

      update({ vizType: "vizError", vizData: { error: "Failed" } });

      await closed();
    });

    it("closes on entering edit mode, and stays closed on leaving it", async () => {
      const user = userEvent.setup();
      const viz = image("https://example.com/plume.png");
      const { update } = renderViz(viz);
      await user.click(screen.getByAltText("Plume"));

      update(viz, true);
      await closed();

      update(viz, false);
      expect(screen.getByAltText("Plume")).toHaveAttribute(
        "data-enlargeable",
        "true",
      );
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("closes when the enlarged image fails, and a refresh does not reopen it", async () => {
      const user = userEvent.setup();
      const { update } = renderViz(image("https://example.com/plume.png"));
      await user.click(screen.getByAltText("Plume"));

      fireEvent.error(enlarged("Plume"));
      await closed();

      update({ vizType: "loader", vizData: {} });
      update(image(PLUME_2));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
