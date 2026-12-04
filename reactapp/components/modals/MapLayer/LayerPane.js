import PropTypes from "prop-types";
import NormalInput from "components/inputs/NormalInput";
import {
  LAYER_PROPERTY_GROUPS,
  layerPropertiesOptions,
  ZOOM_LIMIT_SOURCE_TYPES,
  ZOOM_ON_CHANGE_SOURCE_TYPES,
} from "components/map/utilities";
import {
  DECORATION_HIDDEN_LAYER_PROPS,
  isDecorationSourceType,
} from "components/map/decorationLayers";
import InputTable from "components/inputs/InputTable";
import { memo, useId } from "react";
import styled from "styled-components";
import { spaceAndCapitalize } from "components/modals/utilities";
import Toggle from "components/inputs/Toggle";

const PaddedDiv = styled.div`
  padding-bottom: 1rem;
  display: flex;
  width: 100%;
  gap: 5rem;
`;

const GroupHeading = styled.h6`
  font-weight: bold;
`;

// The registry rows this layer can use. Rows, placeholders and types are all
// built from this one list: `handlePropertyChange` indexes rows by position,
// so the three arrays have to be filtered together.
//
// Zoom To Layer On Change needs a layer the map can be fitted to: a dynamic
// plugin layer, or a static source whose data the browser holds. The Zoom
// Limit needs one the Layers control's magnifier can fit, which adds the
// decoration layers.
const layerPropertyKeys = (sourceType, isDynamicLayer) => {
  const isDecoration = isDecorationSourceType(sourceType);
  const offered = {
    zoomToLayerOnChange:
      isDynamicLayer || ZOOM_ON_CHANGE_SOURCE_TYPES.includes(sourceType),
    zoomLimit: isDynamicLayer || ZOOM_LIMIT_SOURCE_TYPES.includes(sourceType),
  };
  return Object.keys(layerPropertiesOptions).filter(
    (key) =>
      !(isDecoration && DECORATION_HIDDEN_LAYER_PROPS.includes(key)) &&
      offered[key] !== false,
  );
};

// One group's table. Its rows, placeholders, types and change handler all come
// from `keys`, its own list: InputTable counts each table's rows from 0, so a
// handler that mapped a row back through another table's list would edit the
// wrong prop. Derived during render, not mirrored into state: a copy synced by
// an effect lags one render behind a source-type change, and the table then
// reads a placeholder for a row the list no longer has.
const PropertyGroupTable = ({ title, keys, layerProps, setLayerProps }) => {
  const headingId = useId();
  const rows = keys.map((key) => ({
    rawProperty: key,
    property: spaceAndCapitalize(key),
    value: layerProps[key] ?? "",
  }));
  const placeholders = keys.map((key) => ({
    value: layerPropertiesOptions[key].placeholder,
  }));
  const types = keys.map((key) => layerPropertiesOptions[key].type);

  function handlePropertyChange({ newValue, rowIndex }) {
    const updatedLayerProps = JSON.parse(JSON.stringify(layerProps));
    updatedLayerProps[keys[rowIndex]] = newValue;
    setLayerProps(updatedLayerProps);
  }

  return (
    <section aria-labelledby={headingId}>
      <GroupHeading id={headingId}>{title}</GroupHeading>
      <InputTable
        onChange={handlePropertyChange}
        values={rows}
        disabledFields={["property"]}
        hiddenFields={["rawProperty"]}
        placeholders={placeholders}
        types={types}
        show_placeholder_on_hover={true}
      />
    </section>
  );
};

PropertyGroupTable.propTypes = {
  title: PropTypes.string.isRequired,
  keys: PropTypes.arrayOf(PropTypes.string).isRequired,
  layerProps: PropTypes.object.isRequired,
  setLayerProps: PropTypes.func.isRequired,
};

const LayerPane = ({
  layerProps,
  setLayerProps,
  sourceType,
  isDynamicLayer,
}) => {
  const propertyKeys = layerPropertyKeys(sourceType, isDynamicLayer);

  function onVisibilityToggle(newValue) {
    setLayerProps((previousLayerProps) => {
      const { layerVisibility, ...rest } = previousLayerProps;

      return newValue ? rest : { ...rest, layerVisibility: newValue }; // remove layerVisibility unless its false
    });
  }

  return (
    <>
      <PaddedDiv>
        <NormalInput
          label={"Name"}
          onChange={(e) => {
            setLayerProps((previousLayerProps) => ({
              ...previousLayerProps,
              ...{
                name: e.target.value,
              },
            }));
          }}
          value={layerProps.name ?? ""}
          type={"text"}
          divProps={{ style: { flex: 1 } }}
        />
        <Toggle
          checked={layerProps.layerVisibility !== false}
          label={"Default Visibility"}
          uncheckedLabel={"Invisible"}
          checkedLabel={"Visible"}
          onChange={onVisibilityToggle}
        />
      </PaddedDiv>
      {LAYER_PROPERTY_GROUPS.map(({ id, title }) => {
        const keys = propertyKeys.filter(
          (key) => layerPropertiesOptions[key].group === id,
        );
        // A table with no rows for this layer is left out, not shown empty.
        if (keys.length === 0) return null;
        return (
          // Keyed by group, not position, so a source-type change that hides a
          // whole table never hands its rows to the next table's InputTable.
          <PropertyGroupTable
            key={id}
            title={title}
            keys={keys}
            layerProps={layerProps}
            setLayerProps={setLayerProps}
          />
        );
      })}
    </>
  );
};

LayerPane.propTypes = {
  layerProps: PropTypes.shape({
    name: PropTypes.string, // name of the layer
    opacity: PropTypes.oneOfType([PropTypes.number, PropTypes.string]), // opacity of the layer (0-1)
    minResolution: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    maxResolution: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    minZoom: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    maxZoom: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    zoomLimit: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    layerVisibility: PropTypes.bool,
  }),
  setLayerProps: PropTypes.func,
  // The layer's source type; decoration layers omit rows that cannot apply.
  sourceType: PropTypes.string,
  // Whether the source is a dynamic plugin, which is offered the Zoom To Layer
  // rows whatever its type (see layerPropertyKeys).
  isDynamicLayer: PropTypes.bool,
};

export default memo(LayerPane);
