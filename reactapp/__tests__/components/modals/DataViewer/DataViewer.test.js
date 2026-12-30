import Proptypes from "prop-types";
import userEvent from "@testing-library/user-event";
import { act, useEffect, useContext, useState } from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import DataViewerModal, {
  updateVariableInputs,
} from "components/modals/DataViewer/DataViewer";
import { getAllVariableInputNames } from "components/visualizations/sharedVariableInputs";
import {
  clearGridItemGroupInitialExtent,
  clearGroupInitialExtent,
  enforceSingleGroupInitialExtent,
  POPUP_TAB_ID,
} from "components/map/viewGroup";
import {
  mockedDashboards,
  userDashboard,
  mockedDateRangeVariable,
} from "__tests__/utilities/constants";
import createLoadedComponent, {
  InputVariablePComponent,
} from "__tests__/utilities/customRender";
import selectEvent from "react-select-event";
import { rest } from "msw";
import { server } from "__tests__/utilities/server";
import {
  GridItemContext,
  LayoutContext,
  TabContext,
  AppTourContext,
} from "components/contexts/Contexts";

const { ResizeObserver } = window;

beforeEach(() => {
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

const TestingComponent = ({
  gridItem,
  gridItemIndex = 0,
  mockHandleModalClose,
  mockSetGridItemMessage,
  mockSetShowGridItemMessage,
  onTabUpdate,
}) => {
  const { tabs } = useContext(TabContext);

  useEffect(() => {
    onTabUpdate(tabs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  return (
    <GridItemContext.Provider
      value={{
        gridItemSource: gridItem.source,
        gridItemI: gridItem.i,
        gridItemMetadataString: gridItem.metadata_string,
        gridItemArgsString: gridItem.args_string,
        gridItemIndex,
      }}
    >
      <DataViewerModal
        showModal={true}
        handleModalClose={mockHandleModalClose}
        setGridItemMessage={mockSetGridItemMessage}
        setShowGridItemMessage={mockSetShowGridItemMessage}
      />
    </GridItemContext.Provider>
  );
};

test("Dashboard Viewer Modal Custom Image", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("A visualization must be chosen before saving"),
  ).toBeInTheDocument();

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Custom Image Visualization Card",
  );
  fireEvent.click(visualizationOption);

  expect(await screen.findByText("Image Source")).toBeInTheDocument();
  const imageSourceInput = screen.getByLabelText("Image Source Input");

  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("All arguments must be filled out before saving"),
  ).toBeInTheDocument();

  fireEvent.change(imageSourceInput, { target: { value: "some_png" } });
  fireEvent.click(dataviewerSaveButton);

  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          id: 1,
          i: "1",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          uuid: "some-uuid-1",
          source: "Custom Image",
          args_string: JSON.stringify({
            image_source: "some_png",
          }),
          metadata_string: JSON.stringify({}),
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);

  expect(mockHandleModalClose).toHaveBeenCalledTimes(1);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(1);
});

test("Dashboard Viewer Modal Text", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("A visualization must be chosen before saving"),
  ).toBeInTheDocument();

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Text Visualization Card",
  );
  fireEvent.click(visualizationOption);

  const textEditor = await screen.findByLabelText("textEditor");
  expect(textEditor).toBeInTheDocument();

  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("All arguments must be filled out before saving"),
  ).toBeInTheDocument();

  // eslint-disable-next-line
  await act(() => {
    fireEvent.input(textEditor, {
      target: {
        innerHTML: "<p>Hello world!</p>",
      },
    });
  });
  expect(await screen.findByText("Hello world!")).toBeInTheDocument();

  fireEvent.click(dataviewerSaveButton);

  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          id: 1,
          i: "1",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          uuid: "some-uuid-1",
          source: "Text",
          args_string: JSON.stringify({
            text: "<p>Hello world!</p>",
          }),
          metadata_string: JSON.stringify({}),
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
  expect(mockHandleModalClose).toHaveBeenCalledTimes(1);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(1);
});

test("Dashboard Viewer Modal Existing Text", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  mockedDashboard.tabs[0].gridItems = [
    {
      i: "2",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "Text",
      args_string: JSON.stringify({
        text: "Some text",
      }),
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
    },
  ];
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockhandleModalClose = jest.fn();
  const mocksetGridItemMessage = jest.fn();
  const mocksetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: gridItem.source,
            gridItemI: gridItem.i,
            gridItemMetadataString: gridItem.metadata_string,
            gridItemArgsString: gridItem.args_string,
            gridItemIndex: 0,
          }}
        >
          <DataViewerModal
            gridItemIndex={0}
            source={gridItem.source}
            argsString={gridItem.args_string}
            metadataString={gridItem.metadata_string}
            gridItemI={gridItem.i}
            showModal={true}
            handleModalClose={mockhandleModalClose}
            setGridItemMessage={mocksetGridItemMessage}
            setShowGridItemMessage={mocksetShowGridItemMessage}
          />
        </GridItemContext.Provider>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  expect(await screen.findByText("Some text")).toBeInTheDocument();
});

test("Dashboard Viewer Modal Text offers Hide Scrollbar and no load warning", async () => {
  const gridItem = {
    i: "2",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "Text",
    args_string: JSON.stringify({ text: "Some text" }),
    metadata_string: JSON.stringify({}),
  };

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: gridItem.source,
            gridItemI: gridItem.i,
            gridItemMetadataString: gridItem.metadata_string,
            gridItemArgsString: gridItem.args_string,
            gridItemIndex: 0,
          }}
        >
          <DataViewerModal
            gridItemIndex={0}
            source={gridItem.source}
            argsString={gridItem.args_string}
            metadataString={gridItem.metadata_string}
            gridItemI={gridItem.i}
            showModal={true}
            handleModalClose={jest.fn()}
            setGridItemMessage={jest.fn()}
            setShowGridItemMessage={jest.fn()}
          />
        </GridItemContext.Provider>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  fireEvent.click(await screen.findByText("Settings"));

  expect(
    await screen.findByLabelText("Hide Scrollbar Input"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(
      "Visualization must be loaded to change additional settings.",
    ),
  ).not.toBeInTheDocument();
});

test("Dashboard Viewer Modal Text vertical alignment is a tile setting", async () => {
  const gridItem = {
    i: "2",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "Text",
    args_string: JSON.stringify({ text: "Some text" }),
    metadata_string: JSON.stringify({ verticalAlign: "middle" }),
  };

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: gridItem.source,
            gridItemI: gridItem.i,
            gridItemMetadataString: gridItem.metadata_string,
            gridItemArgsString: gridItem.args_string,
            gridItemIndex: 0,
          }}
        >
          <DataViewerModal
            gridItemIndex={0}
            source={gridItem.source}
            argsString={gridItem.args_string}
            metadataString={gridItem.metadata_string}
            gridItemI={gridItem.i}
            showModal={true}
            handleModalClose={jest.fn()}
            setGridItemMessage={jest.fn()}
            setShowGridItemMessage={jest.fn()}
          />
        </GridItemContext.Provider>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  // The saved setting loads into the editor's toolbar.
  const middle = await screen.findByLabelText("Align Middle Menu Button");
  expect(middle).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(screen.getByLabelText("Align Bottom Menu Button"));
  expect(screen.getByLabelText("Align Bottom Menu Button")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(middle).toHaveAttribute("aria-pressed", "false");

  fireEvent.click(screen.getByLabelText("Align Top Menu Button"));
  expect(screen.getByLabelText("Align Top Menu Button")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Dashboard Viewer Modal Variable Input", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("A visualization must be chosen before saving"),
  ).toBeInTheDocument();

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Variable Input Visualization Card",
  );
  fireEvent.click(visualizationOption);

  expect(await screen.findByText("Variable Name")).toBeInTheDocument();
  expect(
    await screen.findByText("Variable Options Source"),
  ).toBeInTheDocument();

  const variableNameInput = screen.getByLabelText("Variable Name Input");
  fireEvent.change(variableNameInput, { target: { value: "Test Variable" } });

  const variableOptionsSourceSelect = screen.getByLabelText(
    "Variable Options Source Input",
  );
  await userEvent.click(variableOptionsSourceSelect);
  const textOption = await screen.findByText("text");
  fireEvent.click(textOption);

  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("Initial value must be selected in the dropdown"),
  ).toBeInTheDocument();

  const testVariableInput = await screen.findByLabelText("undefined Input");
  fireEvent.change(testVariableInput, { target: { value: "Some Value" } });

  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          id: 1,
          i: "1",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          uuid: "some-uuid-1",
          source: "Variable Input",
          args_string: JSON.stringify({
            variable_name: "Test Variable",
            show_label: true,
            variable_options_source: "text",
            initial_value: "Some Value",
          }),
          metadata_string: JSON.stringify({}),
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
  expect(mockHandleModalClose).toHaveBeenCalledTimes(1);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(1);
});

