import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useContext,
  memo,
} from "react";
import PropTypes from "prop-types";
import styled from "styled-components";
import DataInput from "components/inputs/DataInput";
import {
  AppContext,
  VariableInputsContext,
  DataViewerModeContext,
  GridItemContext,
} from "components/contexts/Contexts";
import {
  nonDropDownVariableInputTypes,
  findSelectOptionByValue,
  hasVariableInputValue,
  toNumberOrEmpty,
  updateObjectWithVariableInputs,
  normalizeVariableInputValue,
  getPublishedVariableInputValues,
  getVariableInputDateFormat,
} from "components/visualizations/utilities";
import TooltipButton from "components/buttons/TooltipButton";
import { BsArrowClockwise } from "react-icons/bs";
import Slider from "components/inputs/Slider";
import CSVUploader from "components/inputs/CSVUploader";
import { valuesEqual } from "components/modals/utilities";
import {
  parseDate,
  isPreset,
  DATE_PRESET_LABELS,
} from "components/inputs/dateUtils";
import DataSelect from "components/inputs/DataSelect";

const StyledDiv = styled.div`
  padding: 1rem;
  width: 100%;
`;

const InputDiv = styled.div`
  flex: 1;
`;

const ButtonDiv = styled.div`
  margin-bottom: 1rem;
`;

const FlexDiv = styled.div`
  display: flex;
  width: 100%;
  align-items: flex-end;
`;

