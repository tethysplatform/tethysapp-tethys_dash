import PropTypes from "prop-types";
import {
  useEffect,
  useState,
  memo,
  useRef,
  useContext,
  useMemo,
  Fragment,
} from "react";
import Image from "components/visualizations/Image";
import ImageSequence from "components/visualizations/ImageSequence";
import ImageCollection from "components/visualizations/ImageCollection";
import { useEnlargedView } from "components/visualizations/EnlargedImage";
import Text from "components/visualizations/Text";
import VariableInput from "components/visualizations/VariableInput";
import MapVisualization from "components/visualizations/Map";
import BasePlot from "components/visualizations/BasePlot";
import Card from "components/visualizations/Card";
import DataTable from "components/visualizations/DataTable";
import ModuleLoader from "components/visualizations/ModuleLoader";
import {
  getVisualization,
  updateObjectWithVariableInputs,
  findSelectOptionByValue,
  findUnresolvedFeatureTokens,
  pendingSecretArgs,
  storedSecretArgs,
} from "components/visualizations/utilities";
import {
  AppContext,
  EditingContext,
  VariableInputsContext,
  GridItemContext,
  LayoutContext,
} from "components/contexts/Contexts";
import { valuesEqual } from "components/modals/utilities";
import styled from "styled-components";
import Spinner from "react-bootstrap/Spinner";
import { WebsocketContext } from "components/contexts/WebSocketContext";
import ProgressBar from "react-bootstrap/ProgressBar";
import LiveChat from "components/visualizations/LiveChat";
import { annotationEditingPropType } from "components/map/useAnnotationEditing";

const StyledSpinner = styled(Spinner)`
  margin: auto;
  display: block;
`;

const SpinnerContainer = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
  width: 100%;
`;

const StyledH2 = styled.h2`
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
  text-align: center;
  word-wrap: break-word;
  word-break: break-word;
  white-space: pre-wrap;
  overflow: auto;
  padding: 1rem;
`;

const CenteredContainer = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-height: 100%;
  width: 100%;
`;

const FeaturePendingShell = styled.div`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  height: 100%;
  width: 100%;
  padding: 1rem;
  text-align: center;
  color: #495057;
  background: repeating-linear-gradient(
    45deg,
    #f8f9fa,
    #f8f9fa 10px,
    #f1f3f5 10px,
    #f1f3f5 20px
  );
  border-radius: 4px;
`;

const FeaturePendingTitle = styled.div`
  font-weight: 600;
  font-size: 0.95rem;
  margin-bottom: 0.25rem;
`;

const FeaturePendingHint = styled.div`
  font-size: 0.8rem;
  color: #6c757d;
  word-break: break-word;
`;

// A copy of a value through its arrays and plain objects; anything else, a
// Date say, is the same value.
const copyPlain = (value) => {
  if (Array.isArray(value)) return value.map(copyPlain);
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, copyPlain(item)]),
    );
  }
  return value;
};

// An image item's enlarged view is kept here, above the switch below: a
// refresh puts the loader in place of the image component while it fetches,
// and the view stays open through that (see useEnlargedView).
export const Visualization = memo((props) => {
  const { vizType, vizData, vizMetadata, dataviewerViz } = props;
  // Clicking an image enlarges it only while viewing: in edit mode a click on
  // a tile selects, drags or resizes it, and the editor's preview is already
  // in a modal.
  const { isEditing } = useContext(EditingContext) ?? {};
  const { onEnlarge, view } = useEnlargedView({
    enabled: !!vizMetadata?.enlargeOnClick && !isEditing && !dataviewerViz,
    vizType,
    vizData,
  });

  return (
    <>
      <VisualizationContent {...props} onEnlarge={onEnlarge} />
      {view}
    </>
  );
});