test("Dashboard Viewer Modal Variable Input name used with other settings", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.tabs[0].gridItems = [
    {
      i: "1",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
    },
    {
      i: "2",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "Variable Input",
      args_string: JSON.stringify({
        variable_name: "Test Variable",
        variable_options_source: "dropdown",
        initial_value: "some value",
      }),
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
    },
  ];
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
      ),
      options: {
        initialDashboard: mockedDashboard,
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText("A visualization must be chosen before saving"),
  ).toBeInTheDocument();

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Variable Input Visualization Card",
  );
  fireEvent.click(visualizationOption);

  expect(await screen.findByText("Variable Name")).toBeInTheDocument();
  expect(
    await screen.findByText("Variable Options Source"),
  ).toBeInTheDocument();

  const variableNameInput = screen.getByLabelText("Variable Name Input");
  fireEvent.change(variableNameInput, { target: { value: "Test Variable" } });

  const variableOptionsSourceSelect = screen.getByLabelText(
    "Variable Options Source Input",
  );
  await userEvent.click(variableOptionsSourceSelect);
  const textOption = await screen.findByText("text");
  fireEvent.click(textOption);

  fireEvent.click(dataviewerSaveButton);
  expect(
    await screen.findByText(
      /^Test Variable is already used by another variable input with different settings/,
    ),
  ).toBeInTheDocument();
  fireEvent.change(variableNameInput, { target: { value: "Test Variable 2" } });

  const testVariableInput = await screen.findByLabelText("undefined Input");
  fireEvent.change(testVariableInput, { target: { value: "Some Value" } });
  expect(testVariableInput.value).toBe("Some Value");

  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          i: "1",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          source: "Variable Input",
          args_string: JSON.stringify({
            variable_name: "Test Variable 2",
            show_label: true,
            variable_options_source: "text",
            initial_value: "Some Value",
          }),
          metadata_string: JSON.stringify({}),
        },
        {
          i: "2",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          source: "Variable Input",
          args_string: JSON.stringify({
            variable_name: "Test Variable",
            variable_options_source: "dropdown",
            initial_value: "some value",
          }),
          metadata_string: JSON.stringify({
            refreshRate: 0,
          }),
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
  expect(mockHandleModalClose).toHaveBeenCalledTimes(1);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(1);
});

test("Dashboard Viewer Modal Update Existing Variable Input", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  const gridItem1 = {
    i: "1",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "",
    args_string: "{}",
    metadata_string: JSON.stringify({
      refreshRate: 0,
    }),
  };
  const gridItem2 = {
    i: "2",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "Variable Input",
    args_string: JSON.stringify({
      variable_name: "Test Variable",
      variable_options_source: "text",
      initial_value: "some value",
    }),
    metadata_string: JSON.stringify({
      refreshRate: 0,
    }),
  };
  const gridItem3 = {
    i: "3",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "",
    args_string: JSON.stringify({
      some_arg: true,
      // eslint-disable-next-line
      some_arg2: "${Test Variable}",
      some_arg3: "some value",
    }),
    metadata_string: JSON.stringify({
      refreshRate: 0,
    }),
  };
  mockedDashboard.tabs[0].gridItems = [gridItem1, gridItem2, gridItem3];
  const gridItem = mockedDashboard.tabs[0].gridItems[1];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <>
          <TestingComponent
            gridItem={gridItem}
            gridItemIndex={1}
            mockHandleModalClose={mockHandleModalClose}
            mockSetGridItemMessage={mockSetGridItemMessage}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={mockUpdateTab}
          />
          <InputVariablePComponent />
        </>
      ),
      options: {
        initialDashboard: mockedDashboard,
        dashboards: updatedMockedDashboards,
        inDataViewerMode: true,
      },
    }),
  );

  await waitFor(async () => {
    expect(await screen.findByTestId("input-variables")).toHaveTextContent(
      JSON.stringify({
        "Test Variable": "some value",
      }),
    );
  });

  const variableNameInput = await screen.findByLabelText("Variable Name Input");
  fireEvent.change(variableNameInput, { target: { value: "Test Variable 2" } });

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        gridItem1,
        {
          args_string: JSON.stringify({
            variable_name: "Test Variable 2",
            variable_options_source: "text",
            initial_value: "some value",
          }),
          h: 20,
          i: "2",
          metadata_string: '{"refreshRate":0}',
          source: "Variable Input",
          w: 20,
          x: 0,
          y: 0,
        },
        {
          i: "3",
          x: 0,
          y: 0,
          w: 20,
          h: 20,
          source: "",
          args_string: JSON.stringify({
            some_arg: true,
            // eslint-disable-next-line
            some_arg2: "${Test Variable 2}",
            some_arg3: "some value",
          }),
          metadata_string: JSON.stringify({
            refreshRate: 0,
          }),
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
  expect(await screen.findByTestId("input-variables")).toHaveTextContent(
    JSON.stringify({
      "Test Variable 2": "some value",
    }),
  );
  expect(mockHandleModalClose).toHaveBeenCalledTimes(1);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(1);
});

test("Dashboard Viewer Modal Switch tabs", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockhandleModalClose = jest.fn();
  const mocksetGridItemMessage = jest.fn();
  const mocksetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: gridItem.source,
            gridItemI: gridItem.i,
            gridItemMetadataString: gridItem.metadata_string,
            gridItemArgsString: gridItem.args_string,
            gridItemIndex: 1,
          }}
        >
          <DataViewerModal
            showModal={true}
            handleModalClose={mockhandleModalClose}
            setGridItemMessage={mocksetGridItemMessage}
            setShowGridItemMessage={mocksetShowGridItemMessage}
          />
        </GridItemContext.Provider>
      ),
      options: {
        initialDashboard: userDashboard,
        inDataViewerMode: true,
      },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const visualizationTab = await screen.findByLabelText("visualizationTab");
  const settingsTab = await screen.findByLabelText("settingsTab");

  expect(visualizationTab).toHaveClass("active");
  expect(settingsTab).not.toHaveClass("active");
  fireEvent.click(await screen.findByText("Settings"));
  expect(settingsTab).toHaveClass("active");
  expect(visualizationTab).not.toHaveClass("active");
});

test("Dashboard Viewer Modal Map hides its layers list from Map Controls", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <>
          <TestingComponent
            gridItem={gridItem}
            mockHandleModalClose={mockHandleModalClose}
            mockSetGridItemMessage={mockSetGridItemMessage}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={mockUpdateTab}
          />
        </>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Map Visualization Card",
  );
  fireEvent.click(visualizationOption);

  const visualizationTabContent =
    await screen.findByLabelText("visualizationTab");
  const comboboxes = await within(visualizationTabContent).findAllByRole(
    "combobox",
  );
  const baseMapDropdown = comboboxes[1];
  await selectEvent.openMenu(baseMapDropdown);
  const baseMapOption = await screen.findByRole("option", {
    name: "World Light Gray Base",
  });
  expect(baseMapOption).toBeInTheDocument();
  fireEvent.click(baseMapOption);

  // A new map shows its layers list bottom right, as the old checkbox
  // defaulted to; the Map Controls section is where it is hidden now.
  fireEvent.click(
    within(visualizationTabContent).getByRole("button", {
      name: "Map Controls",
    }),
  );
  const mapControls = await screen.findByLabelText("Map Controls Settings");
  expect(within(mapControls).getByText("Bottom right")).toBeInTheDocument();
  await selectEvent.select(
    within(mapControls).getByLabelText("layers"),
    ["Hidden"],
    // The menu opens on the page body, outside the pane.
    { container: document.body },
  );

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          args_string: JSON.stringify({
            baseMap:
              "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer",
            layers: [],
            map_extent: { extent: "-10686671.12,4721671.57,4.5" },
            mapDrawing: {},
            mapSelection: {},
          }),
          h: 20,
          i: "1",
          id: 1,
          metadata_string: JSON.stringify({
            mapControls: { layers: "hidden" },
          }),
          source: "Map",
          uuid: "some-uuid-1",
          w: 20,
          x: 0,
          y: 0,
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
});

