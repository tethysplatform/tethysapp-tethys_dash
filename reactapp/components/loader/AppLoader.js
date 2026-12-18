import PropTypes from "prop-types";
import { useState, useEffect, memo, useCallback, useMemo } from "react";
import { spaceAndCapitalize } from "components/modals/utilities";
import {
  nonDropDownVariableInputTypes,
  baseMapLayers,
  downloadJSONFile,
  SECRET_ARG_TYPE,
  secretArgsBySource,
} from "components/visualizations/utilities";
import { DEFAULT_DYNAMIC_LAYER_SOURCE } from "components/modals/MapLayer/runtimeLayerSource";
import tethysAPI from "services/api/tethys";
import appAPI from "services/api/app";
import LoadingAnimation from "components/loader/LoadingAnimation";
import {
  AppContext,
  AvailableDashboardsContext,
  PermissionGroupContext,
} from "components/contexts/Contexts";
import { Route } from "react-router-dom";
import NotFound from "components/error/NotFound";
import DashboardView from "views/Dashboard";
import LandingPage from "views/LandingPage";
import AppTourContextProvider from "components/contexts/AppTourContext";
import {
  handleGridItemExport,
  handleGridItemImport,
} from "components/dashboard/DashboardItem";
import { applyBatchIdentityRules } from "components/dashboard/importIdentity";
import IdleTimerManager from "components/loader/IdleTimerManager";
import WebsocketProvider from "components/contexts/WebSocketContext";
import { v4 as uuidv4 } from "uuid";

const APP_ID = process.env.TETHYS_APP_ID;
const LOADER_DELAY = process.env.TETHYS_LOADER_DELAY;
const contactUsEmail = process.env.TETHYSDASH_SUPPORT_EMAIL;
const contactUsGitHub = process.env.TETHYSDASH_SUPPORT_GITHUB;

function setupRoutes(dashboards) {
  const PATH_HOME = "/";
  const baseRoutes = [
    <Route path={PATH_HOME} element={<LandingPage />} key="route-home" />,
    <Route
      key={"dashboard-not-found"}
      path="/dashboard/*"
      element={<NotFound />}
    />,
  ];

  const dashboardRoutes = [];
  for (const dashboard of dashboards) {
    dashboardRoutes.push(
      <Route
        path={`/dashboard/${dashboard.uuid}`}
        element={<DashboardView {...dashboard} />}
        key={`route-${dashboard.uuid}`}
      />,
    );
  }
  const allRoutes = [...baseRoutes, ...dashboardRoutes];

  return allRoutes;
}

