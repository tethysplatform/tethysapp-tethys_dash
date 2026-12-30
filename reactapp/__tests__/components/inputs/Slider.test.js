// Slider.test.jsx
import { act, useState } from "react";
import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { spyElementPrototypes } from "rc-util/lib/test/domHook";
import Slider, {
  calculateSliderValues,
  alignDateToStep,
  getInitialIndices,
  nearestStepIndex,
} from "components/inputs/Slider";
import { format, addDays, addHours } from "date-fns";
import {
  GridItemContext,
  VariableInputsContext,
} from "components/contexts/Contexts";

// Helper to advance timers in a controlled way
const advanceTimers = async (ms) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

describe("Slider Component", () => {
  beforeAll(() => {
    spyElementPrototypes(HTMLElement, {
      getBoundingClientRect: () => ({
        top: 0,
        bottom: 100,
        left: 0,
        right: 100,
        width: 100,
        height: 100,
      }),
    });
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  // create a test where the slider uses the format from a dependency variable input

  it("renders with label and initial value (number mode)", async () => {
    const handleChange = jest.fn();

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByText(/Test Slider/i)).toBeInTheDocument();
    expect(screen.getByText("000F")).toBeInTheDocument();
    expect(screen.getByText("010F")).toBeInTheDocument();
    expect(screen.getByText("005F")).toBeInTheDocument();
    // First onChange should fire on mount
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("005F");
    });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialValue={7}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByText("007F")).toBeInTheDocument();
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("007F");
    });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialRange={7}
            rangeMode={true}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByText("000F - 010F")).toBeInTheDocument();
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("000F,010F");
    });
  });

  it("render slider and then change to rangemode", async () => {
    const handleChange = jest.fn();

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByText(/Test Slider/i)).toBeInTheDocument();
    expect(screen.getByText("000F")).toBeInTheDocument();
    expect(screen.getByText("010F")).toBeInTheDocument();
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("005F");
    // First onChange should fire on mount
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("005F");
    });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialRange={[2, 8]}
            rangeMode={true}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "002F - 008F",
    );
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("002F,008F");
    });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialRange={5}
            rangeMode={true}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "000F - 010F",
    );
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("000F,010F");
    });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            initialRange={5}
            outputFormat="{{n:3}}F"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByLabelText("Display Value")).toHaveTextContent("000F");
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("000F");
    });
  });

  it("changes value when slider moved (number mode)", async () => {
    const handleChange = jest.fn();

    const { container } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    fireEvent.mouseDown(container.querySelector(".rc-slider"), {
      clientX: 100,
    });

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("10");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("10");
  });

  it("go to first number step", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const firstStep = screen.getByLabelText("go to first");
    fireEvent.click(firstStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("0");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0");
  });

  it("go to first number step in rangemode", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialRange={[5, 8]}
            rangeMode={true}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const firstStep = screen.getByLabelText("go to first");
    fireEvent.click(firstStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("0,3");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0 - 3");
  });

  it("go to previous number step", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const previousStep = screen.getByLabelText("previous step");
    fireEvent.click(previousStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("4");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("4");
  });

  it("go to previous number step in rangemode", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialRange={[5, 8]}
            rangeMode={true}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const previousStep = screen.getByLabelText("previous step");
    fireEvent.click(previousStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("4,7");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("4 - 7");
  });

  it("go to next number step", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("6");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("6");
  });

  it("go to next number step in rangemode", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialRange={[5, 8]}
            rangeMode={true}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("6,9");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("6 - 9");
  });

  it("go to last number step", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={5}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const lastStep = screen.getByLabelText("go to last");
    fireEvent.click(lastStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("10");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("10");
  });

  it("go to last number step in rangemode", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialRange={[5, 8]}
            rangeMode={true}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const lastStep = screen.getByLabelText("go to last");
    fireEvent.click(lastStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("7,10");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("7 - 10");
  });

  it("go to first date step", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"2025-01-03T00:00:00.000"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const firstStep = screen.getByLabelText("go to first");
    fireEvent.click(firstStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-01");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-01",
    );
  });

  it("go to first date step in rangemode", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialRange={[
              "2025-01-03T00:00:00.000",
              "2025-01-04T00:00:00.000",
            ]}
            rangeMode={true}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const firstStep = screen.getByLabelText("go to first");
    fireEvent.click(firstStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-01,2025-01-02");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-01 - 2025-01-02",
    );
  });

  it("go to previous date step", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"2025-01-03T00:00:00"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const previousStep = screen.getByLabelText("previous step");
    fireEvent.click(previousStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-02");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-02",
    );
  });

  it("go to previous date step in rangemode", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialRange={["2025-01-03T00:00:00", "2025-01-04T00:00:00"]}
            rangeMode={true}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const previousStep = screen.getByLabelText("previous step");
    fireEvent.click(previousStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-02,2025-01-03");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-02 - 2025-01-03",
    );
  });

  it("go to next date step", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"2025-01-03T00:00:00"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-04");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-04",
    );
  });

  it("go to next date step with relative date", async () => {
    const handleChange = jest.fn();
    const min = "now-5D";
    const max = "now";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"now-5D"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith(
        format(addDays(new Date(), -4), "yyyy-MM-dd"),
      );
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      format(addDays(new Date(), -4), "yyyy-MM-dd"),
    );

    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith(
        format(addDays(new Date(), -3), "yyyy-MM-dd"),
      );
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      format(addDays(new Date(), -3), "yyyy-MM-dd"),
    );
  });

  it("go to next date step with relative date but differing unit", async () => {
    const handleChange = jest.fn();
    const min = "now-1D-1H";
    const max = "now";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"now-12H"}
            outputFormat="yyyy-MM-dd HH"
            dataType="Date"
            dateTimeDelta="Hours"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith(
        format(addHours(new Date(), -11), "yyyy-MM-dd HH"),
      );
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      format(addHours(new Date(), -11), "yyyy-MM-dd HH"),
    );

    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith(
        format(addHours(new Date(), -10), "yyyy-MM-dd HH"),
      );
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      format(addHours(new Date(), -10), "yyyy-MM-dd HH"),
    );
  });

  it("go to next date step in rangemode", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialRange={["2025-01-03T00:00:00", "2025-01-04T00:00:00"]}
            rangeMode={true}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const nextStep = screen.getByLabelText("next step");
    fireEvent.click(nextStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-04,2025-01-05");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-04 - 2025-01-05",
    );
  });

  it("go to last date step", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"2025-01-03T00:00:00.000"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const lastStep = screen.getByLabelText("go to last");
    fireEvent.click(lastStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-05");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-05",
    );
  });

  it("go to last date step in rangemode", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialRange={[
              "2025-01-03T00:00:00.000",
              "2025-01-04T00:00:00.000",
            ]}
            rangeMode={true}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const lastStep = screen.getByLabelText("go to last");
    fireEvent.click(lastStep);

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-04,2025-01-05");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-04 - 2025-01-05",
    );
  });

  it("changes value when slider moved (date mode)", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    const { container } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    fireEvent.mouseDown(container.querySelector(".rc-slider"), {
      clientX: 100,
    });
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-05");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-05",
    );
  });

  it("changes value when slider moved in range mode (date mode)", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-10T00:00:00.000";
    const initialRange = ["2025-01-08T00:00:00", "2025-01-09T00:00:00"];

    const { container } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            rangeMode={true}
            initialRange={initialRange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    fireEvent.mouseDown(container.querySelector(".rc-slider"), {
      clientX: 100,
    });

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-08,2025-01-10");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-08 - 2025-01-10",
    );
  });

  it("changes value when slider moved in range mode (number mode)", async () => {
    const handleChange = jest.fn();
    const min = 0;
    const max = 10;
    const initialRange = [7, 9];

    const { container } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            rangeMode={true}
            initialRange={initialRange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    fireEvent.mouseDown(container.querySelector(".rc-slider"), {
      clientX: 100,
    });

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("7,10");
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("7 - 10");
  });

  it("wraps to min when exceeding max in play mode (number mode)", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={4}
            initialValue={3}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const playBtn = screen.getByRole("button", { name: /play/i });
    fireEvent.click(playBtn);

    await advanceTimers(100);
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("4");
    });

    await advanceTimers(100); // increment -> wrap to min
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("0");
    });
  });

  it("wraps to min when exceeding max in play mode (date mode)", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={"2025-01-04T00:00:00"}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const playBtn = screen.getByRole("button", { name: /play/i });
    fireEvent.click(playBtn);

    await advanceTimers(100);
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-05");
    });

    await advanceTimers(100); // increment -> wrap to min
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-01");
    });
  });

  it("renders and updates in date mode", () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByText("2025-01-01", { selector: "strong" });
    expect(minLabel).toBeInTheDocument();
    const maxLabel = screen.getByText("2025-01-05", { selector: "strong" });
    expect(maxLabel).toBeInTheDocument();
    expect(handleChange).toHaveBeenCalledWith("2025-01-01");
  });

  it("renders and updates in date mode bad format", () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="YY"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByLabelText("Min Value");
    expect(
      within(minLabel).getByText("2025-01-01T00:00:00"),
    ).toBeInTheDocument();

    const maxLabel = screen.getByLabelText("Max Value");
    expect(
      within(maxLabel).getByText("2025-01-05T00:00:00"),
    ).toBeInTheDocument();

    expect(handleChange).toHaveBeenCalledWith("2025-01-01T00:00:00");
  });

  it("increments dates correctly in play mode in range mode", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-10T00:00:00.000";
    const initialRange = ["2025-01-08T00:00:00", "2025-01-09T00:00:00"];

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            rangeMode={true}
            initialRange={initialRange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-09 - 2025-01-10",
    );
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-09,2025-01-10");
    });

    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-01 - 2025-01-02",
    );
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-01,2025-01-02");
    });
  });

  it("increments numbers correctly in play mode in range mode", async () => {
    const handleChange = jest.fn();
    const min = 0;
    const max = 10;
    const initialRange = [7, 9];

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            rangeMode={true}
            initialRange={initialRange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("8 - 10");
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("8,10");
    });

    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0 - 2");
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("0,2");
    });
  });

  it("increments numbers correctly in play mode in range mode with 0 rangeSize", async () => {
    const handleChange = jest.fn();
    const min = 0;
    const max = 10;
    const initialRange = [8, 8];

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
            rangeMode={true}
            initialRange={initialRange}
            debounceDelay={0}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("9 - 10");
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("9,10");
    });

    await advanceTimers(100);

    // Date should increment by 1 day
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0 - 1");
    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("0,1");
    });
  });

  it("stops playing when Stop button clicked", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={2}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            speeds={[{ label: "Fast", value: 100 }]}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    fireEvent.click(screen.getByRole("button", { name: /stop/i }));

    await advanceTimers(300);
    // No further increments after stop
    expect(handleChange).toHaveBeenLastCalledWith("0");
  });

  it("changes speed when select updated", () => {
    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const select = screen.getByLabelText(/speed select/i);
    fireEvent.change(select, { target: { value: "200" } });
    expect(select.value).toBe("200");
  });

  it("renders and updates in date mode, no date value", () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={""}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByLabelText("Min Value");
    expect(within(minLabel).getByText("2025-01-01")).toBeInTheDocument();

    const maxLabel = screen.getByLabelText("Max Value");
    expect(within(maxLabel).getByText("2025-01-05")).toBeInTheDocument();

    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "2025-01-01",
    );
    expect(handleChange).toHaveBeenCalledWith("2025-01-01");
  });

  it("renders with label but missing initial values", () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByLabelText("Min Value");
    expect(within(minLabel).getByText("0")).toBeInTheDocument();

    const maxLabel = screen.getByLabelText("Max Value");
    expect(within(maxLabel).getByText("10")).toBeInTheDocument();

    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0");

    expect(handleChange).toHaveBeenCalledWith("0");
  });

  it("renders with label and rangemode but missing initial values", () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            rangeMode={true}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByLabelText("Min Value");
    expect(within(minLabel).getByText("0")).toBeInTheDocument();

    const maxLabel = screen.getByLabelText("Max Value");
    expect(within(maxLabel).getByText("10")).toBeInTheDocument();

    expect(screen.getByLabelText("Display Value")).toHaveTextContent("0 - 10");

    expect(handleChange).toHaveBeenCalledWith("0,10");
  });

  it("does not update index on rerender when relevant props haven't changed (avoids line 279)", () => {
    const handleChange = jest.fn();

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={10}
            rangeMode={true}
            initialRange={[5, 6]}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(handleChange).toHaveBeenCalledWith("5,6");
    // Clear the initial onChange call
    handleChange.mockClear();

    // Rerender with the same relevant props but change a non-relevant prop (label)
    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            label="Updated Test Slider" // Only label changed, which doesn't affect index
            step={1}
            min={0}
            max={10}
            rangeMode={true}
            initialRange={[5, 6]}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // The index should not have been updated, so no onChange should be called
    expect(handleChange).not.toHaveBeenCalled();
    expect(screen.getByText("Updated Test Slider")).toBeInTheDocument();
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("5");

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            label="Updated Test Slider"
            step={1}
            min={0}
            max={10}
            rangeMode={true}
            initialRange={[5, 6]}
            outputFormat="{{n:2}}" // Different format but same value display for this case
            dataType="Number"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    // Still no onChange calls should have happened due to index updates
    expect(handleChange).toHaveBeenCalledWith("05,06");
  });

  it("testing speeds prop", () => {
    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
            speeds={[
              { label: "Extra Slow", value: 2000 },
              { label: "Slow", value: 1000 },
              { label: "Medium", value: 500 },
              { label: "Fast", value: 250 },
              { label: "Extra Fast", value: 100 },
            ]}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    let select = screen.getByLabelText(/speed select/i);
    expect(select).toBeInTheDocument();
    expect(screen.getByText("Speed:")).toBeInTheDocument();
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children.length).toBe(5);
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[0].textContent).toBe("Extra Slow");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[1].textContent).toBe("Slow");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[2].textContent).toBe("Medium");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[3].textContent).toBe("Fast");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[4].textContent).toBe("Extra Fast");
    expect(screen.getByText("Extra Slow").selected).toBe(true);

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
            speeds={[]}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.queryByLabelText(/speed select/i)).not.toBeInTheDocument();

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    select = screen.getByLabelText(/speed select/i);
    expect(select).toBeInTheDocument();
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children.length).toBe(3);
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[0].textContent).toBe("Slow");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[1].textContent).toBe("Medium");
    // eslint-disable-next-line testing-library/no-node-access
    expect(select.children[2].textContent).toBe("Fast");
    expect(screen.getByText("Slow").selected).toBe(true);
  });

  it("dont show speed selector when only one speed is provided", () => {
    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
            speeds={[{ label: "Only Speed", value: 500 }]}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    expect(screen.getByRole("button", { name: /play/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/speed select/i)).not.toBeInTheDocument();
  });

  it("dont show play button when no speeds are provided", () => {
    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            step={1}
            min={0}
            max={10}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={() => {}}
            speeds={[]}
          />
          ,
        </GridItemContext.Provider>
        ,
      </VariableInputsContext.Provider>,
    );

    expect(
      screen.queryByRole("button", { name: /play/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/speed select/i)).not.toBeInTheDocument();
  });

  it("renders with unique date formats in variableInputsContext for variable inputs", () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T 00:00:00.000";
    const max = "2025-01-05 WW 00";

    render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {
            minDate: "yyyy-MM-dd'T' HH:mm:ss.SSS",
            maxDate: "yyyy-MM-dd 'WW' HH",
          },
          variableInputValues: { minDate: min, maxDate: max },
        }}
      >
        <GridItemContext.Provider
          value={{
            gridItemArgsString: JSON.stringify({
              "variable_options_source.metadata": {
                // eslint-disable-next-line no-template-curly-in-string
                min: "${minDate}",
                // eslint-disable-next-line no-template-curly-in-string
                max: "${maxDate}",
              },
            }),
          }}
        >
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="MM/dd/yyyy"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByText("01/01/2025", { selector: "strong" });
    expect(minLabel).toBeInTheDocument();
    const maxLabel = screen.getByText("01/05/2025", { selector: "strong" });
    expect(maxLabel).toBeInTheDocument();
    expect(handleChange).toHaveBeenCalledWith("01/01/2025");
  });

  it("renders with bad date formats", () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T 00:00:00.000";
    const max = "2025-01-05 WW 00";

    render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {
            minDate: "",
            maxDate: "",
          },
          variableInputValues: { minDate: min, maxDate: max },
        }}
      >
        <GridItemContext.Provider
          value={{
            gridItemArgsString: JSON.stringify({
              "variable_options_source.metadata": {
                // eslint-disable-next-line no-template-curly-in-string
                min: "${minDate}",
                // eslint-disable-next-line no-template-curly-in-string
                max: "${maxDate}",
              },
            }),
          }}
        >
          <Slider
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="MM/dd/yyyy"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const today = format(new Date(), "MM/dd/yyyy");
    const labels = screen.getAllByText(today, { selector: "strong" });
    expect(labels.length).toBe(2);
    expect(handleChange).toHaveBeenCalledWith(today);
  });

  it("renders a raw number value when variable input doesnt have a valid index", () => {
    const handleChange = jest.fn();
    const min = 0;
    const max = 10;

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="{{n}}"
            dataType="Number"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByText("0", {
      selector: "strong",
    });
    expect(minLabel).toBeInTheDocument();
    const maxLabel = screen.getByText("10", {
      selector: "strong",
    });
    expect(maxLabel).toBeInTheDocument();
    expect(handleChange).toHaveBeenCalledWith("0");

    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": 3 },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="{{n}}"
            dataType="Number"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );
    expect(screen.getByText("3 (custom)")).toBeInTheDocument();
  });

  it("renders a raw number value when variable input has a valid index", () => {
    const handleChange = jest.fn();
    const min = 0;
    const max = 10;

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="{{n}}"
            dataType="Number"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByText("0", {
      selector: "strong",
    });
    expect(minLabel).toBeInTheDocument();
    const maxLabel = screen.getByText("10", {
      selector: "strong",
    });
    expect(maxLabel).toBeInTheDocument();
    expect(handleChange).toHaveBeenCalledWith("0");

    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": 4 },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="{{n}}"
            dataType="Number"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("renders a raw date value when variable input doesnt have a valid index", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    const minLabel = screen.getByText("2025-01-01", {
      selector: "strong",
    });
    expect(minLabel).toBeInTheDocument();
    const maxLabel = screen.getByText("2025-01-05", {
      selector: "strong",
    });
    expect(maxLabel).toBeInTheDocument();
    expect(handleChange).toHaveBeenCalledWith("2025-01-01");

    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "2025-01-02" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
          ,
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );
    expect(await screen.findByText("2025-01-02 (custom)")).toBeInTheDocument();
  });

  it("publishes formatted slider values to context and skips update when unchanged", async () => {
    const setVariableInputSliderMeta = jest.fn((updater) => updater({}));
    const handleChange = jest.fn();

    const contextValue = {
      variableInputDateFormats: {},
      variableInputValues: {},
      setVariableInputSliderMeta,
    };

    const { rerender } = render(
      <VariableInputsContext.Provider value={contextValue}>
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={3}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Should have published formatted values on initial render
    expect(setVariableInputSliderMeta).toHaveBeenCalled();
    const firstCall = setVariableInputSliderMeta.mock.calls[0][0];
    const result = firstCall({});
    expect(result["Test Slider"].values).toEqual(["0", "1", "2", "3"]);

    setVariableInputSliderMeta.mockClear();

    // Rerender with a new setVariableInputSliderMeta reference so the
    // useEffect re-fires, but same slider values — should hit the
    // prevFormattedRef equality check (lines 538-542) and skip the update.
    const setVariableInputSliderMeta2 = jest.fn((updater) => updater({}));
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: {},
          setVariableInputSliderMeta: setVariableInputSliderMeta2,
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Test Slider"
            label="Test Slider"
            step={1}
            min={0}
            max={3}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // The effect re-ran but values are identical, so the early return fires
    expect(setVariableInputSliderMeta2).not.toHaveBeenCalled();
  });

  it("recalculates aligned relative values when step boundary is crossed", async () => {
    jest.setSystemTime(new Date("2025-06-15T09:01:00"));
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: {},
          setVariableInputSliderMeta: jest.fn((updater) => updater({})),
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Forecast"
            label="Forecast"
            step={30}
            min="now-1D"
            max="now"
            initialValue="now-1D"
            outputFormat="yyyyMMddHHmm"
            dataType="Date"
            dateTimeDelta="Minutes"
            onChange={handleChange}
            debounceDelay={0}
            alignSteps={true}
            alignOffset={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // At 9:01, anchoredNow floors to 9:00. First value should be on :00/:30 grid
    const firstCall = handleChange.mock.calls[0][0];
    expect(firstCall).toMatch(/00$|30$/);

    handleChange.mockClear();

    // Advance time past the next 30-minute boundary (9:30) + 100ms buffer
    const msUntilBoundary =
      new Date("2025-06-15T09:30:00").getTime() -
      new Date("2025-06-15T09:01:00").getTime() +
      200;
    jest.setSystemTime(new Date("2025-06-15T09:30:01"));
    await advanceTimers(msUntilBoundary);

    // After the boundary, the stepEpoch timer should have fired,
    // triggering a values recalculation with the new anchored time
    await advanceTimers(500);
    expect(handleChange).toHaveBeenCalled();
    const newCall =
      handleChange.mock.calls[handleChange.mock.calls.length - 1][0];
    expect(newCall).toMatch(/00$|30$/);
  });

  it("publishes raw values for array-type sliders to context", async () => {
    const setVariableInputSliderMeta = jest.fn((updater) => updater({}));
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: {},
          setVariableInputSliderMeta,
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={["alpha", "beta", "gamma"]}
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    expect(setVariableInputSliderMeta).toHaveBeenCalled();
    const updater = setVariableInputSliderMeta.mock.calls[0][0];
    const result = updater({});
    // Array type should publish raw values, not formatted
    expect(result["array_slider"].values).toEqual(["alpha", "beta", "gamma"]);
  });

  it("skips unparseable dates when finding closest index for raw value", async () => {
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    // First render with an empty variableInputValue so the slider mounts normally
    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);

    // Rerender with a variable input value of " " (whitespace) which
    // won't match any formatted slider value → sets rawValue.
    // parseDateMath returns null for whitespace-only strings after
    // date-fns parse fails and new Date(" ") is invalid,
    // hitting the continue on line 875.
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": " " },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={2}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Should render without crashing. The "(custom)" suffix indicates
    // the rawValue code path was taken, and parseDateMath returned null
    // for the raw value causing each iteration to hit the continue branch.
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "(custom)",
    );
  });

  it("next step steps from the closest-matching index when variable is non-aligned", async () => {
    // Regression: when an external write (e.g., dragging a Plotly vertical
    // line at minute precision into an hourly/daily slider) sets the
    // variable input to a value between slider steps, currentIdx
    // intentionally stays at its pre-write position so the slider's
    // onChange writeback doesn't clobber the user's precise placement.
    // The next/previous step buttons must still step from the user's
    // *visible* position — i.e., the closest matching index — so a click
    // advances ONE step relative to where the slider handle is shown, not
    // from the stale pre-write currentIdx.
    const handleChange = jest.fn();
    const min = "2026-01-01T00:00:00.000";
    const max = "2026-01-05T00:00:00.000";

    // Mount with the variable at Jan 1 (= initialValue, idx=0).
    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-01 00:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    handleChange.mockClear();

    // External write: variable jumps to a between-steps value (Jan 3 06:00,
    // closest aligned step is Jan 3). currentIdx stays at 0 (the slider
    // does NOT call setCurrentIdx for non-aligned external writes — that
    // would clobber the user's precise placement on the next debounce
    // tick).
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-03 06:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    handleChange.mockClear();

    // Click next-step. Closest aligned index to Jan 3 06:00 is Jan 3
    // (idx=2). Post-fix: button advances to idx=3 → Jan 4. Pre-fix: it
    // would have advanced from stale currentIdx=0 → idx=1 = Jan 2.
    fireEvent.click(screen.getByLabelText("next step"));

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2026-01-04 00:00");
    });
  });

  it("previous step steps from the closest-matching index when variable is non-aligned", async () => {
    const handleChange = jest.fn();
    const min = "2026-01-01T00:00:00.000";
    const max = "2026-01-05T00:00:00.000";

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-01 00:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);

    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-03 18:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    handleChange.mockClear();

    // Closest aligned index to "2026-01-03 18:00" is Jan 4 (idx=3, 6h
    // diff) vs Jan 3 (idx=2, 18h diff). Previous-step from idx=3 → Jan 3.
    fireEvent.click(screen.getByLabelText("previous step"));

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2026-01-03 00:00");
    });
  });

  it("step button skips unparseable date values when computing the anchor index", async () => {
    // Covers the `if (!valDate || !rawDate) continue;` branch in
    // getStepAnchorRef when parseDateMath returns null for the rawValue
    // (and therefore for every iteration). With every iteration hitting
    // continue, closestIdx stays at 0 and next-step advances from there
    // to idx 1 — without crashing.
    const handleChange = jest.fn();
    const min = "2025-01-01T00:00:00.000";
    const max = "2025-01-05T00:00:00.000";

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": "" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );
    await advanceTimers(100);

    // Whitespace value is treated as non-empty (toString() yields " "), so
    // the slider sets rawValue but parseDateMath returns null for it.
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { "Test Var": " " },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={min}
            outputFormat="yyyy-MM-dd"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );
    await advanceTimers(100);
    handleChange.mockClear();

    // next-step still works: with every iteration hitting `continue`,
    // closestIdx stays at 0 → goForwardStep sets idx to 1.
    fireEvent.click(screen.getByLabelText("next step"));

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("2025-01-02");
    });
  });

  it("next step uses the Number-type closest-match branch for non-aligned numeric variable", async () => {
    // Covers the Number branch in `getStepAnchorRef.current` —
    // `Math.abs(Number(values[i]) - Number(rawValue))` — which only fires
    // for non-Date sliders where the variable input was set to a value
    // between steps. With step=5, the slider's values are
    // [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]. Setting the variable
    // to 27 lands between 25 (closer) and 30 — closest idx is 5 (=25).
    // Stepping forward from there should land on idx 6 (=30), not on
    // the stale pre-write currentIdx (0) → idx 1 (=5).
    const handleChange = jest.fn();

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { n: 0 },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"n"}
            step={5}
            min={0}
            max={50}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);

    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { n: 27 },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"n"}
            step={5}
            min={0}
            max={50}
            initialValue={0}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    handleChange.mockClear();

    fireEvent.click(screen.getByLabelText("next step"));

    await waitFor(() => {
      expect(handleChange).toHaveBeenLastCalledWith("30");
    });
  });

  it("play interval advances from the closest-matching index, not the stale currentIdx", async () => {
    // Same scenario as the step-button tests, but driving the play loop
    // instead of a single button click. The play interval is a setInterval
    // closure created when `playing` flips true — without the ref-based
    // anchor, that closure captures the rawValue from setup time. After an
    // external write changed the variable to a between-steps value, the
    // first play tick was advancing from the stale pre-write currentIdx,
    // not from where the slider handle visually is.
    const handleChange = jest.fn();
    const min = "2026-01-01T00:00:00.000";
    const max = "2026-01-05T00:00:00.000";

    const { rerender } = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-01 00:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 100 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);

    // External write moves the variable mid-day on Jan 3 — closest aligned
    // index is Jan 3 (idx=2). currentIdx stays at 0.
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: { "Test Var": "yyyy-MM-dd HH:mm" },
          variableInputValues: { "Test Var": "2026-01-03 06:00" },
        }}
      >
        <GridItemContext.Provider value={{}}>
          <Slider
            variable_name={"Test Var"}
            step={1}
            min={min}
            max={max}
            initialValue={"2026-01-01T00:00:00.000"}
            outputFormat="yyyy-MM-dd HH:mm"
            dataType="Date"
            dateTimeDelta="Days"
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 100 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    handleChange.mockClear();

    // Press play. The first tick should advance from anchor (idx=2,
    // = Jan 3) → idx=3 = Jan 4. Pre-fix this would have advanced from
    // the stale currentIdx=0 → idx=1 = Jan 2.
    fireEvent.click(screen.getByRole("button", { name: /play/i }));
    await advanceTimers(150);

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("2026-01-04 00:00");
    });
  });
});