test("Dashboard Viewer Modal Map saves its Map Selection setting", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <>
          <TestingComponent
            gridItem={gridItem}
            mockHandleModalClose={mockHandleModalClose}
            mockSetGridItemMessage={mockSetGridItemMessage}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={mockUpdateTab}
          />
        </>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Map Visualization Card",
  );
  fireEvent.click(visualizationOption);

  const visualizationTabContent =
    await screen.findByLabelText("visualizationTab");
  const comboboxes = await within(visualizationTabContent).findAllByRole(
    "combobox",
  );
  const baseMapDropdown = comboboxes[1];
  await selectEvent.openMenu(baseMapDropdown);
  const baseMapOption = await screen.findByRole("option", {
    name: "World Light Gray Base",
  });
  expect(baseMapOption).toBeInTheDocument();
  fireEvent.click(baseMapOption);

  // Only the change from the defaults is saved.
  fireEvent.click(await screen.findByText("Map Selection"));
  fireEvent.click(
    await screen.findByLabelText("Selected feature Show in legend"),
  );

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenLastCalledWith([
    {
      gridItems: [
        {
          args_string: JSON.stringify({
            baseMap:
              "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer",
            layers: [],
            map_extent: { extent: "-10686671.12,4721671.57,4.5" },
            mapDrawing: {},
            mapSelection: { selectedFeature: { legend: true } },
          }),
          h: 20,
          i: "1",
          id: 1,
          metadata_string: "{}",
          source: "Map",
          uuid: "some-uuid-1",
          w: 20,
          x: 0,
          y: 0,
        },
      ],
      id: 1,
      name: "Tab 1",
    },
  ]);
});

test("Dashboard Viewer Modal Text Options", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockhandleModalClose = jest.fn();
  const mocksetGridItemMessage = jest.fn();
  const mocksetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <GridItemContext.Provider
          value={{
            gridItemSource: gridItem.source,
            gridItemI: gridItem.i,
            gridItemMetadataString: gridItem.metadata_string,
            gridItemArgsString: gridItem.args_string,
            gridItemIndex: 1,
          }}
        >
          <DataViewerModal
            showModal={true}
            handleModalClose={mockhandleModalClose}
            setGridItemMessage={mocksetGridItemMessage}
            setShowGridItemMessage={mocksetShowGridItemMessage}
          />
        </GridItemContext.Provider>
      ),
      options: {
        initialDashboard: userDashboard,
        inDataViewerMode: true,
      },
    }),
  );

  const visualizationTypeSelect = await screen.findByLabelText(
    "Search Visualization Type Button",
  );
  await userEvent.click(visualizationTypeSelect);
  const groupOption = await screen.findByText("Default");
  fireEvent.click(groupOption);

  const visualizationOption = await screen.findByLabelText(
    "Text Visualization Card",
  );
  fireEvent.click(visualizationOption);

  const textEditor = await screen.findByLabelText("textEditor");
  // eslint-disable-next-line
  await act(() => {
    fireEvent.input(textEditor, {
      target: {
        innerHTML: "<p>Hello world!</p>",
      },
    });
  });
  expect(await screen.findByText("Hello world!")).toBeInTheDocument();
});

test("Dashboard Viewer multi variable date range", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  mockedDashboard.tabs[0].gridItems[0] = mockedDateRangeVariable;
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  const LoadedComponent = createLoadedComponent({
    children: (
      <>
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
        <InputVariablePComponent />
      </>
    ),
    options: { initialDashboard: mockedDashboard },
  });

  const { rerender } = render(LoadedComponent);

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const startDateVariableInput = await screen.findByLabelText(
    "Start Date Variable Name Input",
  );
  const endDateVariableInput = await screen.findByLabelText(
    "End Date Variable Name Input",
  );
  expect(startDateVariableInput.value).toBe("Start Date");
  expect(endDateVariableInput.value).toBe("End Date");

  rerender(LoadedComponent);

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);
  expect(mockUpdateTab).toHaveBeenCalledWith([
    {
      gridItems: [mockedDateRangeVariable],
      id: 1,
      name: "Tab 1",
    },
  ]);

  await waitFor(async () => {
    expect(await screen.findByTestId("input-variables")).toHaveTextContent(
      JSON.stringify({
        "Test Variable": {
          "Start Date": "01/14/2026T00:00",
          "End Date": "01/16/2026T00:00",
        },
        "Start Date": "01/14/2026T00:00",
        "End Date": "01/16/2026T00:00",
      }),
    );
  });
});

test("Dashboard Viewer multi variable date range fails if duplicated variable names", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  mockedDashboard.tabs[0].gridItems[0] = mockedDateRangeVariable;
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  gridItem.args_string = JSON.stringify({
    variable_name: "Test Variable",
    variable_options_source: "date-range",
    "variable_options_source.metadata": {
      format: "MM/dd/yyyy'T 'HH:mm",
      startDateVariable: "Start Date",
      endDateVariable: "Start Date",
    },
    initial_value: {
      "Start Date": "01/14/2026 12:00 AM",
      "End Date": "01/16/2026 12:00 AM",
    },
  });
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  const LoadedComponent = createLoadedComponent({
    children: (
      <>
        <TestingComponent
          gridItem={gridItem}
          mockHandleModalClose={mockHandleModalClose}
          mockSetGridItemMessage={mockSetGridItemMessage}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
        <InputVariablePComponent />
      </>
    ),
    options: { initialDashboard: mockedDashboard },
  });

  render(LoadedComponent);

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);

  expect(
    await screen.findByText("Duplicate variable name(s) found: Start Date"),
  ).toBeInTheDocument();
});

test("Dashboard Viewer Modal Save in AppTour doesnt do anything", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockHandleModalClose = jest.fn();
  const mockSetGridItemMessage = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();
  const mockUpdateTab = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <AppTourContext.Provider
          value={{
            activeAppTour: true,
          }}
        >
          <TestingComponent
            gridItem={gridItem}
            mockHandleModalClose={mockHandleModalClose}
            mockSetGridItemMessage={mockSetGridItemMessage}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={mockUpdateTab}
          />
        </AppTourContext.Provider>
      ),
      options: { initialDashboard: mockedDashboard, inAppTour: true },
    }),
  );

  expect(await screen.findByText("Edit Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Visualization")).toBeInTheDocument();
  expect(await screen.findByText("Settings")).toBeInTheDocument();
  expect(mockUpdateTab).toHaveBeenCalledTimes(1); // useEffect for testing component

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);

  expect(mockUpdateTab).toHaveBeenCalledTimes(1);
  expect(mockHandleModalClose).toHaveBeenCalledTimes(0);
  expect(mockSetShowGridItemMessage).toHaveBeenCalledTimes(0);
});

describe("getAllVariableInputNames", () => {
  test("should return variable inputs from args", () => {
    const args = {
      variable_name: "Test Variable",
      variable_options_source: "text",
      initial_value: "Some Value",
    };
    const result = getAllVariableInputNames(args);
    expect(result).toEqual({
      default: "Test Variable",
    });
  });

  test("should return variable inputs from date-range args", () => {
    const args = {
      variable_name: "Date Range Variable",
      variable_options_source: "date-range",
      "variable_options_source.metadata": {
        format: "MM/dd/yyyy'T 'HH:mm",
        startDateVariable: "Start Dats",
        endDateVariable: "End Date",
      },
      initial_value: {
        "Start Dats": "01/06/2026 12:00 AM",
        "End Date": "01/24/2026 12:00 AM",
      },
    };
    const result = getAllVariableInputNames(args);
    expect(result).toEqual({
      default: "Date Range Variable",
      startDateVariable: "Start Dats",
      endDateVariable: "End Date",
    });
  });

  test("should return empty object for non-variable input args", () => {
    const args = {
      text: "Some text",
      font_size: 12,
    };
    const result = getAllVariableInputNames(args);
    expect(result).toEqual({});
  });
});