const VisualizationContent = ({
  vizRef,
  vizType,
  vizData,
  vizMetadata,
  progressMessage,
  dataviewerViz,
  refreshCount,
  annotationEditing,
  onEnlarge,
}) => {
  if (progressMessage && vizType === "loader") {
    const msgObj = JSON.parse(progressMessage);
    const { message, percentageComplete } = msgObj;
    const percent =
      percentageComplete !== undefined ? Math.round(percentageComplete) : null;

    return (
      <CenteredContainer>
        <StyledH2>{message}</StyledH2>
        {percent !== null && (
          <ProgressBar
            now={percent}
            label={`${percentageComplete}%`}
            style={{ margin: "0 auto", width: "60%" }}
          />
        )}
        <SpinnerContainer>
          <StyledSpinner
            data-testid="Progress Message Loading..."
            animation="border"
            variant="info"
          />
        </SpinnerContainer>
      </CenteredContainer>
    );
  }

  switch (vizType) {
    case "unknown":
      return <div data-testid="Source_Unknown" />;
    case "image":
      return (
        <Image
          source={vizData.source}
          alt={vizData.alt}
          imageError={vizData.imageError}
          visualizationRef={vizRef}
          keepAspectRatio={!!vizMetadata.enforceAspectRatio}
          onEnlarge={onEnlarge}
        />
      );
    case "imageSequence":
      return (
        <ImageSequence
          urls={vizData.urls}
          activeUrl={vizData.activeUrl}
          alt={vizData.alt}
          imageError={vizData.imageError}
          visualizationRef={vizRef}
          onEnlarge={onEnlarge}
        />
      );
    case "imageCollection":
      return (
        <ImageCollection
          urls={vizData.urls}
          title={vizData.title}
          columns={vizData.columns}
          imageError={vizData.imageError}
          visualizationRef={vizRef}
          onEnlarge={onEnlarge}
        />
      );
    case "text":
      return (
        <Text
          textValue={vizData.text}
          visualizationRef={vizRef}
          hideScrollbar={!!vizMetadata.hideScrollbar}
          verticalAlign={vizMetadata.verticalAlign}
        />
      );
    case "variableInput":
      return (
        <VariableInput
          variable_name={vizData.variable_name}
          initial_value={vizData.initial_value}
          show_label={vizData.show_label}
          variable_options_source={vizData.variable_options_source}
          metadata={vizData.metadata}
          onChange={vizData.onChange ?? (() => {})}
        />
      );
    case "map":
      return (
        <MapVisualization
          visualizationRef={vizRef}
          baseMap={vizData.baseMap}
          layers={vizData.layers}
          layerControl={vizData.layerControl}
          // Placement follows the plotly settings' rule: the dashboard's
          // grid-item metadata wins over what the plugin returned.
          mapControls={vizMetadata?.mapControls}
          pluginMapControls={vizData.mapControls}
          mapExtent={vizData.map_extent}
          mapConfig={vizData.mapConfig}
          mapDrawing={vizData.mapDrawing}
          mapSelection={vizData.mapSelection}
          // From the settings, not the fetched data: annotation groups are
          // dashboard-authored, so a plugin map gets them too, and editing
          // them changes no args and so fetches nothing.
          annotationGroups={vizMetadata?.annotations}
          annotationEditing={annotationEditing}
          dataviewerViz={dataviewerViz}
          refreshCount={refreshCount}
        />
      );
    case "plotly":
      return (
        <BasePlot
          data={vizData.data}
          layout={vizData.layout}
          config={vizData.config}
          visualizationRef={vizRef}
          metadata={{
            ...vizMetadata,
            // Plugin-driven subplot toggle opt-in: a plugin can enable the
            // feature by returning these keys at the top level of its
            // figure. Grid-item metadata (authored in the dashboard) takes
            // precedence so it can override the plugin default later.
            toggle_subplots:
              vizMetadata.toggle_subplots ?? vizData.toggle_subplots,
            subplot_toggle:
              vizMetadata.subplot_toggle ?? vizData.subplot_toggle,
            min_plot_height:
              vizMetadata.min_plot_height ?? vizData.min_plot_height,
            min_plot_width:
              vizMetadata.min_plot_width ?? vizData.min_plot_width,
          }}
        />
      );
    case "card":
      return (
        <Card
          title={vizData.title}
          description={vizData.description}
          data={vizData.data}
          visualizationRef={vizRef}
        />
      );
    case "table":
      return (
        <DataTable
          data={vizData.data}
          title={vizData.title}
          subtitle={vizData.subtitle}
          visualizationRef={vizRef}
        />
      );
    case "liveChat":
      return (
        <LiveChat
          requestId={vizData.requestId}
          chatHistory={vizData.chatHistory}
        />
      );
    case "custom":
      return (
        <ModuleLoader
          url={vizData.url}
          scope={vizData.scope}
          module={vizData.module}
          remoteType={vizData.remoteType}
          props={vizData.props}
        />
      );
    case "vizWarning":
      return (
        <StyledH2>
          {vizData.warnings.map((warning, index) => (
            <Fragment key={index}>
              {warning}
              <br />
            </Fragment>
          ))}
        </StyledH2>
      );
    case "featurePending":
      return (
        <FeaturePendingShell data-testid="feature-pending-tile">
          <FeaturePendingTitle>Awaiting feature selection</FeaturePendingTitle>
          <FeaturePendingHint>
            {vizData.source ? `${vizData.source} renders ` : "Renders "}
            when a feature is clicked on the map
            {vizData.pendingTokens && vizData.pendingTokens.length > 0
              ? ` (resolves \${${vizData.pendingTokens.join("}, ${")}}).`
              : "."}
          </FeaturePendingHint>
        </FeaturePendingShell>
      );
    case "vizError":
      return <StyledH2>{vizData.error}</StyledH2>;
    default:
      return (
        <SpinnerContainer>
          <StyledSpinner
            data-testid="Loading..."
            animation="border"
            variant="info"
          />
        </SpinnerContainer>
      );
  }
};