test("calculateSliderValues returns correct values", () => {
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: "Number",
    }),
  ).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 3,
      unit: null,
      dataType: "Number",
    }),
  ).toEqual([0, 3, 6, 9, 10]);

  expect(
    calculateSliderValues({
      min: "2025-01-01T00:00:00.000",
      max: "2025-01-05T00:00:00.000",
      step: 1,
      unit: "Days",
      dataType: "Date",
    }),
  ).toEqual([
    "2025-01-01T00:00:00",
    "2025-01-02T00:00:00",
    "2025-01-03T00:00:00",
    "2025-01-04T00:00:00",
    "2025-01-05T00:00:00",
  ]);
  expect(
    calculateSliderValues({
      min: "2025-01-01T00:00:00.000",
      max: "2025-01-05T00:00:00.000",
      step: 3,
      unit: "Days",
      dataType: "Date",
    }),
  ).toEqual([
    "2025-01-01T00:00:00",
    "2025-01-04T00:00:00",
    "2025-01-05T00:00:00",
  ]);
  expect(
    calculateSliderValues({
      min: "2025-01-01T00:00:00.000",
      max: "2025-01-03T00:00:00.000",
      step: 8,
      unit: "Hours",
      dataType: "Date",
    }),
  ).toEqual([
    "2025-01-01T00:00:00",
    "2025-01-01T08:00:00",
    "2025-01-01T16:00:00",
    "2025-01-02T00:00:00",
    "2025-01-02T08:00:00",
    "2025-01-02T16:00:00",
    "2025-01-03T00:00:00",
  ]);

  expect(
    calculateSliderValues({
      min: "now-5D",
      max: "now",
      step: 1,
      unit: "Days",
      dataType: "Date",
    }),
  ).toEqual(["now-5D", "now-4D", "now-3D", "now-2D", "now-1D", "now"]);

  expect(
    calculateSliderValues({
      min: "now-1D",
      max: "now",
      step: 1,
      unit: "Hours",
      dataType: "Date",
    }),
  ).toEqual([
    "now-24H",
    "now-23H",
    "now-22H",
    "now-21H",
    "now-20H",
    "now-19H",
    "now-18H",
    "now-17H",
    "now-16H",
    "now-15H",
    "now-14H",
    "now-13H",
    "now-12H",
    "now-11H",
    "now-10H",
    "now-9H",
    "now-8H",
    "now-7H",
    "now-6H",
    "now-5H",
    "now-4H",
    "now-3H",
    "now-2H",
    "now-1H",
    "now",
  ]);

  expect(
    calculateSliderValues({
      min: "now-1D-1H",
      max: "now",
      step: 1,
      unit: "Hours",
      dataType: "Date",
    }),
  ).toEqual([
    "now-25H",
    "now-24H",
    "now-23H",
    "now-22H",
    "now-21H",
    "now-20H",
    "now-19H",
    "now-18H",
    "now-17H",
    "now-16H",
    "now-15H",
    "now-14H",
    "now-13H",
    "now-12H",
    "now-11H",
    "now-10H",
    "now-9H",
    "now-8H",
    "now-7H",
    "now-6H",
    "now-5H",
    "now-4H",
    "now-3H",
    "now-2H",
    "now-1H",
    "now",
  ]);

  // Test for line 180: covers maxVal suffix generation for positive offset
  expect(
    calculateSliderValues({
      min: "now-5D",
      max: "now+2D",
      step: 3,
      unit: "Days",
      dataType: "Date",
    }),
  ).toEqual(["now-5D", "now-2D", "now+1D", "now+2D"]);

  // Test for line 180: covers maxVal suffix generation for negative offset (when counting backwards)
  expect(
    calculateSliderValues({
      min: "now+2D",
      max: "now-3D",
      step: 2,
      unit: "Days",
      dataType: "Date",
    }),
  ).toEqual(["now+2D", "now", "now-2D", "now-3D"]);

  // Test for line 204: covers fallback case for unsupported dataType
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: "String",
    }),
  ).toEqual([]);
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: "Boolean",
    }),
  ).toEqual([]);
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: "Object",
    }),
  ).toEqual([]);
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: undefined,
    }),
  ).toEqual([]);
  expect(
    calculateSliderValues({
      min: 0,
      max: 10,
      step: 1,
      unit: null,
      dataType: null,
    }),
  ).toEqual([]);
});