const VariableInput = ({
  variable_name,
  initial_value,
  show_label = true,
  variable_options_source,
  metadata,
  onChange,
}) => {
  const [value, setValue] = useState("");
  const [type, setType] = useState(null);
  const [label, setLabel] = useState(null);
  const [updatedMetadata, setUpdatedMetadata] = useState(metadata);
  const { visualizationArgs } = useContext(AppContext);
  const { inDataViewerMode } = useContext(DataViewerModeContext);
  const {
    variableInputValues,
    setVariableInputValues,
    setVariableInputDateFormats,
    registerPluginVariableInput,
  } = useContext(VariableInputsContext);
  const { gridItemUUID, gridItemSource } = useContext(GridItemContext) ?? {};

  // A plugin-sourced variable input, whose values only it can publish. The
  // built-in "Variable Input" is seeded from its args by DashboardLoader.
  const isPluginVariableInput =
    gridItemSource !== undefined && gridItemSource !== "Variable Input";

  // Whether the variable already holds a value someone changed it to -- in a
  // popup that has since been reopened, or moved on to another of its
  // features, or through another input that shares its name -- which the input
  // then takes up rather than resetting. Asked as the input mounts and when it
  // is given another name. That is a value of the kind the input publishes
  // (a date range publishes its start and end together as a plain object,
  // every other input a single value, a picked date among them) and not the
  // one the input is saved with, which it would publish anyway. In the data
  // viewer the input shows what it is saved with. A plugin's input never
  // keeps one: it mounts again on every refetch with the value the plugin
  // just worked out, which a different held value does not override.
  const holdsChangedValue = () => {
    if (inDataViewerMode || isPluginVariableInput) return false;
    const current = variableInputValues?.[variable_name];
    if (!hasVariableInputValue(current)) return false;
    const isPair =
      typeof current === "object" &&
      !(current instanceof Date) &&
      !Array.isArray(current);
    if (isPair !== (variable_options_source === "date-range")) return false;
    return !valuesEqual(
      current,
      normalizeVariableInputValue({ variable_options_source, initial_value }),
    );
  };
  const [keepsCurrentValue] = useState(holdsChangedValue);

  // Initialize updatedMetadata when metadata or variableInputValues change
  useEffect(() => {
    if (metadata) {
      const newUpdatedMetadata = updateObjectWithVariableInputs({
        args: { ...metadata },
        variableInputs: variableInputValues,
      });
      setUpdatedMetadata(newUpdatedMetadata);
    }
  }, [metadata, variableInputValues]);

  // Register this Variable Input's date format under its variable name so the
  // date-resolution pass in updateObjectWithVariableInputs can normalize the
  // value to ISO before it reaches plugins. DashboardLoader pre-populates the
  // format map at boot for host gridItems, but never recurses into a map
  // layer's popupConfig.gridItems — so popup-internal date/date-range/slider
  // Variable Inputs need to self-register on mount, or their values arrive at
  // the backend as null (parseDate falls through to the default format and
  // can't parse the slider's outputFormat strings).
  useEffect(() => {
    if (!setVariableInputDateFormats || !variable_name) return;
    const dateFormat = getVariableInputDateFormat({
      variable_options_source,
      metadata,
    });
    if (!dateFormat) return;
    setVariableInputDateFormats((prev) => {
      if (prev?.[variable_name] === dateFormat) return prev;
      return { ...prev, [variable_name]: dateFormat };
    });
  }, [
    variable_name,
    variable_options_source,
    metadata,
    setVariableInputDateFormats,
  ]);

  const updateVariableInputs = useCallback(
    (new_value) => {
      const newVariableValues = getPublishedVariableInputValues(
        variable_name,
        new_value,
      );
      if (newVariableValues) {
        setVariableInputValues((prevVariableInputValues) => ({
          ...prevVariableInputValues,
          ...newVariableValues,
        }));
      }
      // Tell the dashboard which keys this grid item publishes, so they are
      // released when it is deleted or renamed. Absent inside a popup, whose
      // scoped provider does not track ownership.
      if (isPluginVariableInput) {
        registerPluginVariableInput?.(
          gridItemUUID,
          variable_name,
          newVariableValues ? Object.keys(newVariableValues) : [variable_name],
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      variable_name,
      setVariableInputValues,
      registerPluginVariableInput,
      gridItemUUID,
      isPluginVariableInput,
    ],
  );

  // Whether this run of the effect below is its first, the mount; later runs
  // follow a change to the input's own settings, which republish unless it was
  // given the name of a variable that holds a value already.
  const mountedRef = useRef(false);
  const publishedNameRef = useRef(variable_name);

  useEffect(() => {
    setLabel(variable_name);
    const renamed = publishedNameRef.current !== variable_name;
    const keepCurrent = mountedRef.current
      ? renamed && holdsChangedValue()
      : keepsCurrentValue;
    mountedRef.current = true;
    publishedNameRef.current = variable_name;
    if (variable_options_source) {
      let initialVariableValue = keepCurrent
        ? variableInputValues[variable_name]
        : initial_value;
      let variableValue = initialVariableValue;

      // Sets the type to the variable_options_source if not a dropdown
      if (
        nonDropDownVariableInputTypes.some(
          (type) =>
            (typeof type === "string" && type === variable_options_source) ||
            (typeof type === "object" &&
              type.value === variable_options_source),
        ) ||
        Array.isArray(variable_options_source)
      ) {
        setType(variable_options_source);
      } else {
        const selectedArg = visualizationArgs.find((obj) => {
          return obj.label === variable_options_source;
        });
        if (selectedArg) {
          setType(selectedArg.argOptions);
          initialVariableValue = findSelectOptionByValue(
            selectedArg.argOptions,
            initialVariableValue,
          );
        } else {
          setType([]);
        }
      }

      // A number input publishes a parsed number and an unset checkbox
      // publishes false. Shared with DashboardLoader's preload so a preloaded
      // plugin value matches what this component publishes on mount.
      if (
        !keepCurrent &&
        (variable_options_source === "number" ||
          (variable_options_source === "checkbox" && initial_value === null))
      ) {
        initialVariableValue = normalizeVariableInputValue({
          variable_options_source,
          initial_value,
        });
        variableValue = initialVariableValue;
      }
      setValue(initialVariableValue);

      if (!inDataViewerMode && !keepCurrent) {
        updateVariableInputs(variableValue);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variable_name, initial_value, variable_options_source]);

  // Whether the effect below has run before. On the mount it is the effect
  // above that sets the starting value, while the context still holds what it
  // held before that value was published: syncing that in as well would show
  // it for a render, a date range's pair reading "[object Object]" in a text
  // input. An input without a source has its value set only here.
  const syncedRef = useRef(false);

  useEffect(() => {
    const isMount = !syncedRef.current;
    syncedRef.current = true;
    if (isMount && variable_options_source) return;
    let newValue = variableInputValues[variable_name];
    if (Array.isArray(type) && type.length > 0) {
      newValue = findSelectOptionByValue(type, newValue);
    }
    // hasVariableInputValue, not truthiness, so a 0 or false arriving from the
    // context still syncs into local state.
    if (hasVariableInputValue(newValue) && value !== newValue) {
      setValue(newValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variableInputValues]);

  const handleInputChange = useCallback(
    (e) => {
      let inputValue = e;
      if (variable_options_source === "number") {
        inputValue = toNumberOrEmpty(e);
      }
      setValue(inputValue);
      onChange(inputValue);

      if (
        Array.isArray(type) ||
        type === "checkbox" ||
        type === "slider" ||
        type === "csv-uploader" ||
        type === "dropdown"
      ) {
        if (!inDataViewerMode) {
          updateVariableInputs(e.value ?? e);
        }
      }
    },
    [
      variable_options_source,
      onChange,
      type,
      inDataViewerMode,
      updateVariableInputs,
    ],
  );

  function handleInputRefresh() {
    if (!inDataViewerMode) {
      updateVariableInputs(value);
    }
  }

  function displayDateOuput() {
    const dateValue = value?.startDate || value;
    // Preset sentinels ('latest') aren't dates — show the human label instead
    // of attempting to format them (which would read "Invalid date format").
    if (isPreset(dateValue)) {
      return DATE_PRESET_LABELS[dateValue];
    }
    const parsedDate = parseDate(dateValue, updatedMetadata?.format, true);
    if (!parsedDate) {
      return "Invalid date format";
    }
    return parsedDate;
  }

  if (Array.isArray(type) || type === "checkbox") {
    return (
      <StyledDiv>
        <DataInput
          label={show_label ? label : ""}
          type={type}
          value={value}
          onChange={handleInputChange}
        />
      </StyledDiv>
    );
  } else if (type === "slider") {
    const isArrayMode = updatedMetadata?.dataType === "Array";
    const missingKeys = [];

    if (!updatedMetadata) {
      missingKeys.push("dataType");
    } else if (isArrayMode) {
      // Array mode requires a values array
      if (!Array.isArray(updatedMetadata.values)) missingKeys.push("values");
    } else {
      // Number/Date mode: original validation
      const alwaysRequiredKeys = ["step", "min", "max", "dataType"];
      const hasInitialValue = updatedMetadata?.initialValue != null;
      const hasInitialRange = updatedMetadata?.initialRange != null;
      alwaysRequiredKeys.forEach((key) => {
        if (updatedMetadata[key] == null) missingKeys.push(key);
      });
      if (!hasInitialValue && !hasInitialRange) {
        missingKeys.push("initialValue or initialRange");
      }
    }
    if (missingKeys.length > 0) {
      return <div data-testid="slider-missing-metadata" />;
    }

    return (
      <StyledDiv>
        <Slider
          variable_name={variable_name}
          keepValue={keepsCurrentValue}
          label={show_label ? label : ""}
          step={updatedMetadata.step}
          min={updatedMetadata.min}
          max={updatedMetadata.max}
          initialValue={updatedMetadata.initialValue}
          initialRange={updatedMetadata.initialRange}
          rangeMode={isArrayMode ? false : updatedMetadata.rangeMode}
          outputFormat={updatedMetadata.outputFormat}
          dataType={updatedMetadata.dataType}
          dateTimeDelta={updatedMetadata?.dateTimeDelta}
          values={updatedMetadata.values}
          labels={updatedMetadata.labels}
          speeds={
            Array.isArray(updatedMetadata?.speedOptions)
              ? updatedMetadata.speedOptions.map((v) => {
                  // Map value to label
                  if (v === 2000) return { label: "Extra Slow", value: 2000 };
                  if (v === 1000) return { label: "Slow", value: 1000 };
                  if (v === 500) return { label: "Medium", value: 500 };
                  if (v === 250) return { label: "Fast", value: 250 };
                  if (v === 100) return { label: "Extra Fast", value: 100 };
                  return { label: `${v}ms`, value: v };
                })
              : undefined
          }
          onChange={handleInputChange}
          alignSteps={updatedMetadata.alignSteps}
          alignOffset={updatedMetadata.alignOffset}
        />
      </StyledDiv>
    );
  } else if (type === "dropdown") {
    return (
      <StyledDiv>
        <DataSelect
          label={show_label ? label : ""}
          selectedOption={findSelectOptionByValue(
            updatedMetadata?.choices || [],
            value,
          )}
          onChange={(option) => handleInputChange(option?.value)}
          options={updatedMetadata?.choices || []}
          creatable={true}
        />
      </StyledDiv>
    );
  } else if (type === "csv-uploader") {
    const requiredKeys = ["headers"];
    const missingKeys = requiredKeys.filter((key) => metadata?.[key] == null);

    if (!metadata || missingKeys.length > 0) {
      return (
        <div data-testid="csvuploader-missing-metadata">
          Missing required metadata: {missingKeys}
        </div>
      );
    }
    return (
      <StyledDiv>
        {show_label && (
          <label>
            <b>{label}</b>:
          </label>
        )}
        <CSVUploader headers={metadata.headers} onChange={handleInputChange} />
      </StyledDiv>
    );
  } else {
    return (
      <StyledDiv>
        {type !== "date-range" && show_label && (
          <label>
            <b>{label}</b>:
          </label>
        )}
        <FlexDiv>
          <InputDiv>
            <DataInput
              type={type}
              value={value}
              onChange={handleInputChange}
              inputProps={updatedMetadata}
            />
            {inDataViewerMode && type && type.includes("date") && (
              <div style={{ marginTop: "1rem" }}>
                <label>
                  <b>Example Date Output</b>:
                </label>{" "}
                <span aria-label="Example Date Output Span">
                  {displayDateOuput()}
                </span>
              </div>
            )}
          </InputDiv>
          <ButtonDiv>
            <TooltipButton
              onClick={handleInputRefresh}
              tooltipPlacement={"left"}
              tooltipText={"Refresh variable input"}
              variant={"warning"}
              style={{ height: "100%" }}
              aria-label={"Refresh variable input"}
            >
              <BsArrowClockwise />
            </TooltipButton>
          </ButtonDiv>
        </FlexDiv>
      </StyledDiv>
    );
  }
};

VariableInput.propTypes = {
  initial_value: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.bool,
    PropTypes.number,
    PropTypes.object,
    PropTypes.array,
  ]),
  show_label: PropTypes.bool,
  variable_name: PropTypes.string,
  variable_options_source: PropTypes.oneOfType([
    PropTypes.string,
    PropTypes.arrayOf(
      PropTypes.oneOfType([
        PropTypes.string,
        PropTypes.shape({ label: PropTypes.string, value: PropTypes.any }),
      ]),
    ),
  ]), // This is where the name of the source comes in like in the dropdown
  onChange: PropTypes.func,
  metadata: PropTypes.shape({
    min: PropTypes.oneOfType([
      PropTypes.number,
      PropTypes.string,
      PropTypes.instanceOf(Date),
    ]), // For slider metadata
    max: PropTypes.oneOfType([
      PropTypes.number,
      PropTypes.string,
      PropTypes.instanceOf(Date),
    ]), // For slider metadata
    step: PropTypes.number, // For slider metadata
    dataType: PropTypes.string, // For slider metadata
    initialValue: PropTypes.oneOfType([PropTypes.string, PropTypes.number]), // For slider metadata
    initialRange: PropTypes.arrayOf(
      PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    ), // For slider metadata
    rangeMode: PropTypes.bool, // For slider metadata
    outputFormat: PropTypes.string, // For slider metadata
    dateTimeDelta: PropTypes.string, // For slider metadata
    headers: PropTypes.arrayOf(PropTypes.string), // For CSVUploader metadata
    format: PropTypes.string, // For date parsing in various inputs
  }),
};

// Custom comparison that ignores context changes that don't affect VariableInput
const arePropsEqual = (prevProps, nextProps) => {
  // Only check the props that actually affect VariableInput rendering
  const relevantKeys = [
    "variable_name",
    "show_label",
    "initial_value",
    "variable_options_source",
    "metadata",
  ];
  return relevantKeys.every((key) =>
    valuesEqual(prevProps[key], nextProps[key]),
  );
};

export default memo(VariableInput, arePropsEqual);