const BaseVisualization = () => {
  const {
    gridItemSource,
    gridItemArgsString,
    gridItemMetadataString,
    gridItemUUID,
    shouldLoad,
  } = useContext(GridItemContext);
  const [vizType, setVizType] = useState("loader");
  const [vizData, setVizData] = useState({});
  const [vizMetadata, setVizMetadata] = useState({});
  const { visualizations } = useContext(AppContext);
  // The dashboard's provider sits above every tile, a layer popup's included:
  // the popup's own layout reuses DashboardLayout under the same tree.
  const {
    uuid: dashboardUUID,
    pendingSecrets,
    storedSecrets,
    editable,
  } = useContext(LayoutContext) ?? {};
  const {
    variableInputValues,
    variableInputDateFormats,
    variableInputSliderMeta,
  } = useContext(VariableInputsContext);
  const gridItemArgsWithVariableInputs = useRef(0);
  // Source of the last fetch, tracked alongside the args above. Args alone
  // under-identify a request: when this component instance is reused for a
  // different source (popup gridItems share RGL `i` keys across layers) two
  // plugins can resolve to deep-equal args — e.g. colocated popup layers
  // whose plots share {station, start_time, end_time} — and the fetch would
  // be skipped, leaving the previous source's data on screen.
  const gridItemSourceFetched = useRef(null);
  const gridItemMetadataWithVariableInputs = useRef(0);
  const customMessages = useRef({});
  const [refreshCount, setRefreshCount] = useState(0);
  const { isEditing } = useContext(EditingContext);
  // What this tile's secrets are, by the request: an editor's sends the
  // secrets entered for it and not saved yet; any request relies on the ones
  // stored for the args left out. Either changing refetches the tile -- once
  // a secret is entered, and once a save stores or clears one.
  //
  // The object is kept while its content is equal, since a secret entered
  // for any tile gives every tile new `pendingSecrets`, and the effect below
  // that depends on it would otherwise re-run each tile's fetch check.
  const secretStateKept = useRef(null);
  const secretState = useMemo(() => {
    const next = {
      pending: isEditing
        ? pendingSecretArgs(pendingSecrets, {
            tile: gridItemUUID,
            layer: "",
            source: gridItemSource,
          })
        : {},
      stored: storedSecretArgs(storedSecrets, {
        tile: gridItemUUID,
        layer: "",
      }),
    };
    if (!valuesEqual(secretStateKept.current, next)) {
      secretStateKept.current = next;
    }
    return secretStateKept.current;
  }, [isEditing, pendingSecrets, storedSecrets, gridItemUUID, gridItemSource]);
  const secretStateFetched = useRef(null);
  const dashboardVizRef = useRef();
  const { getMessageForRequest } = useContext(WebsocketContext);
  const requestId = useRef(gridItemUUID);
  // Ref to track if we've already loaded for this source with empty args
  const loadedEmptyArgsForSource = useRef({});

  useEffect(() => {
    const args = JSON.parse(gridItemArgsString);
    if (gridItemSource === "") {
      setVizType("unknown");
    } else if (gridItemSource === "Variable Input") {
      setVizType("variableInput");
      setVizData({
        variable_name: args.variable_name,
        initial_value: args.initial_value,
        show_label: args.show_label,
        variable_options_source: args.variable_options_source,
        metadata: args["variable_options_source.metadata"],
      });
    } else {
      setVariableDependentVisualizations({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridItemSource, gridItemArgsString, gridItemMetadataString]);

  useEffect(() => {
    if (!["", "Variable Input"].includes(gridItemSource)) {
      setVariableDependentVisualizations({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variableInputValues, shouldLoad, secretState]);

  // The refresh interval outlives the render that set it up, so it calls
  // through this ref. Calling the function directly would refresh with the
  // variable input values from that render rather than the current ones.
  const setVariableDependentVisualizationsRef = useRef();
  setVariableDependentVisualizationsRef.current =
    setVariableDependentVisualizations;

  useEffect(() => {
    const gridMetadata = JSON.parse(gridItemMetadataString);
    const refreshRate = gridMetadata.refreshRate;
    if (
      refreshRate &&
      refreshRate > 0 &&
      !["", "Text", "Variable Input"].includes(gridItemSource)
    ) {
      const interval = setInterval(
        () => {
          if (!isEditing) {
            setRefreshCount((prev) => prev + 1);
            setVariableDependentVisualizationsRef.current({ refresh: true });
          }
        },
        // Minutes, decimals included: 0.5 is every 30 seconds.
        Number(refreshRate) * 1000 * 60,
      );
      return () => clearInterval(interval);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridItemMetadataString, isEditing, shouldLoad]);

  async function setVariableDependentVisualizations({ refresh }) {
    const args = JSON.parse(gridItemArgsString);
    const gridMetadata = JSON.parse(gridItemMetadataString);
    const visualization = findSelectOptionByValue(
      visualizations,
      gridItemSource,
      "source",
    );
    const sourceType = visualization?.type;
    const sourceArgs = visualization?.args;

    const itemData = { source: gridItemSource, args: args };
    const updatedGridItemArgs = updateObjectWithVariableInputs({
      args,
      variableInputs: variableInputValues,
      variableInputDateFormats,
    });

    const updatedGridItemMetadata = updateObjectWithVariableInputs({
      args: gridMetadata,
      variableInputs: variableInputValues,
      variableInputDateFormats,
    });
    const customMessaging = gridMetadata.customMessaging;

    // Applied before the fetch below, never after it: this metadata was
    // substituted with the variable values of this call, and a variable the
    // args don't reference (a plot's vertical line tied to a slider) can
    // change while the fetch is out. That change applies its own metadata
    // without fetching, which a late write from here would then undo.
    if (
      !valuesEqual(
        gridItemMetadataWithVariableInputs.current,
        updatedGridItemMetadata,
      )
    ) {
      gridItemMetadataWithVariableInputs.current = updatedGridItemMetadata;
      setVizMetadata(updatedGridItemMetadata);
    }

    // Only allow the empty args load to run once per source unless refresh is true
    const isEmptyArgs = gridItemSource && Object.keys(args).length === 0;
    const alreadyLoadedEmptyArgs =
      loadedEmptyArgsForSource.current[gridItemSource];

    // ImageSequence fast-path: when only a slider variable changed,
    // just update activeUrl instead of regenerating the full URL list.
    if (
      vizType === "imageSequence" &&
      gridItemSource === "Custom Image" &&
      !refresh &&
      shouldLoad
    ) {
      const newActiveUrl = updatedGridItemArgs.image_source;
      if (newActiveUrl && newActiveUrl !== vizData.activeUrl) {
        gridItemArgsWithVariableInputs.current = updatedGridItemArgs;
        setVizData((prev) => ({ ...prev, activeUrl: newActiveUrl }));
      }
      // Still check if non-slider args changed (e.g. a dropdown variable in the URL).
      // If urls need regeneration, fall through to the full getVisualization below.
      const prevUrls = vizData.urls;
      if (prevUrls && !prevUrls.includes(newActiveUrl)) {
        refresh = true;
      }
    }

    if (
      (refresh ||
        (isEmptyArgs && !alreadyLoadedEmptyArgs) ||
        (!isEmptyArgs &&
          (!valuesEqual(
            gridItemArgsWithVariableInputs.current,
            updatedGridItemArgs,
          ) ||
            gridItemSourceFetched.current !== gridItemSource ||
            !valuesEqual(customMessages.current, customMessaging) ||
            !valuesEqual(secretStateFetched.current, secretState)))) &&
      shouldLoad
    ) {
      if (isEmptyArgs) {
        loadedEmptyArgsForSource.current[gridItemSource] = true;
      }
      itemData.args = updatedGridItemArgs;
      itemData.requestId = requestId.current;
      // A copy of its own: the args go on to the visualization, which may
      // write into them -- the built-in map's layer pass sets each layer's
      // zIndex and swaps a stored style file for the style it names. Kept
      // as the same objects, the next comparison would read that as the args
      // having changed, refetch on every variable change, and hand the map
      // new layers, which it rebuilds and downloads again.
      gridItemArgsWithVariableInputs.current = copyPlain(updatedGridItemArgs);
      gridItemSourceFetched.current = gridItemSource;
      customMessages.current = customMessaging;
      secretStateFetched.current = secretState;

      // Edit-time gate: when args reference `${feature.<key>}` and no
      // feature is in scope (e.g., the popup layout editor before a
      // feature is clicked at runtime), the host substitution pass
      // preserves the raw token. Calling the plugin with a literal
      // "${feature.comid}" would error out and clutter the editor with
      // failure messages, so render a friendly placeholder instead and
      // skip the fetch. The next render that *does* have feature.* in
      // scope will resolve the tokens, the args will differ from the
      // ref above, and getVisualization will fire normally.
      const pendingFeatureTokens =
        findUnresolvedFeatureTokens(updatedGridItemArgs);
      if (pendingFeatureTokens.length > 0) {
        setVizType("featurePending");
        setVizData({
          source: gridItemSource,
          pendingTokens: pendingFeatureTokens,
        });
        return;
      }

      await getVisualization({
        setVizType,
        setVizData,
        sourceType,
        sourceArgs,
        itemData,
        dashboardUUID,
        tileUUID: gridItemUUID,
        argsString: gridItemArgsString,
        metadataString: gridItemMetadataString,
        variableInputValues,
        dashboardView: true,
        vizLoadingIcon: findSelectOptionByValue(
          visualizations,
          gridItemSource,
          "source",
        )?.loading_icon,
        variableInputDateFormats,
        variableInputSliderMeta,
        refresh,
        secretArgs: secretState.pending,
        // By who may edit the dashboard, not by edit mode: a popup's tiles are
        // never in edit mode, and an editor's request runs as sent only when
        // it carries every arg.
        allArgs: editable,
        optionalArgs: visualization?.optional_args ?? [],
      });
    }
  }

  return (
    <Visualization
      vizRef={dashboardVizRef}
      vizType={vizType}
      vizData={vizData}
      vizMetadata={vizMetadata}
      progressMessage={getMessageForRequest(requestId.current)}
      refreshCount={refreshCount}
    />
  );
};

Visualization.propTypes = {
  vizRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
  vizType: PropTypes.string, // determines the type of visualization to be displayed
  vizData: PropTypes.object, // contains information for the various visualization args
  dataviewerViz: PropTypes.bool, // determines if the visualization is in the dataviewer
  progressMessage: PropTypes.string, // stringified object that contains message and percentageComplete (if provided)
  vizMetadata: PropTypes.object, // contains metadata for the visualization
  // Increments each time BaseVisualization's refreshRate interval ticks.
  // Forwarded to MapVisualization so dynamic_map_layer plugins can force
  // a re-fetch even when their args are unchanged.
  refreshCount: PropTypes.number,
  // The data viewer's annotation editing for a map preview; never given on the
  // dashboard. See map/useAnnotationEditing.js.
  annotationEditing: annotationEditingPropType,
};

VisualizationContent.propTypes = {
  ...Visualization.propTypes,
  // Opens the item's enlarged view; given only while Click to Enlarge is on.
  // A collection passes the clicked image's position.
  onEnlarge: PropTypes.func,
};

// Custom comparison function for BaseVisualization
const areBasePropsEqual = (prevProps, nextProps) => {
  // Only rerender if the actual props that affect visualization change
  return (
    valuesEqual(prevProps.source, nextProps.source) &&
    valuesEqual(prevProps.argsString, nextProps.argsString) &&
    valuesEqual(prevProps.metadataString, nextProps.metadataString) &&
    valuesEqual(prevProps.shouldLoad, nextProps.shouldLoad) &&
    valuesEqual(prevProps.uuid, nextProps.uuid) &&
    valuesEqual(prevProps.vizMetadata, nextProps.vizMetadata)
  );
};

export default memo(BaseVisualization, areBasePropsEqual);
Visualization.displayName = "Visualization";