function Loader({ children }) {
  const [error, setError] = useState(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [appContext, setAppContext] = useState(null);
  const [availableDashboards, setAvailableDashboards] = useState([]);
  const [permissionGroups, setPermissionGroups] = useState([]);

  const handleError = (error) => {
    setTimeout(() => {
      setError(error);
    }, LOADER_DELAY);
  };

  useEffect(() => {
    if (availableDashboards.length > 0) {
      setAppContext((existingAppContext) => ({
        ...existingAppContext,
        routes: setupRoutes(availableDashboards),
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableDashboards]);

  useEffect(() => {
    const loadAppData = async () => {
      let tethysSession;
      let user = {
        username: null,
        firstName: null,
        lastName: null,
        email: null,
        isAuthenticated: true,
        isStaff: false,
      };
      let tethysApp;
      let dashboards;
      let visualizations;
      let allVisualizations = [];
      let mapLayerTemplates = [];
      let dynamicMapLayers = [];
      let visualizationArgs = [];
      let userAppPermissions = [];

      try {
        tethysSession = await tethysAPI.getSession();
      } catch (error) {
        if (error.response.status !== 401) {
          handleError(error);
          return;
        }
      }

      try {
        if (tethysSession) {
          [tethysApp, user, dashboards, visualizations, userAppPermissions] =
            await Promise.all([
              tethysAPI.getAppData(APP_ID),
              tethysAPI.getUserData(),
              appAPI.listDashboards(),
              appAPI.listVisualizations(),
              appAPI.getUserAppPermissions(),
            ]);
        } else {
          [tethysApp, dashboards, visualizations] = await Promise.all([
            tethysAPI.getAppData(APP_ID),
            appAPI.listDashboards(),
            appAPI.listVisualizations(),
          ]);
        }
      } catch (error) {
        handleError(error);
        return;
      }

      const mapLayerDynamicItems = [];
      for (const visualizationGroup of visualizations.visualizations) {
        const nonMapLayerItems = visualizationGroup.options.filter(
          (opt) => opt.type !== "map_layer",
        );
        const mapLayerTemplateItems = visualizationGroup.options.filter(
          (opt) => opt.type === "map_layer" && opt.dynamic_map_layer !== true,
        );
        mapLayerDynamicItems.push(
          ...visualizationGroup.options
            .filter(
              (opt) =>
                opt.type === "map_layer" && opt.dynamic_map_layer === true,
            )
            // The source type the plugin drives. A backend that predates the
            // key only ever serves GeoJSON plugins.
            .map((opt) => ({
              ...opt,
              dynamic_map_layer_source:
                opt.dynamic_map_layer_source ?? DEFAULT_DYNAMIC_LAYER_SOURCE,
            })),
        );

        // Collect map_layer items into flat array
        mapLayerTemplates.push(...mapLayerTemplateItems);

        // If non-map_layer items exist, preserve the group
        if (nonMapLayerItems.length > 0) {
          allVisualizations.push({
            label: visualizationGroup.label,
            options: nonMapLayerItems,
          });
        }
      }

      dynamicMapLayers.push({
        label: "Dynamic Map Layers",
        options: mapLayerDynamicItems,
      });

      visualizationArgs = [
        {
          label: "Base Map Layers",
          value: "Base Map Layers",
          argOptions: baseMapLayers,
        },
      ];

      for (let optionGroup of allVisualizations) {
        for (let option of optionGroup.options) {
          let args = option.args;
          for (let arg in args) {
            // A secret is entered once and stored on the server, and a
            // variable input would put its value in the tile's args.
            if (args[arg] === SECRET_ARG_TYPE) continue;
            visualizationArgs.push({
              label:
                optionGroup.label +
                ": " +
                option.label +
                " - " +
                spaceAndCapitalize(arg),
              value:
                optionGroup.label +
                ": " +
                option.label +
                " - " +
                spaceAndCapitalize(arg),
              argOptions: args[arg],
            });
          }
        }
      }

      allVisualizations.push({
        label: "Default",
        options: [
          {
            source: "Map",
            value: "Map",
            label: "Map",
            type: "map",
            args: {
              baseMap: baseMapLayers,
              // No layerControl checkbox: the Map Controls section, below Map
              // Extent, places or hides the layers list. A map saved with the
              // old arg keeps it, as the default its Map Controls start from.
              layers: "custom-AddMapLayer",
              map_extent: "custom-MapExtent",
              mapDrawing: "custom-MapDrawing",
              mapSelection: "custom-MapSelection",
            },
            tags: ["map", "default"],
            description:
              "A configurable map that allows users to add a basemap and custom layers from a variety of sources.",
          },
          {
            source: "Custom Image",
            value: "Custom Image",
            label: "Custom Image",
            type: "image",
            args: { image_source: "text" },
            tags: ["image", "default", "custom"],
            description:
              "Any publicly available image using the corresponding URL.",
          },
          {
            source: "Text",
            value: "Text",
            label: "Text",
            type: "text",
            args: { text: "text" },
            tags: ["text", "default"],
            description: "A block of formattable text.",
          },
          {
            source: "Variable Input",
            value: "Variable Input",
            label: "Variable Input",
            type: "variableInput",
            args: {
              variable_name: "text",
              show_label: "checkbox",
              variable_options_source: [
                ...nonDropDownVariableInputTypes,
                ...[
                  {
                    label: "Existing Visualization Inputs",
                    options: visualizationArgs,
                  },
                ],
              ],
            },
            tags: ["variable", "default", "dynamic"],
            description:
              "An input that acts as a dashboard variable. This variable can be referenced in other visualizations to allow for dynamic updating.",
          },
          {
            source: "Live Chat",
            value: "Live Chat",
            label: "Live Chat",
            type: "liveChat",
            args: {},
            tags: ["chat", "default"],
            description:
              "A live chart box that allows users to send and receive messages with other users.",
          },
        ],
      });

      tethysApp.customSettings = {
        support_email: contactUsEmail,
        support_github: contactUsGitHub,
        ...(dashboards.support_info || {}),
      };

      setAppContext({
        tethysApp,
        user,
        // Stable per-tab nonce used to scope composite WebSocket requestIds
        // for runtime map_layer plugins (${sessionNonce}:${gridItemUUID}:${layerId}).
        // Prevents progress/error messages from leaking between two tabs open
        // to the same dashboard. Does not rotate on user-switch-without-reload
        // (TethysDash's current auth flow requires a hard reload).
        sessionNonce: uuidv4(),
        routes: setupRoutes(dashboards.dashboards),
        visualizations: allVisualizations,
        mapLayerTemplates,
        dynamicMapLayers,
        visualizationArgs,
        userAppPermissions: userAppPermissions.permissions,
      });
      setPermissionGroups(dashboards.permission_groups);
      setAvailableDashboards(dashboards.dashboards);

      // Allow for minimum delay to display loader
      setTimeout(() => {
        setIsLoaded(true);
      }, LOADER_DELAY);
    };

    loadAppData();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copyDashboard = useCallback(
    async (id, name) => {
      // let the user input a new name
      const apiResponse = await appAPI.copyDashboard({
        id,
        newName: `${name} - Copy`,
      });
      if (apiResponse.success) {
        const newDashboard = apiResponse.new_dashboard;
        setAvailableDashboards([...availableDashboards, newDashboard]);
      }
      return apiResponse;
    },
    [availableDashboards],
  );

  const addDashboard = useCallback(
    async (dashboardContext) => {
      const apiResponse = await appAPI.addDashboard(dashboardContext);
      if (apiResponse.success) {
        const newDashboard = apiResponse.new_dashboard;
        setAvailableDashboards([...availableDashboards, newDashboard]);
      }
      return apiResponse;
    },
    [availableDashboards],
  );

  const deleteDashboard = useCallback(
    async (id) => {
      const apiResponse = await appAPI.deleteDashboard({ id });
      if (apiResponse["success"]) {
        setAvailableDashboards(availableDashboards.filter((d) => d.id !== id));
      }
      return apiResponse;
    },
    [availableDashboards],
  );

  const importDashboard = useCallback(
    async (dashboardContext) => {
      let newDashboard = null;
      // A failure after the dashboard exists takes it back down, so a failed
      // import leaves nothing behind. Best effort: the import's own error is
      // the one worth reporting.
      const abandon = async (response) => {
        if (!newDashboard) {
          return response;
        }
        let removed = false;
        try {
          const deleteResponse = await appAPI.deleteDashboard({
            id: newDashboard.id,
          });
          removed = Boolean(deleteResponse?.success);
        } catch {
          // Reported below, with the import's own error.
        }
        if (removed) {
          return response;
        }
        // Shown rather than hidden until a reload, so the user can delete it.
        const leftover = newDashboard;
        setAvailableDashboards((dashboards) => [...dashboards, leftover]);
        // A reason such as "Import failed: Network Error" ends without a period.
        const reason = /[.!?]$/.test(response.message)
          ? response.message
          : `${response.message}.`;
        return {
          ...response,
          message: `${reason} The dashboard "${leftover.name}" was still created, but it may be missing some or all of its contents, and it could not be removed automatically. Delete it from your dashboard list, then import the file again.`,
        };
      };

      try {
        if (!("name" in dashboardContext)) {
          return { success: false, message: "Dashboards must include a name" };
        }
        // Its caller awaits this from a click handler with no catch of its own,
        // so anything thrown below would surface as an unhandled rejection --
        // no error shown, no success, the modal left open.

        // The dashboard is created first and empty: the server stores a layer
        // file only for a dashboard the caller can edit, under the uuid it
        // mints. `public` is passed on only as a literal `public` key, as
        // before; an export carries `publicDashboard`, so imports stay private.
        const addResponse = await appAPI.addDashboard({
          name: dashboardContext.name,
          description: dashboardContext.description,
          notes: dashboardContext.notes,
          public: dashboardContext.public,
          unrestrictedPlacement: dashboardContext.unrestrictedPlacement,
        });
        if (!addResponse.success) {
          return addResponse;
        }
        newDashboard = addResponse.new_dashboard;

        const secretArgsOf = secretArgsBySource(
          appContext?.visualizations,
          appContext?.dynamicMapLayers,
        );
        const importedLooseItems = [];
        if (
          dashboardContext.gridItems &&
          dashboardContext.gridItems.length > 0
        ) {
          for (let gridItem of dashboardContext.gridItems) {
            const { success, message, importedGridItem } =
              await handleGridItemImport(
                gridItem,
                newDashboard.uuid,
                secretArgsOf,
              );
            if (success) {
              importedLooseItems.push(importedGridItem);
            } else {
              return await abandon({ success, message });
            }
          }
        }

        const importedTabs = [];
        if (dashboardContext.tabs && dashboardContext.tabs.length > 0) {
          for (let tab of dashboardContext.tabs) {
            const updatedGridItems = [];
            for (let gridItem of tab.gridItems) {
              const { success, message, importedGridItem } =
                await handleGridItemImport(
                  gridItem,
                  newDashboard.uuid,
                  secretArgsOf,
                );
              if (success) {
                updatedGridItems.push(importedGridItem);
              } else {
                return await abandon({ success, message });
              }
            }
            importedTabs.push({ ...tab, gridItems: updatedGridItems });
          }
        }

        // R8: one view group may have only one member flagged as its initial
        // extent, and the batch that has to agree on that spans every tab -- a
        // flagged map on tab two must be able to see a flagged sibling on tab
        // one. So it cannot be a per-loop helper. The loops above collect their
        // results instead of assigning them, the whole import is flattened in
        // one fixed order, transformed once, and re-split by the lengths each
        // tab arrived with. The re-split is safe precisely because the
        // transform preserves length and order; nothing here may reorder or
        // drop an item.
        //
        // The target state is empty: this path always creates a new dashboard, so
        // there is no existing member for an imported flag to collide with.
        //
        // A file carrying tabs keeps only their items, as creating it with them
        // did, so a flagged loose map cannot claim a group, clear the flag off a
        // tab map, and then be discarded.
        const hasTabs = importedTabs.length > 0;
        const batchInput = hasTabs
          ? importedTabs.flatMap((tab) => tab.gridItems)
          : importedLooseItems;
        const normalizedGridItems = applyBatchIdentityRules(batchInput, []);

        if (batchInput.length === 0 && !hasTabs) {
          // Nothing to add: the new dashboard keeps the tab it was created with.
          setAvailableDashboards((dashboards) => [...dashboards, newDashboard]);
          return addResponse;
        }

        let itemIndex = 0;
        const tabs = (hasTabs ? importedTabs : [{ name: "Main" }]).map(
          (tab, tabIndex) => {
            const count = hasTabs ? tab.gridItems.length : batchInput.length;
            const gridItems = normalizedGridItems.slice(
              itemIndex,
              itemIndex + count,
            );
            itemIndex += count;
            // The save path matches ids against the dashboard's own tabs and
            // items and takes each new item's uuid as given, where creating
            // ignored ids and minted uuids. So the ids an export carries are
            // dropped, every item gets a fresh uuid, and a tab without a name
            // gets the one creating would have given it.
            const { id, ...tabProperties } = tab;
            return {
              ...tabProperties,
              name: "name" in tab ? tab.name : `Tab ${tabIndex + 1}`,
              gridItems: gridItems.map(({ id, ...gridItem }) => ({
                ...gridItem,
                uuid: uuidv4(),
              })),
            };
          },
        );

        const updateResponse = await appAPI.updateDashboard({
          id: newDashboard.id,
          tabs,
        });
        if (!updateResponse.success) {
          return await abandon(updateResponse);
        }

        setAvailableDashboards((dashboards) => [...dashboards, newDashboard]);
        return { success: true, new_dashboard: newDashboard };
      } catch (error) {
        return await abandon({
          success: false,
          message: `Import failed: ${error?.message ?? "unexpected error"}`,
        });
      }
    },
    [setAvailableDashboards, appContext],
  );

  const exportDashboard = useCallback(
    async (id) => {
      const apiResponse = await appAPI.getDashboard({ id });
      if (apiResponse.success) {
        // `storedSecrets` names the places this dashboard holds a secret,
        // which belong to it alone: an import stores none.
        const {
          id,
          tabs,
          uuid,
          storedSecrets: _storedSecrets,
          ...dashboardProperties
        } = apiResponse.dashboard;

        const exportedTabs = [];
        for (const tab of tabs) {
          const updatedGridItems = [];
          for (const gridItem of tab.gridItems) {
            const exportedGridItem = await handleGridItemExport(gridItem, uuid);
            updatedGridItems.push(exportedGridItem);
          }
          exportedTabs.push({ ...tab, gridItems: updatedGridItems });
        }

        const exportedDashboard = {
          ...dashboardProperties,
          tabs: exportedTabs,
        };

        try {
          downloadJSONFile(exportedDashboard, `${exportedDashboard.name}.json`);
        } catch (err) {
          return { success: false };
        }
      }

      return apiResponse;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appContext],
  );

  const updateDashboard = useCallback(
    async ({ id, newProperties }) => {
      const apiResponse = await appAPI.updateDashboard({
        ...newProperties,
        id,
      });
      if (apiResponse.success) {
        const updatedDashboard = apiResponse.updated_dashboard;
        setAvailableDashboards(
          availableDashboards.map((d) =>
            d.id === updatedDashboard.id ? updatedDashboard : d,
          ),
        );
      }
      return apiResponse;
    },
    [availableDashboards],
  );

  const updatePermissionGroup = useCallback(
    async (updatedPermissionGroup) => {
      const apiResponse = await appAPI.updatePermissionGroup(
        updatedPermissionGroup,
      );
      if (apiResponse.success) {
        const responsePermissionGroup = apiResponse.updated_permission_group;
        setPermissionGroups((existingPermissionGroups) => {
          if (updatedPermissionGroup.id) {
            return existingPermissionGroups.map((g) =>
              g.id === responsePermissionGroup.id ? responsePermissionGroup : g,
            );
          } else {
            return [...existingPermissionGroups, responsePermissionGroup];
          }
        });
      }
      return apiResponse;
    },
    [setPermissionGroups],
  );

  const deletePermissionGroup = useCallback(
    async (id) => {
      const apiResponse = await appAPI.deletePermissionGroup({ id });
      if (apiResponse.success) {
        setPermissionGroups((existingPermissionGroups) =>
          existingPermissionGroups.filter((g) => g.id !== id),
        );
      }
      return apiResponse;
    },
    [setPermissionGroups],
  );

  // Always call hooks in the same order
  const appContextValue = useMemo(() => appContext, [appContext]);
  const permissionGroupContextValue = useMemo(
    () => ({
      permissionGroups,
      updatePermissionGroup,
      deletePermissionGroup,
    }),
    [permissionGroups, updatePermissionGroup, deletePermissionGroup],
  );
  const availableDashboardsContextValue = useMemo(
    () => ({
      availableDashboards,
      setAvailableDashboards,
      addDashboard,
      deleteDashboard,
      copyDashboard,
      updateDashboard,
      exportDashboard,
      importDashboard,
    }),
    [
      availableDashboards,
      addDashboard,
      deleteDashboard,
      copyDashboard,
      updateDashboard,
      exportDashboard,
      importDashboard,
      setAvailableDashboards,
    ],
  );

  if (error) {
    // Throw error so it will be caught by the ErrorBoundary
    throw error;
  }
  if (!isLoaded) {
    return <LoadingAnimation text="Loading TethysDash..." />;
  }
  return (
    <>
      <AppContext.Provider value={appContextValue}>
        <PermissionGroupContext.Provider value={permissionGroupContextValue}>
          <AvailableDashboardsContext.Provider
            value={availableDashboardsContextValue}
          >
            <AppTourContextProvider>
              <WebsocketProvider>
                {children}
                <IdleTimerManager />
              </WebsocketProvider>
            </AppTourContextProvider>
          </AvailableDashboardsContext.Provider>
        </PermissionGroupContext.Provider>
      </AppContext.Provider>
    </>
  );
}

Loader.propTypes = {
  children: PropTypes.node,
};

export default memo(Loader);