describe("updateVariableInputs", () => {
  test("should update variable inputs in args", () => {
    const oldArgs = {
      variable_name: "Date Range Variable",
      variable_options_source: "date-range",
      "variable_options_source.metadata": {
        format: "MM/dd/yyyy'T 'HH:mm",
        startDateVariable: "Start Dats",
        endDateVariable: "End Date",
      },
      initial_value: {
        "Start Dats": "02/06/2026 12:00 AM",
        "End Date": "01/24/2026 12:00 AM",
      },
    };

    const newArgs = {
      variable_name: "Date Range",
      variable_options_source: "date-range",
      "variable_options_source.metadata": {
        format: "MM/dd/yyyy'T 'HH:mm",
        startDateVariable: "Start Date",
        endDateVariable: "End Date",
      },
      initial_value: {
        "Start Date": "01/06/2026 12:00 AM",
        "End Date": "01/24/2026 12:00 AM",
      },
    };

    const gridItems = [
      {
        args_string: JSON.stringify(newArgs),
        h: 5,
        i: "1",
        source: "Variable Input",
        metadata_string: "{}",
        w: 32,
        x: 48,
        y: 1,
        id: 1125,
        uuid: "a4e09050-11ab-402d-b0b7-5c4d353c0296",
      },
      {
        // eslint-disable-next-line
        args_string: '{"text": "<p>${Date Range Variable}</p>"}',
        h: 20,
        i: "2",
        source: "Text",
        metadata_string: "{}",
        w: 20,
        x: 50,
        y: 9,
        id: 1145,
        uuid: "6526184d-e7a8-41d4-be3c-a728fad2fbed",
      },
      {
        // eslint-disable-next-line
        args_string: '{"text": "<p>${Start Dats}</p>"}',
        h: 40,
        i: "3",
        source: "Text",
        metadata_string: "{}",
        w: 46,
        x: 0,
        y: 0,
        id: 1130,
        uuid: "05edafb9-c2a7-4743-a73b-840d8704f096",
      },
    ];

    const variableInputValues = {
      "some other variable": "some unchanged value",
      "Start Dats": "01/06/2026 12:00 AM",
      "End Date": "01/24/2026 12:00 AM",
    };
    const mockSetVariableInputValue = jest.fn();

    const result = updateVariableInputs(
      oldArgs,
      newArgs,
      gridItems,
      variableInputValues,
      mockSetVariableInputValue,
    );

    expect(mockSetVariableInputValue).toHaveBeenCalledWith({
      "some other variable": "some unchanged value",
      "Date Range": {
        "End Date": "01/24/2026 12:00 AM",
        "Start Date": "01/06/2026 12:00 AM",
      },
      "End Date": "01/24/2026 12:00 AM",
      "Start Date": "01/06/2026 12:00 AM",
    });
    expect(result).toEqual([
      {
        args_string: JSON.stringify(newArgs),
        h: 5,
        i: "1",
        id: 1125,
        metadata_string: "{}",
        source: "Variable Input",
        uuid: "a4e09050-11ab-402d-b0b7-5c4d353c0296",
        w: 32,
        x: 48,
        y: 1,
      },
      {
        // eslint-disable-next-line
        args_string: '{"text":"<p>${Date Range}</p>"}',
        h: 20,
        i: "2",
        id: 1145,
        metadata_string: "{}",
        source: "Text",
        uuid: "6526184d-e7a8-41d4-be3c-a728fad2fbed",
        w: 20,
        x: 50,
        y: 9,
      },
      {
        // eslint-disable-next-line
        args_string: '{"text":"<p>${Start Date}</p>"}',
        h: 40,
        i: "3",
        id: 1130,
        metadata_string: "{}",
        source: "Text",
        uuid: "05edafb9-c2a7-4743-a73b-840d8704f096",
        w: 46,
        x: 0,
        y: 0,
      },
    ]);
  });
});

TestingComponent.propTypes = {
  gridItem: Proptypes.object.isRequired,
  gridItemIndex: Proptypes.number,
  mockHandleModalClose: Proptypes.func.isRequired,
  mockSetGridItemMessage: Proptypes.func.isRequired,
  mockSetShowGridItemMessage: Proptypes.func.isRequired,
  onTabUpdate: Proptypes.func.isRequired,
};

// --- Single-flag enforcement (U7) -----------------------------------------

const makeMapGridItem = ({ i, mapExtent, source = "Map" }) => ({
  id: Number(i),
  uuid: `some-uuid-${i}`,
  i,
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  source,
  args_string: JSON.stringify({
    baseMap:
      "https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer",
    layers: [],
    layerControl: true,
    map_extent: mapExtent,
  }),
  metadata_string: JSON.stringify({ refreshRate: 0 }),
});

const makeVariableGridItem = ({ i, variableName, value }) => ({
  id: Number(i),
  uuid: `some-uuid-${i}`,
  i,
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  source: "Variable Input",
  args_string: JSON.stringify({
    initial_value: value,
    variable_name: variableName,
    variable_options_source: "text",
  }),
  metadata_string: JSON.stringify({ refreshRate: 0 }),
});

const mapExtentOf = (gridItem) => JSON.parse(gridItem.args_string).map_extent;

const findGridItem = (tabs, i) => {
  for (const tab of tabs) {
    const found = tab.gridItems.find((gridItem) => gridItem.i === i);
    if (found) return found;
  }
  return undefined;
};

const flaggedExtent = (group) => ({
  extent: "-10686671.12,4721671.57,4.5",
  viewGroup: group,
  isGroupInitialExtent: true,
});

test("enforceSingleGroupInitialExtent clears the flag on a same-tab group member", () => {
  const saved = makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") });
  const sibling = makeMapGridItem({
    i: "2",
    mapExtent: flaggedExtent("Basin"),
  });
  const tabs = [{ id: 1, name: "Tab 1", gridItems: [saved, sibling] }];

  const result = enforceSingleGroupInitialExtent(tabs, "Basin", saved);

  expect(mapExtentOf(findGridItem(result, "1"))).toEqual(
    flaggedExtent("Basin"),
  );
  expect(mapExtentOf(findGridItem(result, "2"))).toEqual({
    extent: "-10686671.12,4721671.57,4.5",
    viewGroup: "Basin",
  });
});

test("enforceSingleGroupInitialExtent clears the flag on a group member on another tab", () => {
  const saved = makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") });
  const crossTab = makeMapGridItem({
    i: "2",
    mapExtent: flaggedExtent("Basin"),
  });
  const tabs = [
    { id: 1, name: "Tab 1", gridItems: [saved] },
    { id: 2, name: "Tab 2", gridItems: [crossTab] },
  ];

  const result = enforceSingleGroupInitialExtent(tabs, "Basin", saved);

  expect(mapExtentOf(findGridItem(result, "1"))).toEqual(
    flaggedExtent("Basin"),
  );
  expect(
    mapExtentOf(findGridItem(result, "2")).isGroupInitialExtent,
  ).toBeUndefined();
  expect(mapExtentOf(findGridItem(result, "2")).viewGroup).toBe("Basin");
});

test("enforceSingleGroupInitialExtent leaves a map in a different group alone", () => {
  const saved = makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") });
  const otherGroup = makeMapGridItem({
    i: "2",
    mapExtent: flaggedExtent("Other"),
  });
  const pluginMap = makeMapGridItem({
    i: "3",
    mapExtent: flaggedExtent("Basin"),
    source: "plugin_source",
  });
  const tabs = [
    { id: 1, name: "Tab 1", gridItems: [saved, otherGroup, pluginMap] },
  ];

  const result = enforceSingleGroupInitialExtent(tabs, "Basin", saved);

  expect(mapExtentOf(findGridItem(result, "2"))).toEqual(
    flaggedExtent("Other"),
  );
  // A plugin-supplied map never seeds a group, so it is not rewritten either.
  expect(findGridItem(result, "3")).toBe(pluginMap);
});

test("enforceSingleGroupInitialExtent touches nothing when the saved map has no group", () => {
  const saved = makeMapGridItem({
    i: "1",
    mapExtent: { extent: "-10686671.12,4721671.57,4.5" },
  });
  const flagged = makeMapGridItem({
    i: "2",
    mapExtent: flaggedExtent("Basin"),
  });
  const tabs = [{ id: 1, name: "Tab 1", gridItems: [saved, flagged] }];

  expect(enforceSingleGroupInitialExtent(tabs, undefined, saved)).toBe(tabs);
  expect(enforceSingleGroupInitialExtent(tabs, "   ", saved)).toBe(tabs);
});

test("clearGroupInitialExtent preserves every legacy map extent shape", () => {
  // A bare string cannot carry a flag.
  expect(clearGroupInitialExtent("1,2,3")).toBe("1,2,3");
  expect(clearGroupInitialExtent(null)).toBe(null);

  // An unflagged object is handed back by identity.
  const unflagged = { extent: "1,2,3", viewGroup: "Basin" };
  expect(clearGroupInitialExtent(unflagged)).toBe(unflagged);

  // The flat shape the editor emits.
  expect(
    clearGroupInitialExtent({
      extent: "1,2,3",
      variable: "Extent",
      viewGroup: "Basin",
      isGroupInitialExtent: true,
    }),
  ).toEqual({ extent: "1,2,3", variable: "Extent", viewGroup: "Basin" });

  // The doubly nested legacy shape.
  expect(
    clearGroupInitialExtent({
      extent: {
        extent: "1,2,3",
        viewGroup: "Basin",
        isGroupInitialExtent: true,
      },
    }),
  ).toEqual({ extent: { extent: "1,2,3", viewGroup: "Basin" } });
});