test("calculateSliderValues handles mixed absolute/relative dates correctly", () => {
  const now = new Date("2025-11-10T18:00:00.000Z");
  const originalNow = Date.now;
  Date.now = jest.fn(() => now.getTime());

  try {
    // Test case: absolute min, relative max
    const result1 = calculateSliderValues({
      min: "10/30/2025 3:26 PM",
      max: "now",
      step: 1,
      unit: "Hours",
      dataType: "Date",
    });
    expect(result1).not.toEqual(["NaN-NaN-NaNTNaN:NaN:NaN"]);
    expect(result1.length).toBeGreaterThan(0);
    expect(result1.every((val) => !val.includes("NaN"))).toBe(true);

    // Test case: relative min, absolute max
    const result2 = calculateSliderValues({
      min: "now-2H",
      max: "11/10/2025 6:00 PM",
      step: 1,
      unit: "Hours",
      dataType: "Date",
    });
    expect(result2).not.toEqual(["NaN-NaN-NaNTNaN:NaN:NaN"]);
    expect(result2.length).toBeGreaterThan(0);
    expect(result2.every((val) => !val.includes("NaN"))).toBe(true);

    // Verify results are valid datetime strings
    result1.forEach((val) => {
      expect(new Date(val)).not.toEqual(new Date("Invalid Date"));
    });

    result2.forEach((val) => {
      expect(new Date(val)).not.toEqual(new Date("Invalid Date"));
    });
  } finally {
    Date.now = originalNow;
  }
});