test("clearGridItemGroupInitialExtent leaves unparseable and non-map grid items alone", () => {
  const broken = { source: "Map", args_string: "{not json" };
  expect(clearGridItemGroupInitialExtent(broken)).toBe(broken);

  const notAMap = {
    source: "plugin_source",
    args_string: JSON.stringify({ map_extent: flaggedExtent("Basin") }),
  };
  expect(clearGridItemGroupInitialExtent(notAMap)).toBe(notAMap);
});

test("Dashboard Viewer save clears duplicate group initial extents across every tab", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  mockedDashboard.tabs = [
    {
      id: 1,
      name: "Tab 1",
      gridItems: [
        makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") }),
        makeMapGridItem({ i: "2", mapExtent: flaggedExtent("Basin") }),
        makeMapGridItem({ i: "3", mapExtent: flaggedExtent("Other") }),
        makeVariableGridItem({
          i: "4",
          variableName: "Tab One Variable",
          value: "one",
        }),
      ],
    },
    {
      id: 2,
      name: "Tab 2",
      gridItems: [
        makeMapGridItem({ i: "5", mapExtent: flaggedExtent("Basin") }),
        makeVariableGridItem({
          i: "6",
          variableName: "Tab Two Variable",
          value: "two",
        }),
      ],
    },
  ];
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockUpdateTab = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <>
          <TestingComponent
            gridItem={gridItem}
            gridItemIndex={0}
            mockHandleModalClose={jest.fn()}
            mockSetGridItemMessage={jest.fn()}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={mockUpdateTab}
          />
          <InputVariablePComponent />
        </>
      ),
      options: { initialDashboard: mockedDashboard },
    }),
  );

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);

  await waitFor(() => {
    expect(mockSetShowGridItemMessage).toHaveBeenCalledWith(true);
  });

  const savedTabs = mockUpdateTab.mock.calls.at(-1)[0];
  // The saved map keeps its flag.
  expect(mapExtentOf(findGridItem(savedTabs, "1")).isGroupInitialExtent).toBe(
    true,
  );
  // A same-tab member of the same group gives its flag up...
  expect(
    mapExtentOf(findGridItem(savedTabs, "2")).isGroupInitialExtent,
  ).toBeUndefined();
  expect(mapExtentOf(findGridItem(savedTabs, "2")).viewGroup).toBe("Basin");
  // ...and so does a member on another tab.
  expect(
    mapExtentOf(findGridItem(savedTabs, "5")).isGroupInitialExtent,
  ).toBeUndefined();
  expect(mapExtentOf(findGridItem(savedTabs, "5")).viewGroup).toBe("Basin");
  // A map in a different group is untouched.
  expect(mapExtentOf(findGridItem(savedTabs, "3")).isGroupInitialExtent).toBe(
    true,
  );

  // Regression guard for the whole-tab-set write: rebuilding the variable
  // input values from only the active tab would blank "Tab Two Variable".
  expect(await screen.findByTestId("input-variables")).toHaveTextContent(
    JSON.stringify({
      "Tab One Variable": "one",
      "Tab Two Variable": "two",
    }),
  );
});

test("Dashboard Viewer save of an ungrouped map touches no other grid item", async () => {
  const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
  mockedDashboard.tabs = [
    {
      id: 1,
      name: "Tab 1",
      gridItems: [
        makeMapGridItem({
          i: "1",
          mapExtent: { extent: "-10686671.12,4721671.57,4.5" },
        }),
        makeMapGridItem({ i: "2", mapExtent: flaggedExtent("Basin") }),
      ],
    },
    {
      id: 2,
      name: "Tab 2",
      gridItems: [
        makeMapGridItem({ i: "3", mapExtent: flaggedExtent("Basin") }),
      ],
    },
  ];
  const gridItem = mockedDashboard.tabs[0].gridItems[0];
  const mockUpdateTab = jest.fn();
  const mockSetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <TestingComponent
          gridItem={gridItem}
          gridItemIndex={0}
          mockHandleModalClose={jest.fn()}
          mockSetGridItemMessage={jest.fn()}
          mockSetShowGridItemMessage={mockSetShowGridItemMessage}
          onTabUpdate={mockUpdateTab}
        />
      ),
      options: { initialDashboard: mockedDashboard },
    }),
  );

  const dataviewerSaveButton = await screen.findByLabelText(
    "dataviewer-save-button",
  );
  fireEvent.click(dataviewerSaveButton);

  await waitFor(() => {
    expect(mockSetShowGridItemMessage).toHaveBeenCalledWith(true);
  });

  const savedTabs = mockUpdateTab.mock.calls.at(-1)[0];
  // The map saved has no group, so nothing else on any tab is rewritten --
  // the other two keep their flags even though they share a group.
  expect(findGridItem(savedTabs, "2").args_string).toBe(
    mockedDashboard.tabs[0].gridItems[1].args_string,
  );
  expect(findGridItem(savedTabs, "3").args_string).toBe(
    mockedDashboard.tabs[1].gridItems[0].args_string,
  );
});

// --- Saving under a TabContext that cannot sweep every tab -----------------

// The popup modal and the popup layout editor mount the reused dashboard
// layout under a synthetic single-tab TabContext that supplies no `updateTabs`
// -- reaching the whole-tab-list sweep from in there used to throw.
const ShimmedTabProvider = ({
  gridItems,
  activeTabId,
  onUpdateTab,
  outsideGridItems,
  otherTabs = [],
  children,
}) => {
  const tab = { id: activeTabId, name: "popup", gridItems };
  const value = {
    tabs: [tab, ...otherTabs],
    activeTabId,
    getActiveTab: () => tab,
    getTab: () => tab,
    updateTab: onUpdateTab,
    outsideGridItems,
    // No `updateTabs`: the shim owns exactly one tab.
  };

  return <TabContext.Provider value={value}>{children}</TabContext.Provider>;
};

ShimmedTabProvider.propTypes = {
  gridItems: Proptypes.array.isRequired,
  activeTabId: Proptypes.any.isRequired,
  onUpdateTab: Proptypes.func.isRequired,
  outsideGridItems: Proptypes.array,
  otherTabs: Proptypes.array,
  children: Proptypes.node,
};