// =============================================================================
// Array mode tests
// =============================================================================
describe("Array mode", () => {
  beforeAll(() => {
    spyElementPrototypes(HTMLElement, {
      getBoundingClientRect: () => ({
        top: 0,
        bottom: 100,
        left: 0,
        right: 100,
        width: 100,
        height: 100,
      }),
    });
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const renderArraySlider = (props = {}, contextOverrides = {}) => {
    const defaultValues = [
      "https://example.com/img1.png",
      "https://example.com/img2.png",
      "https://example.com/img3.png",
    ];
    const handleChange = jest.fn();

    const view = render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: {},
          ...contextOverrides,
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={defaultValues}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[
              { label: "Fast", value: 250 },
              { label: "Slow", value: 1000 },
            ]}
            {...props}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    return { handleChange, ...view };
  };

  it("renders with values prop and emits raw value on mount", async () => {
    const { handleChange } = renderArraySlider();

    expect(screen.getByText(/Array Slider/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("https://example.com/img1.png");
    });
  });

  it("starts at a kept value among its values, publishing nothing", async () => {
    const { handleChange } = renderArraySlider(
      { keepValue: true },
      { variableInputValues: { array_slider: "https://example.com/img3.png" } },
    );
    await advanceTimers(50);

    expect(screen.getByLabelText("Display Value")).toHaveTextContent("3 / 3");
    expect(handleChange).not.toHaveBeenCalled();
  });

  it("emits raw value at current index without formatting", async () => {
    const values = ["valueA", "valueB", "valueC"];
    const { handleChange } = renderArraySlider({ values });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("valueA");
    });
  });

  it("displays labels when provided", async () => {
    const values = ["url1", "url2", "url3"];
    const labels = ["Frame 1", "Frame 2", "Frame 3"];
    renderArraySlider({ values, labels });

    // Min label shows first label, max shows last
    expect(screen.getByLabelText("Min Value")).toHaveTextContent("Frame 1");
    expect(screen.getByLabelText("Max Value")).toHaveTextContent("Frame 3");
    // Display value shows current label
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("Frame 1");
  });

  // Covers line 643: displayValue falls back to index when no labels
  it("displays index-based labels when no labels provided", async () => {
    const values = ["url1", "url2", "url3"];
    renderArraySlider({ values, labels: undefined });

    expect(screen.getByLabelText("Min Value")).toHaveTextContent("1");
    expect(screen.getByLabelText("Max Value")).toHaveTextContent("3");
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("1 / 3");
  });

  // Covers line 620: empty array guard
  it("renders disabled placeholder when values is empty", async () => {
    renderArraySlider({ values: [] });

    expect(screen.getByText("No data available")).toBeInTheDocument();
  });

  it("keeps stable reference when values content is identical", async () => {
    const values = ["a", "b", "c"];
    const { handleChange, rerender } = renderArraySlider({ values });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("a");
    });
    handleChange.mockClear();

    // Rerender with a new array reference but same content
    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={["a", "b", "c"]}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Should not reset index or re-emit — content is identical
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("1 / 3");
  });

  it("clamps index when array shrinks on refresh", async () => {
    const values = ["a", "b", "c", "d", "e"];
    const { handleChange, rerender } = renderArraySlider({ values });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("a");
    });

    // Move slider to index 4 (last item "e")
    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { keyCode: 39 }); // right
    fireEvent.keyDown(slider, { keyCode: 39 });
    fireEvent.keyDown(slider, { keyCode: 39 });
    fireEvent.keyDown(slider, { keyCode: 39 });
    await advanceTimers(100);

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("e");
    });

    // Now shrink array to 2 items — index should clamp from 4 to 1
    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={["x", "y"]}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("y");
    });
  });

  it("syncs index from variableInputValues via strict equality", async () => {
    const values = ["url1", "url2", "url3"];
    const { handleChange, rerender } = renderArraySlider({ values });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("url1");
    });

    // Simulate external variable input setting the slider to "url3"
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { array_slider: "url3" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={values}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("3 / 3");
    // It follows without publishing the value back.
    expect(handleChange).not.toHaveBeenCalledWith("url3");
  });

  it("sets rawValue when variableInputValue is not in the array", async () => {
    const values = ["url1", "url2", "url3"];
    const { rerender } = renderArraySlider({ values });

    // Simulate external variable setting a value not in the array
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { array_slider: "unknown_url" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={values}
            onChange={jest.fn()}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Covers line 681-686: rawValue display with (custom) suffix
    await waitFor(() => {
      expect(screen.getByLabelText("Display Value")).toHaveTextContent(
        "(custom)",
      );
    });
  });

  it("snaps slider to rawValue index when value exists in updated array", async () => {
    const values = ["url1", "url2", "url3"];
    const handleChange = jest.fn();
    const { rerender } = renderArraySlider({ values, onChange: handleChange });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("url1");
    });

    // First set rawValue to something NOT in the array
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { array_slider: "url_new" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={values}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    await waitFor(() => {
      expect(screen.getByLabelText("Display Value")).toHaveTextContent(
        "(custom)",
      );
    });

    // Now update the array to INCLUDE the rawValue — slider should snap to it
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { array_slider: "url_new" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={["url1", "url_new", "url3"]}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // rawValue "url_new" is now at index 1 — slider should snap there
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      /^2 \/ 3$/,
    );
  });

  it("treats undefined values prop as empty array", async () => {
    renderArraySlider({ values: undefined });

    expect(screen.getByText("No data available")).toBeInTheDocument();
  });

  it("clamps to 0 when array becomes empty on refresh", async () => {
    const { rerender } = renderArraySlider({ values: ["a", "b"] });

    rerender(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: {} }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={[]}
            onChange={jest.fn()}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    expect(screen.getByText("No data available")).toBeInTheDocument();
  });

  // Covers line 431 false branch: external variable matches current value in Array mode
  it("does not reset index when variableInputValue matches current Array value", async () => {
    const values = ["url1", "url2", "url3"];
    const { handleChange, rerender } = renderArraySlider({ values });

    await waitFor(() => {
      expect(handleChange).toHaveBeenCalledWith("url1");
    });

    // Set external variable to the same value the slider is already on
    rerender(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { array_slider: "url1" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="array_slider"
            label="Array Slider"
            dataType="Array"
            values={values}
            onChange={handleChange}
            debounceDelay={0}
            speeds={[{ label: "Fast", value: 250 }]}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Index should stay at 0
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("1 / 3");
  });

  // Covers line 453 false branch: external variable matches current value in Number mode
  it("does not reset index when variableInputValue matches current Number value", async () => {
    const handleChange = jest.fn();

    render(
      <VariableInputsContext.Provider
        value={{
          variableInputDateFormats: {},
          variableInputValues: { num_slider: "3" },
        }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="num_slider"
            label="Num Slider"
            step={1}
            min={0}
            max={5}
            initialValue={3}
            outputFormat="{{n}}"
            dataType="Number"
            onChange={handleChange}
            debounceDelay={0}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

    await advanceTimers(100);
    // Display should still show 3 — index was not reset
    expect(screen.getByLabelText("Display Value")).toHaveTextContent("3");
  });
});

// =============================================================================
// alignDateToStep tests
// =============================================================================
describe("alignDateToStep", () => {
  it("aligns hours to step boundaries with no offset", () => {
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 6, "Hours", 0);
    expect(result.getHours()).toBe(18);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });

  it("aligns hours with offset", () => {
    // 18:00 with step=3, offset=5 → grid is 5,8,11,14,17,20 → ceil(18)=20
    const date = new Date("2026-04-02T18:00:00");
    const result = alignDateToStep(date, 3, "Hours", 5);
    expect(result.getHours()).toBe(20);
    expect(result.getMinutes()).toBe(0);
  });

  it("keeps value on grid point unchanged", () => {
    // 12:00 is on the 6-hour grid with offset=0
    const date = new Date("2026-04-02T12:00:00");
    const result = alignDateToStep(date, 6, "Hours", 0);
    expect(result.getHours()).toBe(12);
    expect(result.getDate()).toBe(2);
  });

  it("aligns minutes to step boundaries", () => {
    const date = new Date("2026-04-02T14:17:45");
    const result = alignDateToStep(date, 30, "Minutes", 0);
    expect(result.getMinutes()).toBe(30);
    expect(result.getSeconds()).toBe(0);
  });

  it("aligns days to midnight (ceils)", () => {
    const date = new Date("2026-04-02T14:30:00");
    const result = alignDateToStep(date, 1, "Days", 0);
    expect(result.getDate()).toBe(3);
    expect(result.getHours()).toBe(0);
    expect(result.getMinutes()).toBe(0);
  });

  it("keeps midnight unchanged for days", () => {
    const date = new Date("2026-04-02T00:00:00");
    const result = alignDateToStep(date, 1, "Days", 0);
    expect(result.getDate()).toBe(2);
    expect(result.getHours()).toBe(0);
  });

  it("handles hour overflow to next day", () => {
    // 23:00 with step=6, offset=0 → grid is 0,6,12,18,24→next day 00:00
    const date = new Date("2026-04-02T23:00:00");
    const result = alignDateToStep(date, 6, "Hours", 0);
    expect(result.getDate()).toBe(3);
    expect(result.getHours()).toBe(0);
  });

  it("aligns seconds to step boundaries", () => {
    const date = new Date("2026-04-02T14:30:17.500");
    const result = alignDateToStep(date, 15, "Seconds", 0);
    expect(result.getSeconds()).toBe(30);
    expect(result.getMilliseconds()).toBe(0);
  });

  it("aligns seconds with offset", () => {
    const date = new Date("2026-04-02T14:30:17");
    const result = alignDateToStep(date, 10, "Seconds", 5);
    // grid: 5,15,25,35,45,55 → ceil(17) = 25
    expect(result.getSeconds()).toBe(25);
  });

  it("aligns weeks to start of week", () => {
    // Wednesday April 8 2026 at 10:00
    const date = new Date("2026-04-08T10:00:00");
    const result = alignDateToStep(date, 1, "Weeks", 0);
    // Should ceil to next Sunday (April 12)
    expect(result.getDay()).toBe(0); // Sunday
    expect(result.getHours()).toBe(0);
    expect(result.getDate()).toBe(12);
  });

  it("keeps Sunday midnight unchanged for weeks", () => {
    // Sunday April 12 2026 at midnight
    const date = new Date("2026-04-12T00:00:00");
    const result = alignDateToStep(date, 1, "Weeks", 0);
    expect(result.getDay()).toBe(0);
    expect(result.getDate()).toBe(12);
    expect(result.getHours()).toBe(0);
  });

  it("aligns months to 1st of month", () => {
    const date = new Date("2026-04-15T10:30:00");
    const result = alignDateToStep(date, 1, "Months", 0);
    // Should ceil to May 1
    expect(result.getMonth()).toBe(4); // May (0-indexed)
    expect(result.getDate()).toBe(1);
    expect(result.getHours()).toBe(0);
  });

  it("keeps 1st of month midnight unchanged", () => {
    const date = new Date("2026-04-01T00:00:00");
    const result = alignDateToStep(date, 1, "Months", 0);
    expect(result.getMonth()).toBe(3); // April
    expect(result.getDate()).toBe(1);
  });

  it("aligns years to Jan 1", () => {
    const date = new Date("2026-06-15T10:00:00");
    const result = alignDateToStep(date, 1, "Years", 0);
    // Should ceil to Jan 1 2027
    expect(result.getFullYear()).toBe(2027);
    expect(result.getMonth()).toBe(0);
    expect(result.getDate()).toBe(1);
    expect(result.getHours()).toBe(0);
  });

  it("keeps Jan 1 midnight unchanged for years", () => {
    const date = new Date("2026-01-01T00:00:00");
    const result = alignDateToStep(date, 1, "Years", 0);
    expect(result.getFullYear()).toBe(2026);
    expect(result.getMonth()).toBe(0);
    expect(result.getDate()).toBe(1);
  });

  it("returns date unchanged for unknown unit", () => {
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 1, "Unknown", 0);
    expect(result.getTime()).toBe(date.getTime());
  });

  it("defaults offset to 0 when omitted", () => {
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 6, "Hours");
    expect(result.getHours()).toBe(18);
    expect(result.getMinutes()).toBe(0);
  });

  it("floors minutes to step boundary with direction='floor'", () => {
    const date = new Date("2026-04-02T09:01:00");
    const result = alignDateToStep(date, 30, "Minutes", 0, "floor");
    expect(result.getHours()).toBe(9);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });

  it("floors hours to step boundary with direction='floor'", () => {
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 6, "Hours", 0, "floor");
    expect(result.getHours()).toBe(12);
    expect(result.getMinutes()).toBe(0);
    expect(result.getSeconds()).toBe(0);
  });

  it("floors days with direction='floor' (keeps same day)", () => {
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 1, "Days", 0, "floor");
    expect(result.getDate()).toBe(2);
    expect(result.getHours()).toBe(0);
  });

  it("floor keeps value on grid point unchanged", () => {
    const date = new Date("2026-04-02T09:00:00");
    const result = alignDateToStep(date, 30, "Minutes", 0, "floor");
    expect(result.getHours()).toBe(9);
    expect(result.getMinutes()).toBe(0);
  });

  it("floors weeks to previous Sunday when day is not Sunday", () => {
    // 2026-04-02 is a Thursday (day=4)
    const date = new Date("2026-04-02T14:35:22");
    const result = alignDateToStep(date, 1, "Weeks", 0, "floor");
    expect(result.getDay()).toBe(0); // Sunday
    expect(result.getDate()).toBe(29); // March 29 is the previous Sunday
    expect(result.getHours()).toBe(0);
    expect(result.getMinutes()).toBe(0);
  });

  it("floors weeks keeps Sunday unchanged", () => {
    // 2026-03-29 is a Sunday
    const date = new Date("2026-03-29T10:00:00");
    const result = alignDateToStep(date, 1, "Weeks", 0, "floor");
    expect(result.getDay()).toBe(0);
    expect(result.getDate()).toBe(29);
    expect(result.getHours()).toBe(0);
  });
});