const renderInShimmedTab = async ({ gridItems, activeTabId, onUpdateTab }) => {
  const mockSetShowGridItemMessage = jest.fn();

  render(
    createLoadedComponent({
      children: (
        <ShimmedTabProvider
          gridItems={gridItems}
          activeTabId={activeTabId}
          onUpdateTab={onUpdateTab}
        >
          <TestingComponent
            gridItem={gridItems[0]}
            gridItemIndex={0}
            mockHandleModalClose={jest.fn()}
            mockSetGridItemMessage={jest.fn()}
            mockSetShowGridItemMessage={mockSetShowGridItemMessage}
            onTabUpdate={jest.fn()}
          />
        </ShimmedTabProvider>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  fireEvent.click(await screen.findByLabelText("dataviewer-save-button"));

  await waitFor(() => {
    expect(mockSetShowGridItemMessage).toHaveBeenCalledWith(true);
  });
};

test("saving a grouped map inside a popup layout strips the group and skips the sweep", async () => {
  const onUpdateTab = jest.fn();

  await renderInShimmedTab({
    gridItems: [makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") })],
    activeTabId: POPUP_TAB_ID,
    onUpdateTab,
  });

  // The single-tab write is taken, so the missing `updateTabs` is never called.
  expect(onUpdateTab).toHaveBeenCalledTimes(1);
  const [tabId, updates] = onUpdateTab.mock.calls.at(-1);
  expect(tabId).toBe(POPUP_TAB_ID);

  // A popup map can never join a group, so a value stored before that
  // exclusion existed is scrubbed out of the saved args (R27).
  expect(mapExtentOf(updates.gridItems[0])).toStrictEqual({
    extent: "-10686671.12,4721671.57,4.5",
  });
});

test("saving an ungrouped map inside a popup layout rewrites nothing", async () => {
  const onUpdateTab = jest.fn();
  const ungrouped = { extent: "-10686671.12,4721671.57,4.5" };

  await renderInShimmedTab({
    gridItems: [makeMapGridItem({ i: "1", mapExtent: ungrouped })],
    activeTabId: POPUP_TAB_ID,
    onUpdateTab,
  });

  expect(onUpdateTab).toHaveBeenCalledTimes(1);
  const [tabId, updates] = onUpdateTab.mock.calls.at(-1);
  expect(tabId).toBe(POPUP_TAB_ID);

  // There is nothing to strip, so the scrub hands the extent straight back by
  // identity and the args the editor emitted are saved untouched -- no group
  // keys are invented on the way through, and nothing else is disturbed.
  const savedArgs = JSON.parse(updates.gridItems[0].args_string);
  expect(savedArgs.map_extent).toStrictEqual(ungrouped);
  expect(savedArgs).not.toHaveProperty("map_extent.viewGroup");
  expect(savedArgs).not.toHaveProperty("map_extent.isGroupInitialExtent");
  expect(savedArgs.layerControl).toBe(true);
});

test("saving a grouped map falls back to the single-tab write when updateTabs is missing", async () => {
  const onUpdateTab = jest.fn();

  await renderInShimmedTab({
    gridItems: [makeMapGridItem({ i: "1", mapExtent: flaggedExtent("Basin") })],
    activeTabId: 1,
    onUpdateTab,
  });

  expect(onUpdateTab).toHaveBeenCalledTimes(1);
  const [tabId, updates] = onUpdateTab.mock.calls.at(-1);
  expect(tabId).toBe(1);
  // Outside a popup the group settings are kept as saved; only the sweep --
  // which this context cannot perform -- is skipped.
  expect(mapExtentOf(updates.gridItems[0])).toStrictEqual(
    flaggedExtent("Basin"),
  );
});

describe("updateVariableInputs renames sliced references", () => {
  test("keeps each slice and renames every occurrence", () => {
    const oldArgs = {
      variable_name: "Site",
      variable_options_source: "text",
      initial_value: "123abc",
    };
    const newArgs = { ...oldArgs, variable_name: "Station" };
    const gridItems = [
      {
        args_string: JSON.stringify(newArgs),
        source: "Variable Input",
        metadata_string: "{}",
      },
      {
        args_string: JSON.stringify({
          // eslint-disable-next-line no-template-curly-in-string
          text: "${Site} ${Site:0:3} ${Site: -2} ${Sites} ${Site:-1}",
        }),
        source: "Text",
        metadata_string: "{}",
      },
    ];

    const result = updateVariableInputs(
      oldArgs,
      newArgs,
      gridItems,
      { Site: "123abc" },
      jest.fn(),
    );

    // `${Sites}` names another input and `${Site:-1}` is not a slice, so
    // neither is touched.
    expect(JSON.parse(result[1].args_string).text).toBe(
      // eslint-disable-next-line no-template-curly-in-string
      "${Station} ${Station:0:3} ${Station: -2} ${Sites} ${Site:-1}",
    );
  });
});

test("updateVariableInputs leaves a reference to a variable the input dropped", () => {
  const oldArgs = {
    variable_name: "Range",
    variable_options_source: "date-range",
    "variable_options_source.metadata": { startDateVariable: "Start" },
  };
  const newArgs = { variable_name: "Range", variable_options_source: "text" };
  const gridItems = [
    {
      // eslint-disable-next-line no-template-curly-in-string
      args_string: JSON.stringify({ text: "${Start:0:2}" }),
      source: "Text",
      metadata_string: "{}",
    },
  ];

  const result = updateVariableInputs(
    oldArgs,
    newArgs,
    gridItems,
    {},
    jest.fn(),
  );

  // eslint-disable-next-line no-template-curly-in-string
  expect(JSON.parse(result[0].args_string).text).toBe("${Start:0:2}");
});

test("updateVariableInputs renames a name two keys share by its first key", () => {
  const oldArgs = {
    variable_name: "Range",
    variable_options_source: "date-range",
    "variable_options_source.metadata": { startDateVariable: "Range" },
  };
  const newArgs = {
    variable_name: "Window",
    variable_options_source: "date-range",
    "variable_options_source.metadata": { startDateVariable: "Begin" },
  };
  const gridItems = [
    {
      // eslint-disable-next-line no-template-curly-in-string
      args_string: JSON.stringify({ text: "${Range:0:2}" }),
      source: "Text",
      metadata_string: "{}",
    },
  ];

  const result = updateVariableInputs(
    oldArgs,
    newArgs,
    gridItems,
    {},
    jest.fn(),
  );

  // `default` (the input's own name) comes first, so it decides the rename.
  // eslint-disable-next-line no-template-curly-in-string
  expect(JSON.parse(result[0].args_string).text).toBe("${Window:0:2}");
});

test("updateVariableInputs leaves a reference to another input whose name looks like a slice", () => {
  const oldArgs = { variable_name: "Ratio", variable_options_source: "text" };
  const newArgs = { ...oldArgs, variable_name: "Scale" };
  const gridItems = [
    {
      args_string: JSON.stringify({
        // eslint-disable-next-line no-template-curly-in-string
        text: "${Ratio:4} ${Ratio:0:2} ${Ratio}",
      }),
      source: "Text",
      metadata_string: "{}",
    },
  ];

  const result = updateVariableInputs(
    oldArgs,
    newArgs,
    gridItems,
    { Ratio: "abcdef", "Ratio:4": "x" },
    jest.fn(),
  );

  // `${Ratio:4}` is the input named `Ratio:4`, not a slice of Ratio.
  expect(JSON.parse(result[0].args_string).text).toBe(
    // eslint-disable-next-line no-template-curly-in-string
    "${Ratio:4} ${Scale:0:2} ${Scale}",
  );
});

test("a tile with a secret arg saves it blank, with the secret entered left pending", async () => {
  const SECRET = "typed-tile-s3cret";
  const argsString = JSON.stringify({ station: "A", api_key: "" });
  const dashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const gridItem = {
    id: 1,
    uuid: "secret-tile-uuid",
    i: "1",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "secret_plugin",
    args_string: argsString,
    metadata_string: "{}",
  };
  dashboards.dashboards[0].tabs[0].gridItems = [gridItem];
  const onTabUpdate = jest.fn();
  const handleModalClose = jest.fn();

  const Tabs = () => {
    const { tabs } = useContext(TabContext);
    useEffect(() => onTabUpdate(tabs), [tabs]);
    const { pendingSecrets } = useContext(LayoutContext);
    return (
      <p data-testid="pending">
        {JSON.stringify(
          Object.values(pendingSecrets).map(({ tile, arg }) => [tile, arg]),
        )}
      </p>
    );
  };

  render(
    createLoadedComponent({
      children: (
        <>
          <Tabs />
          <GridItemContext.Provider
            value={{
              gridItemSource: gridItem.source,
              gridItemI: gridItem.i,
              gridItemMetadataString: gridItem.metadata_string,
              gridItemArgsString: gridItem.args_string,
              gridItemUUID: gridItem.uuid,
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
        </>
      ),
      options: {
        dashboards,
        visualizations: [
          {
            label: "Secret Group",
            options: [
              {
                source: "secret_plugin",
                value: "secret_value",
                label: "Secret Plugin",
                args: { station: "text", api_key: "secret" },
                type: "text",
                tags: [],
                description: "",
              },
            ],
          },
        ],
      },
    }),
  );

  await userEvent.type(await screen.findByLabelText("Api Key Input"), SECRET);
  // Pressing Save takes the focus, which commits the secret typed.
  await userEvent.click(await screen.findByLabelText("dataviewer-save-button"));

  await waitFor(() => expect(handleModalClose).toHaveBeenCalledTimes(1));
  expect(
    screen.queryByText("All arguments must be filled out before saving"),
  ).not.toBeInTheDocument();
  const savedTile = onTabUpdate.mock.calls.at(-1)[0][0].gridItems[0];
  expect(JSON.parse(savedTile.args_string)).toEqual({
    station: "A",
    api_key: "",
  });
  expect(JSON.stringify(onTabUpdate.mock.calls)).not.toContain(SECRET);
  expect(screen.getByTestId("pending")).toHaveTextContent(
    JSON.stringify([["secret-tile-uuid", "api_key"]]),
  );
});

describe("a secret entered in a tile's editor follows the editor", () => {
  const SECRET = "typed-tile-s3cret";
  const secretPlugin = (source, label, args) => ({
    source,
    value: `${source}_value`,
    label,
    args,
    type: "text",
    tags: [],
    description: "",
  });
  const visualizations = [
    {
      label: "Secret Group",
      options: [
        secretPlugin("secret_plugin", "Secret Plugin", {
          station: "text",
          api_key: "secret",
        }),
        secretPlugin("other_secret_plugin", "Other Secret Plugin", {
          api_key: "secret",
        }),
      ],
    },
  ];
  const secretTile = {
    id: 1,
    uuid: "secret-tile-uuid",
    i: "1",
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "secret_plugin",
    args_string: JSON.stringify({ station: "A", api_key: "" }),
    metadata_string: "{}",
  };

  // The dashboard's first tile, a button opening its editor and one saving
  // the dashboard, and what is pending, as [plugin, set or clear].
  const Dashboard = () => {
    const [editing, setEditing] = useState(false);
    const { tabs } = useContext(TabContext);
    const { pendingSecrets, saveLayoutContext } = useContext(LayoutContext);
    const tile = tabs[0].gridItems[0];
    return (
      <>
        <p data-testid="pending">
          {JSON.stringify(
            Object.values(pendingSecrets).map(({ source, value }) => [
              source,
              value === null ? "clear" : "set",
            ]),
          )}
        </p>
        <button onClick={() => setEditing(true)}>Edit tile</button>
        <button onClick={() => saveLayoutContext({ tabs })}>
          Save dashboard
        </button>
        {editing && (
          <GridItemContext.Provider
            value={{
              gridItemSource: tile.source,
              gridItemI: tile.i,
              gridItemMetadataString: tile.metadata_string,
              gridItemArgsString: tile.args_string,
              gridItemUUID: tile.uuid,
              gridItemIndex: 0,
            }}
          >
            <DataViewerModal
              showModal={true}
              handleModalClose={() => setEditing(false)}
              setGridItemMessage={jest.fn()}
              setShowGridItemMessage={jest.fn()}
            />
          </GridItemContext.Provider>
        )}
      </>
    );
  };

  const pending = () => JSON.parse(screen.getByTestId("pending").textContent);

  const showDashboard = async () => {
    const dashboards = JSON.parse(JSON.stringify(mockedDashboards));
    const dashboard = dashboards.dashboards[0];
    dashboard.tabs[0].gridItems = [secretTile];
    const saves = [];
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/dashboards/update/",
        async (req, res, ctx) => {
          const body = await req.json();
          saves.push(body);
          return res(
            ctx.status(200),
            ctx.json({
              success: true,
              updated_dashboard: {
                ...dashboard,
                tabs: body.tabs,
                storedSecrets: [],
              },
            }),
          );
        },
      ),
    );
    render(
      createLoadedComponent({
        children: <Dashboard />,
        options: { dashboards, visualizations },
      }),
    );
    await screen.findByText("Edit tile");
    return saves;
  };

  const openEditor = async () => {
    await userEvent.click(screen.getByText("Edit tile"));
    return await screen.findByLabelText("DataViewer Modal");
  };

  const enterSecret = async () => {
    await userEvent.type(await screen.findByLabelText("Api Key Input"), SECRET);
    await userEvent.click(screen.getByLabelText("Apply Api Key"));
    expect(pending()).toEqual([["secret_plugin", "set"]]);
  };

  const switchPlugin = async () => {
    const comboboxes = await screen.findAllByRole("combobox");
    await userEvent.click(comboboxes[0]);
    fireEvent.click(await screen.findByText("Other Secret Plugin"));
    // The other plugin has no secret yet: an empty field.
    expect(
      await screen.findByPlaceholderText("Enter the secret"),
    ).toBeInTheDocument();
  };

  const closeEditor = async () => {
    await userEvent.click(screen.getByLabelText("dataviewer-close-button"));
    await waitFor(() =>
      expect(
        screen.queryByLabelText("DataViewer Modal"),
      ).not.toBeInTheDocument(),
    );
  };

  const saveEditor = async () => {
    await userEvent.click(screen.getByLabelText("dataviewer-save-button"));
    await waitFor(() =>
      expect(
        screen.queryByLabelText("DataViewer Modal"),
      ).not.toBeInTheDocument(),
    );
  };

  test("closing the editor without saving discards it, and the dashboard's save sends none", async () => {
    const saves = await showDashboard();
    await openEditor();
    await enterSecret();

    await closeEditor();
    expect(pending()).toEqual([]);

    await userEvent.click(screen.getByText("Save dashboard"));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0]).not.toHaveProperty("secretChanges");
    expect(JSON.stringify(saves)).not.toContain(SECRET);
  });

  test("saving the editor keeps it pending until the dashboard's save sends it", async () => {
    const saves = await showDashboard();
    await openEditor();
    await enterSecret();

    await saveEditor();
    expect(pending()).toEqual([["secret_plugin", "set"]]);

    await userEvent.click(screen.getByText("Save dashboard"));
    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].secretChanges).toEqual([
      { tile: "secret-tile-uuid", layer: "", arg: "api_key", value: SECRET },
    ]);
    await waitFor(() => expect(pending()).toEqual([]));
  });

  test("switching the plugin and closing the editor keeps the secret entered before", async () => {
    await showDashboard();
    await openEditor();
    await enterSecret();
    await saveEditor();

    await openEditor();
    await switchPlugin();
    await closeEditor();

    expect(pending()).toEqual([["secret_plugin", "set"]]);
  });

  test("a secret entered for the plugin the tile had is discarded when the tile is saved with another", async () => {
    await showDashboard();
    await openEditor();
    await enterSecret();
    await saveEditor();

    await openEditor();
    await switchPlugin();
    expect(pending()).toEqual([["secret_plugin", "set"]]);
    await saveEditor();

    expect(pending()).toEqual([]);
  });

  test("closing the editor brings back a secret its Undo discarded", async () => {
    await showDashboard();
    await openEditor();
    await enterSecret();
    await saveEditor();

    await openEditor();
    await userEvent.click(await screen.findByLabelText("Undo Api Key"));
    expect(pending()).toEqual([]);
    await closeEditor();

    expect(pending()).toEqual([["secret_plugin", "set"]]);
  });
});

/* eslint-disable no-template-curly-in-string */
describe("a tile with an optional arg", () => {
  const chartOptions = ({
    args = { network: "text", area: "text" },
    optionalArgs = ["area"],
  } = {}) => [
    {
      label: "Charts",
      options: [
        {
          source: "network_chart",
          value: "network_chart_value",
          label: "Network Chart",
          args,
          optional_args: optionalArgs,
          type: "text",
          tags: [],
          description: "",
        },
      ],
    },
  ];

  // Opens the editor on a saved network chart tile, recording each data
  // request's body and each save of the tabs. `plugin` overrides the chart
  // plugin's args and optional args.
  const renderEditor = (args, plugin) => {
    const visualizations = chartOptions(plugin);
    const dashboards = JSON.parse(JSON.stringify(mockedDashboards));
    const gridItem = {
      id: 1,
      uuid: "chart-tile-uuid",
      i: "1",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "network_chart",
      args_string: JSON.stringify(args),
      metadata_string: "{}",
    };
    dashboards.dashboards[0].tabs[0].gridItems = [gridItem];
    const requests = [];
    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/visualizations/get/",
        async (req, res, ctx) => {
          requests.push(await req.json());
          return res(
            ctx.status(200),
            ctx.json({ success: true, viz_type: "text", data: { text: "t" } }),
          );
        },
      ),
    );
    const onTabUpdate = jest.fn();
    const handleModalClose = jest.fn();
    const Tabs = () => {
      const { tabs } = useContext(TabContext);
      useEffect(() => onTabUpdate(tabs), [tabs]);
      return null;
    };

    render(
      createLoadedComponent({
        children: (
          <>
            <Tabs />
            <GridItemContext.Provider
              value={{
                gridItemSource: gridItem.source,
                gridItemI: gridItem.i,
                gridItemMetadataString: gridItem.metadata_string,
                gridItemArgsString: gridItem.args_string,
                gridItemUUID: gridItem.uuid,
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
          </>
        ),
        options: { dashboards, visualizations },
      }),
    );
    return { requests, onTabUpdate, handleModalClose };
  };

  test("labels the optional arg, previews it empty, and saves it blank", async () => {
    const { requests, onTabUpdate, handleModalClose } = renderEditor({
      network: "Willamette",
      area: "${Area}",
    });

    expect(
      await screen.findByLabelText("Area (optional) Input"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Network Input")).toBeInTheDocument();
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].args).toEqual({ network: "Willamette", area: "" });

    await userEvent.clear(screen.getByLabelText("Area (optional) Input"));
    await userEvent.click(
      await screen.findByLabelText("dataviewer-save-button"),
    );

    await waitFor(() => expect(handleModalClose).toHaveBeenCalledTimes(1));
    expect(
      screen.queryByText("All arguments must be filled out before saving"),
    ).not.toBeInTheDocument();
    const savedTile = onTabUpdate.mock.calls.at(-1)[0][0].gridItems[0];
    expect(JSON.parse(savedTile.args_string)).toEqual({
      network: "Willamette",
      area: "",
    });
  });

  test("still refuses to save a blank required arg", async () => {
    const { handleModalClose } = renderEditor({ network: "", area: "" });

    await userEvent.click(
      await screen.findByLabelText("dataviewer-save-button"),
    );

    expect(
      await screen.findByText("All arguments must be filled out before saving"),
    ).toBeInTheDocument();
    expect(handleModalClose).not.toHaveBeenCalled();
  });

  test("refuses to save a required date the author cleared", async () => {
    const { onTabUpdate, handleModalClose } = renderEditor(
      { network: "Willamette", area: "", start_date: "2026-11-01" },
      { args: { network: "text", area: "text", start_date: "date" } },
    );

    await userEvent.clear(await screen.findByLabelText("Start Date"));
    await userEvent.click(
      await screen.findByLabelText("dataviewer-save-button"),
    );

    expect(
      await screen.findByText("All arguments must be filled out before saving"),
    ).toBeInTheDocument();
    expect(handleModalClose).not.toHaveBeenCalled();
    const savedTile = onTabUpdate.mock.calls.at(-1)[0][0].gridItems[0];
    expect(JSON.parse(savedTile.args_string).start_date).toBe("2026-11-01");
  });

  test("saves an optional date the author cleared as blank", async () => {
    const { onTabUpdate, handleModalClose } = renderEditor(
      { network: "Willamette", start_date: "2026-11-01" },
      {
        args: { network: "text", start_date: "date" },
        optionalArgs: ["start_date"],
      },
    );

    await userEvent.clear(
      await screen.findByLabelText("Start Date (optional)"),
    );
    await userEvent.click(
      await screen.findByLabelText("dataviewer-save-button"),
    );

    await waitFor(() => expect(handleModalClose).toHaveBeenCalledTimes(1));
    const savedTile = onTabUpdate.mock.calls.at(-1)[0][0].gridItems[0];
    expect(JSON.parse(savedTile.args_string)).toEqual({
      network: "Willamette",
      start_date: "",
    });
  });
});
/* eslint-enable no-template-curly-in-string */

describe("Variable Inputs that share a name", () => {
  const textInput = (name, initialValue, i = "1") => ({
    i,
    x: 0,
    y: 0,
    w: 20,
    h: 20,
    source: "Variable Input",
    args_string: JSON.stringify({
      variable_name: name,
      show_label: true,
      variable_options_source: "text",
      initial_value: initialValue,
    }),
    metadata_string: "{}",
  });
  const textTile = (text, i) => ({
    ...textInput("", "", i),
    source: "Text",
    args_string: JSON.stringify({ text }),
  });

  // Edits the first tile, on a dashboard whose own tab holds `dashboardItems`.
  const renameFirstTile = async ({
    gridItems,
    outsideGridItems,
    otherTabs,
    dashboardItems = [],
    name,
  }) => {
    const dashboard = JSON.parse(JSON.stringify(userDashboard));
    dashboard.tabs[0].gridItems = dashboardItems;
    const onUpdateTab = jest.fn();
    render(
      createLoadedComponent({
        children: (
          <ShimmedTabProvider
            gridItems={gridItems}
            activeTabId={POPUP_TAB_ID}
            onUpdateTab={onUpdateTab}
            outsideGridItems={outsideGridItems}
            otherTabs={otherTabs}
          >
            <TestingComponent
              gridItem={gridItems[0]}
              mockHandleModalClose={jest.fn()}
              mockSetGridItemMessage={jest.fn()}
              mockSetShowGridItemMessage={jest.fn()}
              onTabUpdate={jest.fn()}
            />
            <InputVariablePComponent />
          </ShimmedTabProvider>
        ),
        options: {
          initialDashboard: dashboard,
          dashboards: { dashboards: [dashboard] },
          inDataViewerMode: true,
        },
      }),
    );
    fireEvent.change(await screen.findByLabelText("Variable Name Input"), {
      target: { value: name },
    });
    fireEvent.click(screen.getByLabelText("dataviewer-save-button"));
    return onUpdateTab;
  };

  test.each([
    ["outside its popup", (tile) => ({ outsideGridItems: [tile] })],
    [
      "on another tab",
      (tile) => ({ otherTabs: [{ id: 2, name: "Tab 2", gridItems: [tile] }] }),
    ],
  ])("an input takes a name used %s, and its value", async (_, elsewhere) => {
    const shared = textInput("Station", "current");
    const onUpdateTab = await renameFirstTile({
      gridItems: [textInput("Mine", "my default")],
      ...elsewhere(shared),
      dashboardItems: [shared],
      name: "Station",
    });

    await waitFor(() => expect(onUpdateTab).toHaveBeenCalledTimes(1));
    const [, { gridItems }] = onUpdateTab.mock.calls[0];
    expect(JSON.parse(gridItems[0].args_string).variable_name).toBe("Station");
    expect(
      JSON.parse(screen.getByTestId("input-variables").textContent),
    ).toEqual({ Station: "current" });
  });

  test("an input is refused a name used outside its popup with other settings", async () => {
    const onUpdateTab = await renameFirstTile({
      gridItems: [textInput("Mine", "my default")],
      outsideGridItems: [mockedDateRangeVariable],
      name: "Start Date",
    });

    expect(
      await screen.findByText(
        /^Start Date is already used by another variable input with different settings/,
      ),
    ).toBeInTheDocument();
    expect(onUpdateTab).not.toHaveBeenCalled();
  });

  test("a tab's visualizations follow a rename even if a popup on it has the old name", async () => {
    const onUpdateTab = await renameFirstTile({
      gridItems: [
        textInput("Site", "a"),
        // eslint-disable-next-line no-template-curly-in-string
        textTile("${Site}", "2"),
        {
          ...textInput("", "", "3"),
          source: "Map",
          args_string: JSON.stringify({
            layers: [{ popupConfig: { gridItems: [textInput("Site", "a")] } }],
          }),
        },
      ],
      name: "Station",
    });

    await waitFor(() => expect(onUpdateTab).toHaveBeenCalledTimes(1));
    const [, { gridItems }] = onUpdateTab.mock.calls[0];
    // eslint-disable-next-line no-template-curly-in-string
    expect(JSON.parse(gridItems[1].args_string).text).toBe("${Station}");
  });

  test("a name only a map field sets is still refused", async () => {
    const onUpdateTab = await renameFirstTile({
      gridItems: [textInput("Mine", "my default")],
      dashboardItems: [
        {
          ...textInput("", "", "2"),
          source: "Map",
          args_string: JSON.stringify({
            layers: [{ attributeVariables: { Gauges: { id: "Gauge" } } }],
          }),
        },
      ],
      name: "Gauge",
    });

    expect(
      await screen.findByText("Gauge is already in use for a variable name"),
    ).toBeInTheDocument();
    expect(onUpdateTab).not.toHaveBeenCalled();
  });

  const args = (gridItem) => JSON.parse(gridItem.args_string);
  const rename = (gridItems, { neighbours, others }) => {
    const values = { Station: "current" };
    const result = updateVariableInputs(
      args(textInput("Station", "default")),
      args(textInput("Site", "default")),
      gridItems,
      values,
      jest.fn(),
      { neighbours, others },
    );
    return { values, text: args(result[0]).text };
  };
  const shared = args(textInput("Station", "default"));

  test("renaming one leaves the value to the others, and takes its tab's references along", () => {
    // eslint-disable-next-line no-template-curly-in-string
    const { values, text } = rename([textTile("${Station}", "2")], {
      neighbours: [],
      others: [shared],
    });

    // eslint-disable-next-line no-template-curly-in-string
    expect(text).toBe("${Site}");
    expect(values).toEqual({ Station: "current", Site: "default" });
  });

  test("renaming one leaves references to another on the same tab", () => {
    // eslint-disable-next-line no-template-curly-in-string
    const { values, text } = rename([textTile("${Station}", "2")], {
      neighbours: [shared],
      others: [shared],
    });

    // eslint-disable-next-line no-template-curly-in-string
    expect(text).toBe("${Station}");
    expect(values).toEqual({ Station: "current", Site: "default" });
  });

  test("a new default for one is the variable's value at once", () => {
    const values = { Station: "current" };
    updateVariableInputs(
      shared,
      args(textInput("Station", "edited")),
      [],
      values,
      jest.fn(),
      { others: [shared] },
    );

    expect(values).toEqual({ Station: "edited" });
  });
});