// =============================================================================
// calculateSliderValues with alignSteps tests
// =============================================================================
describe("calculateSliderValues with alignSteps", () => {
  it("aligns absolute date steps to 6-hour boundaries", () => {
    const result = calculateSliderValues({
      min: "2025-01-01T02:30:00",
      max: "2025-01-02T02:30:00",
      step: 6,
      unit: "Hours",
      dataType: "Date",
      alignSteps: true,
      alignOffset: 0,
    });
    // min ceils from 02:30 → 06:00, max ceils from 02:30 next day → 06:00
    expect(result[0]).toBe("2025-01-01T06:00:00");
    expect(result[result.length - 1]).toBe("2025-01-02T06:00:00");
    // All values should be on 6-hour boundaries
    result.forEach((val) => {
      const hour = new Date(val).getHours();
      expect(hour % 6).toBe(0);
    });
  });

  it("aligns with offset for 3-hour step", () => {
    const result = calculateSliderValues({
      min: "2025-01-01T18:00:00",
      max: "2025-01-02T12:00:00",
      step: 3,
      unit: "Hours",
      dataType: "Date",
      alignSteps: true,
      alignOffset: 5,
    });
    // min=18:00, grid=5,8,11,14,17,20 → ceil(18)=20
    expect(result[0]).toBe("2025-01-01T20:00:00");
    // All hours should be on offset+n*3 grid: 2,5,8,11,14,17,20,23
    result.forEach((val) => {
      const hour = new Date(val).getHours();
      expect(Math.abs((hour - 5) % 3)).toBe(0);
    });
  });

  it("aligns 30-minute steps", () => {
    const result = calculateSliderValues({
      min: "2025-01-01T10:15:00",
      max: "2025-01-01T12:45:00",
      step: 30,
      unit: "Minutes",
      dataType: "Date",
      alignSteps: true,
      alignOffset: 0,
    });
    // min ceils 10:15 → 10:30, max ceils 12:45 → 13:00
    expect(result[0]).toBe("2025-01-01T10:30:00");
    expect(result[result.length - 1]).toBe("2025-01-01T13:00:00");
    result.forEach((val) => {
      const mins = new Date(val).getMinutes();
      expect(mins % 30).toBe(0);
    });
  });

  it("does not align when alignSteps is false", () => {
    const result = calculateSliderValues({
      min: "2025-01-01T02:30:00",
      max: "2025-01-01T14:30:00",
      step: 6,
      unit: "Hours",
      dataType: "Date",
      alignSteps: false,
    });
    // Should start at exact min
    expect(result[0]).toBe("2025-01-01T02:30:00");
  });

  it("aligns relative dates and returns absolute ISO strings on the step grid", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2025-06-15T14:35:00"));

    try {
      const result = calculateSliderValues({
        min: "now-1D",
        max: "now",
        step: 6,
        unit: "Hours",
        dataType: "Date",
        alignSteps: true,
        alignOffset: 0,
      });
      // anchoredNow floors 14:35 → 12:00, so now-1D = June 14 12:00
      // min ceils June 14 12:00 → 12:00 (already on grid)
      // max ceils June 15 12:00 → 12:00 (already on grid)
      // All values should be absolute ISO strings on 6-hour boundaries
      result.forEach((val) => {
        expect(val).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
        const hour = new Date(val).getHours();
        expect(hour % 6).toBe(0);
      });
      expect(result.length).toBeGreaterThan(0);
      expect(result[0]).toBe("2025-06-14T12:00:00");
      expect(result[result.length - 1]).toBe("2025-06-15T12:00:00");
    } finally {
      jest.useRealTimers();
    }
  });

  it("produces identical output at 9:00 and 9:01 for 30-minute aligned steps", () => {
    jest.useFakeTimers();
    try {
      const args = {
        min: "now-7D",
        max: "now",
        step: 30,
        unit: "Minutes",
        dataType: "Date",
        alignSteps: true,
        alignOffset: 0,
      };
      jest.setSystemTime(new Date("2025-06-15T09:00:00"));
      const result1 = calculateSliderValues(args);

      jest.setSystemTime(new Date("2025-06-15T09:01:00"));
      const result2 = calculateSliderValues(args);

      // Both should be identical since they anchor to the same floored "now" (9:00)
      expect(result1).toEqual(result2);
      // All values should be on 30-minute boundaries
      result1.forEach((val) => {
        const mins = new Date(val).getMinutes();
        expect(mins % 30).toBe(0);
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("shifts output when step boundary is crossed", () => {
    jest.useFakeTimers();
    try {
      const args = {
        min: "now-1D",
        max: "now",
        step: 6,
        unit: "Hours",
        dataType: "Date",
        alignSteps: true,
        alignOffset: 0,
      };
      jest.setSystemTime(new Date("2025-06-15T11:00:00"));
      const result1 = calculateSliderValues(args);

      jest.setSystemTime(new Date("2025-06-15T12:00:00"));
      const result2 = calculateSliderValues(args);

      // At 11:00, anchoredNow floors to 6:00; at 12:00 it floors to 12:00
      // Results should differ (window shifted by 6 hours)
      expect(result1).not.toEqual(result2);
      expect(result1[0]).toBe("2025-06-14T06:00:00");
      expect(result2[0]).toBe("2025-06-14T12:00:00");
    } finally {
      jest.useRealTimers();
    }
  });

  it("non-aligned relative dates still return relative strings", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2025-06-15T14:35:00"));
    try {
      const result = calculateSliderValues({
        min: "now-1D",
        max: "now",
        step: 6,
        unit: "Hours",
        dataType: "Date",
        alignSteps: false,
      });
      result.forEach((val) => {
        expect(val).toMatch(/^now([+-]\d+H)?$/);
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("value already on grid stays unchanged", () => {
    const result = calculateSliderValues({
      min: "2025-01-01T06:00:00",
      max: "2025-01-02T06:00:00",
      step: 6,
      unit: "Hours",
      dataType: "Date",
      alignSteps: true,
      alignOffset: 0,
    });
    expect(result[0]).toBe("2025-01-01T06:00:00");
    expect(result[result.length - 1]).toBe("2025-01-02T06:00:00");
    expect(result).toEqual([
      "2025-01-01T06:00:00",
      "2025-01-01T12:00:00",
      "2025-01-01T18:00:00",
      "2025-01-02T00:00:00",
      "2025-01-02T06:00:00",
    ]);
  });
});

describe("nearestStepIndex", () => {
  it.each([
    ["before the first step", -3, 0],
    ["after the last step", 12, 2],
    ["between two steps", 6, 1],
    ["on a step", 10, 2],
    ["given as a numeric string", "7.6", 2],
    ["missing", undefined, 0],
  ])("on a number slider, a target %s", (_case, target, expected) => {
    expect(nearestStepIndex([0, 5, 10], target, "Number")).toBe(expected);
  });

  const days = [
    "2026-06-01T00:00:00",
    "2026-06-02T00:00:00",
    "2026-06-03T00:00:00",
  ];
  it.each([
    ["before the first step", "2026-05-01T00:00:00", 0],
    ["after the last step", "2026-07-01T00:00:00", 2],
    ["nearer the later of two steps", "2026-06-01T13:00:00", 1],
    ["nearer the earlier of two steps", "2026-06-02T11:00:00", 1],
    ["unreadable", "not a date", 0],
  ])("on a date slider, a target %s", (_case, target, expected) => {
    expect(nearestStepIndex(days, target, "Date")).toBe(expected);
  });

  it("reads a relative step by the time it names", () => {
    const steps = ["now-2D", "now-1D", "now"];
    const target = new Date(Date.now() - 1.2 * 24 * 60 * 60 * 1000);
    expect(nearestStepIndex(steps, target, "Date")).toBe(1);
  });

  it("counts only an exact match on an array slider", () => {
    expect(nearestStepIndex(["a", "b"], "b", "Array")).toBe(1);
    expect(nearestStepIndex(["a", "b"], "c", "Array")).toBe(0);
  });

  it("places both ends of a range slider", () => {
    expect(
      getInitialIndices(
        days,
        undefined,
        ["2026-05-01T00:00:00", "2026-07-01T00:00:00"],
        true,
        "Date",
      ),
    ).toEqual([0, 2]);
  });
});

describe("Slider starting step and a kept value", () => {
  beforeAll(() => {
    spyElementPrototypes(HTMLElement, {
      getBoundingClientRect: () => ({
        top: 0,
        bottom: 100,
        left: 0,
        right: 100,
        width: 100,
        height: 100,
      }),
    });
  });

  // A daily date slider over June 1-10, 2026.
  const renderSlider = (props, variableInputValues = {}) =>
    render(
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          <Slider
            variable_name="Date"
            label="Date"
            step={1}
            dateTimeDelta="Days"
            min="2026-06-01T00:00:00"
            max="2026-06-10T00:00:00"
            outputFormat="MM/dd/yyyy HH:mm"
            dataType="Date"
            debounceDelay={0}
            {...props}
          />
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>,
    );

  it.each([
    [
      "before its minimum, at the minimum",
      "2026-05-01T00:00:00",
      "06/01/2026 00:00",
    ],
    [
      "after its maximum, at the maximum",
      "2026-07-01T00:00:00",
      "06/10/2026 00:00",
    ],
    [
      "between two steps, at the nearer",
      "2026-06-04T20:00:00",
      "06/05/2026 00:00",
    ],
  ])(
    "starts a slider whose initial value is %s",
    async (_case, initialValue, published) => {
      const onChange = jest.fn();
      renderSlider({ initialValue, onChange });

      await waitFor(() => expect(onChange).toHaveBeenCalledWith(published));
      expect(onChange).toHaveBeenCalledTimes(1);
    },
  );

  it("starts at a kept value that falls on a step, and steps on from it", async () => {
    // What moving the slider itself leaves behind.
    const onChange = jest.fn();
    renderSlider(
      { initialValue: "2026-06-01T00:00:00", onChange, keepValue: true },
      { Date: "06/05/2026 00:00" },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "06/05/2026 00:00",
    );
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "next step" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith("06/06/2026 00:00"),
    );
  });

  it("starts a range slider at the range it keeps", async () => {
    const onChange = jest.fn();
    renderSlider(
      {
        rangeMode: true,
        initialRange: ["2026-06-01T00:00:00", "2026-06-10T00:00:00"],
        onChange,
        keepValue: true,
      },
      { Date: "06/03/2026 00:00,06/07/2026 00:00" },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "06/03/2026 00:00 - 06/07/2026 00:00",
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the value its variable holds, publishing only once it is moved", async () => {
    // Between two steps, as a dragged plot line leaves it.
    const onChange = jest.fn();
    renderSlider(
      { initialValue: "2026-06-01T00:00:00", onChange, keepValue: true },
      { Date: "06/05/2026 06:13" },
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Display Value")).toHaveTextContent(
      "06/05/2026 06:13",
    );

    // Stepping on goes from the time it shows.
    fireEvent.click(screen.getByRole("button", { name: "next step" }));
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith("06/06/2026 00:00"),
    );
  });
});

describe("Two sliders of one variable", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  const TwoSliders = () => {
    const [values, setValues] = useState({});
    return (
      <VariableInputsContext.Provider
        value={{ variableInputDateFormats: {}, variableInputValues: values }}
      >
        <GridItemContext.Provider value={{ gridItemArgsString: "{}" }}>
          {["a", "b"].map((key) => (
            <Slider
              key={key}
              variable_name="Frame"
              label="Frame"
              step={1}
              min={0}
              max={4}
              initialValue={0}
              outputFormat="{{n}}"
              dataType="Number"
              speeds={[{ label: "Fast", value: 100 }]}
              onChange={(value) => setValues({ Frame: value })}
            />
          ))}
          <p data-testid="variable">{values.Frame}</p>
          <button onClick={() => setValues({ Frame: "3.3" })}>
            set between steps
          </button>
        </GridItemContext.Provider>
      </VariableInputsContext.Provider>
    );
  };
  const click = (label, index) =>
    fireEvent.click(screen.getAllByLabelText(label)[index]);
  // Both sliders' values, then the variable's.
  const shown = () => [
    ...screen.getAllByLabelText("Display Value").map((e) => e.textContent),
    screen.getByTestId("variable").textContent,
  ];
  const renderSettled = async () => {
    render(<TwoSliders />);
    await advanceTimers(400);
    expect(shown()).toEqual(["0", "0", "0"]);
  };
  // One tick at a time, as each is published before the next.
  const playFor = async (ticks) => {
    for (let i = 0; i < ticks; i++) await advanceTimers(100);
    await advanceTimers(10);
  };

  it("keeps the second in step with playback, back to where it started", async () => {
    await renderSettled();
    click("play", 0);
    await playFor(3);
    expect(shown()).toEqual(["3", "3", "3"]);

    await playFor(2);
    click("stop", 0);
    await advanceTimers(400);

    expect(shown()).toEqual(["0", "0", "0"]);
  });

  it("publishes a move back made right after following the other", async () => {
    await renderSettled();
    click("go to last", 0);
    await advanceTimers(310);
    expect(shown()).toEqual(["4", "4", "4"]);

    click("go to first", 1);
    await advanceTimers(400);

    expect(shown()).toEqual(["0", "0", "0"]);
  });

  it("publishes a move back to the last step after the other moved the variable", async () => {
    await renderSettled();
    click("go to last", 1);
    await advanceTimers(200);
    click("next step", 0);
    await advanceTimers(200);
    click("go to first", 0);
    await advanceTimers(400);

    expect(shown()).toEqual(["0", "0", "0"]);
  });

  it("publishes the step it was on once the variable is between steps", async () => {
    await renderSettled();
    click("go to last", 0);
    await advanceTimers(400);
    fireEvent.click(screen.getByText("set between steps"));
    expect(shown()[0]).toBe("3.3 (custom)");

    click("next step", 0);
    await advanceTimers(400);

    expect(shown()).toEqual(["4", "4", "4"]);
  });

  it("lets the second stop the first's playback", async () => {
    await renderSettled();
    click("play", 0);
    await playFor(2);

    click("next step", 1);
    await playFor(10);

    expect(shown()).toEqual(["3", "3", "3"]);
    expect(screen.getAllByLabelText("play")).toHaveLength(2);
  });
});
