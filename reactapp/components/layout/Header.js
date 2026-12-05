import PropTypes from "prop-types";
import { useContext, useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import Container from "react-bootstrap/Container";
import Navbar from "react-bootstrap/Navbar";
import Spinner from "react-bootstrap/Spinner";
import styled from "styled-components";
import { useModalPriority } from "components/contexts/ModalPriorityContext";

import {
  LayoutContext,
  EditingContext,
  DisabledEditingMovementContext,
  AppContext,
  TabContext,
} from "components/contexts/Contexts";
import TooltipButton from "components/buttons/TooltipButton";
import DashboardEditorCanvas from "components/modals/DashboardEditor";
import AppInfoModal from "components/modals/AppInfo";
import DashboardImportModal from "components/modals/DashboardImport";
import VisualizationPermissionsModal from "components/modals/VisualizationPermissions";
import { PermissionGroupsSummaryModal } from "components/modals/PermissionGroups";
import { useAppTourContext } from "components/contexts/AppTourContext";
import {
  useLayoutSuccessAlertContext,
  useLayoutErrorAlertContext,
} from "components/contexts/LayoutAlertContext";
import { discoverGroupSeeds } from "components/map/viewGroup";
import { getTethysPortalBase } from "services/utilities";
import captureThumbnail from "components/layout/captureThumbnail";
import ExportImageButton from "components/layout/ExportImageButton";
import {
  getHeaderMode,
  useContentAreaRef,
  useFloatingHeader,
} from "components/layout/headerMode";

import {
  BsX,
  BsBoxArrowRight,
  BsGear,
  BsGrid3X3Gap,
  BsInfo,
  BsFloppy,
  BsPencilSquare,
  BsFillPersonFill,
  BsUpload,
  BsWindowPlus,
} from "react-icons/bs";
import { HiUserGroup } from "react-icons/hi";
import { CiUndo } from "react-icons/ci";
import { FaPlus } from "react-icons/fa6";
import { FaExpandArrowsAlt, FaLock, FaUnlock } from "react-icons/fa";
import "components/buttons/HeaderButton.css";
import { v4 as uuidv4 } from "uuid";

const TETHYS_PORTAL_BASE = getTethysPortalBase();

const StyledSpinner = styled(Spinner)`
  vertical-align: middle;
  margin-right: 0.5rem;
`;

const CustomNavBar = styled(Navbar)`
  min-height: var(--ts-header-height);
`;

/* The controls when they float over the dashboard (headerMode.js): a pill at the
   bottom right of the content area, kept above a portal's footer while one is
   on screen. Above the grid, fill-viewport items and the alerts (1028); below
   Bootstrap's modals and offcanvas (1040 and up). */
const FloatingToolbar = styled.div`
  position: fixed;
  right: calc(1rem + env(safe-area-inset-right, 0px));
  bottom: max(
    calc(1rem + env(safe-area-inset-bottom, 0px)),
    calc(100vh - var(--ts-content-bottom) + 1rem)
  );
  /* On phones 100vh is the height with the address bar hidden, which lifted the
     toolbar by the bar's height; dvh is the height shown. */
  bottom: max(
    calc(1rem + env(safe-area-inset-bottom, 0px)),
    calc(100dvh - var(--ts-content-bottom) + 1rem)
  );
  z-index: 1029;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 0.25rem;
  max-width: calc(100vw - 2rem);
  padding: 0.375rem;
  /* Half the 52px height: the ends stay round around the 40px buttons. */
  border-radius: 1.625rem;
  background-color: var(--ts-toolbar-bg);
  color: var(--ts-toolbar-fg);

  /* A phone: the full width, rows centered when the buttons wrap. */
  @media (max-width: 575.98px) {
    left: calc(1rem + env(safe-area-inset-left, 0px));
    justify-content: center;
  }

  @media print {
    display: none;
  }
`;

/* Between groups of controls in the floating toolbar. The fixed bar has none. */
const Divider = styled.span`
  align-self: center;
  width: 1px;
  height: 1.5rem;
  margin: 0 0.25rem;
  background-color: color-mix(in srgb, var(--ts-toolbar-fg) 30%, transparent);

  /* On a phone the buttons wrap, and a divider would end a row on its own. */
  @media (max-width: 575.98px) {
    display: none;
  }
`;

function ToolbarDivider() {
  return getHeaderMode() === "floating" ? <Divider aria-hidden="true" /> : null;
}

/* The floating toolbar sits at the bottom of the window, so its buttons'
   labels open above it rather than off the bottom edge. */
function tooltipPlacement() {
  return getHeaderMode() === "floating" ? "top" : "bottom";
}

const TitleDiv = styled.div`
  justify-content: center;
`;

/* The app's controls, for the landing page and a dashboard alike. In the
   default fixed mode, a bar pinned to the top of the window with the title in
   the middle. In floating mode, a toolbar over the dashboard with no title,
   leaving the whole of #root to the dashboard; the title names the toolbar for
   assistive technology instead. `tethysdash-appbar` and `tethysdash-toolbar`
   are stable hooks for a portal's stylesheet; their colors come from the
   --ts-toolbar-* theme tokens in App.scss. */
function AppBar({ title, leading, children }) {
  const floating = getHeaderMode() === "floating";
  useFloatingHeader(floating);
  const contentAreaRef = useContentAreaRef();

  if (floating) {
    return (
      <FloatingToolbar
        ref={contentAreaRef}
        role="toolbar"
        aria-label={title}
        className="tethysdash-toolbar shadow"
        data-header-mode="floating"
      >
        {leading}
        {leading && <Divider aria-hidden="true" />}
        {children}
      </FloatingToolbar>
    );
  }

  const heading = <WhiteTitle>{title}</WhiteTitle>;
  return (
    <CustomNavBar
      fixed="top"
      bg="primary"
      variant="dark"
      className="shadow tethysdash-appbar"
      data-header-mode="fixed"
    >
      <Container as="header" fluid className="px-4">
        {leading}
        {leading ? heading : <TitleDiv>{heading}</TitleDiv>}
        <div>{children}</div>
      </Container>
    </CustomNavBar>
  );
}

AppBar.propTypes = {
  title: PropTypes.node,
  leading: PropTypes.node,
  children: PropTypes.node,
};

const WhiteTitle = styled.h1`
  position: absolute;
  left: 50%;
  top: 0;
  transform: translateX(-50%);
  white-space: nowrap;
  color: var(--ts-toolbar-fg);
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
`;

function LockedIcon({ locked }) {
  return (
    <div
      style={{ position: "relative", display: "flex" }}
      className="items-center justify-center"
    >
      {locked ? <FaLock size="1.5rem" /> : <FaUnlock size="1.5rem" />}
      <FaExpandArrowsAlt
        size=".75rem"
        color="black"
        style={{
          position: "absolute",
          right: 0,
          left: 0,
          bottom: 0,
          width: "100%",
        }}
      />
    </div>
  );
}

export const LandingPageHeader = () => {
  const tipAt = tooltipPlacement();
  const { tethysApp, user, userAppPermissions } = useContext(AppContext);
  const {
    showingPublicUserModal,
    publicUserModalChecked,
    showingIdleTimeoutModal,
    appInfoModalWasOpen,
    setAppInfoModalWasOpen,
  } = useModalPriority();
  const dontShowLandingPageInfoOnStart = localStorage.getItem(
    "dontShowLandingPageInfoOnStart",
  );
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showPermissionGroupsModal, setShowPermissionGroupsModal] =
    useState(false);
  const [
    showVisualizationPermissionsModal,
    setShowVisualizationPermissionsModal,
  ] = useState(false);
  const allowedToManageVisualizations =
    Array.isArray(userAppPermissions) &&
    userAppPermissions.includes("manage_visualizations");

  const prefixUrlSegment = (process.env.TETHYS_PREFIX_URL || "").replace(
    /(^\/+|\/+?$)/g,
    "",
  );
  const staticBasePath = `${prefixUrlSegment ? `/${prefixUrlSegment}` : ""}/static/tethysdash/images/`;

  // Only show AppInfoModal on startup after public user modal check is complete and modal is dismissed
  useEffect(() => {
    if (
      publicUserModalChecked &&
      !showingPublicUserModal &&
      dontShowLandingPageInfoOnStart !== "true"
    ) {
      setShowInfoModal(true);
    }
  }, [
    publicUserModalChecked,
    showingPublicUserModal,
    dontShowLandingPageInfoOnStart,
  ]);

  // Auto-close AppInfo when idle timeout modal appears, and reopen after
  useEffect(() => {
    if (showingIdleTimeoutModal && showInfoModal) {
      setShowInfoModal(false);
      setAppInfoModalWasOpen(true);
    } else if (!showingIdleTimeoutModal && appInfoModalWasOpen) {
      setShowInfoModal(true);
      setAppInfoModalWasOpen(false);
    }
  }, [
    showingIdleTimeoutModal,
    showInfoModal,
    appInfoModalWasOpen,
    setAppInfoModalWasOpen,
  ]);

  return (
    <>
      <AppBar title="Available Dashboards">
        {user?.username ? (
          <>
            {allowedToManageVisualizations && (
              <TooltipButton
                onClick={() => setShowVisualizationPermissionsModal(true)}
                tooltipPlacement={tipAt}
                tooltipText="Manage Visualization Permissions"
                aria-label="manageVisualizationPermissionsButton"
              >
                <span
                  role="img"
                  aria-label="Visualization Settings"
                  className="maskedIcon"
                  style={{
                    "--icon": `url(${staticBasePath}visualization_settings.png)`,
                  }}
                />
              </TooltipButton>
            )}
            <TooltipButton
              onClick={() => setShowPermissionGroupsModal(true)}
              tooltipPlacement={tipAt}
              tooltipText="Manage Groups"
              aria-label="manageGroupsButton"
            >
              <HiUserGroup size="1.5rem" />
            </TooltipButton>
            <TooltipButton
              onClick={() => setShowImportModal(true)}
              tooltipPlacement={tipAt}
              tooltipText="Import Dashboard"
              aria-label="importDashboardButton"
            >
              <BsUpload size="1.5rem" />
            </TooltipButton>
            <TooltipButton
              onClick={() => setShowInfoModal(true)}
              tooltipPlacement={tipAt}
              tooltipText="App Info"
              aria-label="appInfoButton"
            >
              <BsInfo size="1.5rem" />
            </TooltipButton>
          </>
        ) : (
          <TooltipButton
            onClick={() => {
              window.location.assign(
                `${TETHYS_PORTAL_BASE}/accounts/login?next=${window.location.pathname}`,
              );
            }}
            tooltipPlacement={tipAt}
            tooltipText="Login"
            aria-label={"dashboardLoginButton"}
          >
            <BsFillPersonFill size="1.5rem" />
          </TooltipButton>
        )}
        {user.isStaff && (
          <TooltipButton
            href={tethysApp.settingsUrl}
            tooltipPlacement={tipAt}
            tooltipText="App Settings"
            aria-label={"appSettingButton"}
          >
            <BsGear size="1.5rem" />
          </TooltipButton>
        )}
        {/* When TethysDash is the portal's only app, Exit would lead back here
            and the portal shows no header to sign out from, so it offers that. */}
        {tethysApp.exitUrl !== tethysApp.rootUrl ? (
          <TooltipButton
            href={tethysApp.exitUrl}
            tooltipPlacement={tipAt}
            tooltipText="Exit TethysDash"
            aria-label={"appExitButton"}
          >
            <BsX size="1.5rem" />
          </TooltipButton>
        ) : (
          user?.username && (
            <TooltipButton
              href={`${TETHYS_PORTAL_BASE}/accounts/logout/`}
              tooltipPlacement={tipAt}
              tooltipText="Log Out"
              aria-label={"appLogoutButton"}
            >
              <BsBoxArrowRight size="1.5rem" />
            </TooltipButton>
          )
        )}
      </AppBar>
      {showInfoModal && (
        <AppInfoModal
          showModal={showInfoModal}
          setShowModal={setShowInfoModal}
        />
      )}
      {showImportModal && (
        <DashboardImportModal
          showModal={showImportModal}
          setShowModal={setShowImportModal}
        />
      )}
      {showPermissionGroupsModal && (
        <PermissionGroupsSummaryModal
          showModal={showPermissionGroupsModal}
          setShowModal={setShowPermissionGroupsModal}
        />
      )}
      {allowedToManageVisualizations && (
        <VisualizationPermissionsModal
          showModal={showVisualizationPermissionsModal}
          setShowModal={setShowVisualizationPermissionsModal}
        />
      )}
    </>
  );
};

export const DashboardHeader = () => {
  const tipAt = tooltipPlacement();
  const [showEditCanvas, setShowEditCanvas] = useState(false);
  const {
    showingPublicUserModal,
    publicUserModalChecked,
    showingIdleTimeoutModal,
    appInfoModalWasOpen,
    setAppInfoModalWasOpen,
  } = useModalPriority();
  const dontShowDashboardInfoOnStart = localStorage.getItem(
    "dontShowDashboardInfoOnStart",
  );
  const [showInfoModal, setShowInfoModal] = useState(false);
  const { user } = useContext(AppContext);
  const {
    name,
    uuid,
    editable,
    saveLayoutContext,
    unrestrictedPlacement,
    autoThumbnail,
  } = useContext(LayoutContext);
  const { tabs, addTab, updateTab, importTabs, resetTabs, getActiveTab } =
    useContext(TabContext);
  const { isEditing, setIsEditing } = useContext(EditingContext);
  // The groups this dashboard already supplies an initial extent for, handed to
  // the import modal so an imported flag cannot become a second seed. Computed
  // here rather than inside the modal: the same modal is also mounted on the
  // landing page, outside any `TabContext` provider, where a context read would
  // throw at render and blank the page.
  //
  // Keys only, never values -- `discoverGroupSeeds` stores null for a flagged
  // member whose extent will not parse, and that group is claimed all the same.
  // Keyed on `tabs` alone so unrelated header state does not re-walk every grid
  // item, and read before the import merges anything, which is the snapshot an
  // imported tab merging into an existing same-named tab has to be judged
  // against.
  const claimedViewGroups = useMemo(
    () => [...discoverGroupSeeds(tabs).keys()],
    [tabs],
  );
  const [isSaving, setIsSaving] = useState(false);
  const { disabledEditingMovement, setDisabledEditingMovement } = useContext(
    DisabledEditingMovementContext,
  );
  const { setAppTourStep, activeAppTour } = useAppTourContext();
  const { setSuccessMessage, setShowSuccessMessage } =
    useLayoutSuccessAlertContext();
  const { setErrorMessage, setShowErrorMessage } = useLayoutErrorAlertContext();
  const [showImportModal, setShowImportModal] = useState(false);
  const [thumbnailPending, setThumbnailPending] = useState(false);
  const thumbnailInFlight = useRef(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (!thumbnailPending || isEditing || thumbnailInFlight.current) return;

    // Off once a thumbnail has been uploaded by hand, so a save cannot
    // overwrite it. Cleared here rather than skipped earlier so the pending
    // flag does not stay set.
    if (autoThumbnail === false) {
      setThumbnailPending(false);
      return;
    }

    thumbnailInFlight.current = true;
    (async () => {
      try {
        const image = await captureThumbnail(uuid);
        if (image) await saveLayoutContext({ image });
      } catch (error) {
        console.error("Dashboard thumbnail update failed:", error);
      } finally {
        thumbnailInFlight.current = false;
        setThumbnailPending(false);
      }
    })();
  }, [thumbnailPending, isEditing, saveLayoutContext, autoThumbnail, uuid]);

  // Only show AppInfoModal on startup after public user modal check is complete and modal is dismissed
  useEffect(() => {
    if (
      publicUserModalChecked &&
      !showingPublicUserModal &&
      dontShowDashboardInfoOnStart !== "true"
    ) {
      setShowInfoModal(true);
    }
  }, [
    publicUserModalChecked,
    showingPublicUserModal,
    dontShowDashboardInfoOnStart,
  ]);

  // Auto-close AppInfo when idle timeout modal appears, and reopen after
  useEffect(() => {
    if (showingIdleTimeoutModal && showInfoModal) {
      setShowInfoModal(false);
      setAppInfoModalWasOpen(true);
    } else if (!showingIdleTimeoutModal && appInfoModalWasOpen) {
      setShowInfoModal(true);
      setAppInfoModalWasOpen(false);
    }
  }, [
    showingIdleTimeoutModal,
    showInfoModal,
    appInfoModalWasOpen,
    setAppInfoModalWasOpen,
  ]);

  // Only show AppInfoModal on startup after public user modal check is complete and modal is dismissed
  useEffect(() => {
    if (
      publicUserModalChecked &&
      !showingPublicUserModal &&
      dontShowDashboardInfoOnStart !== "true"
    ) {
      setShowInfoModal(true);
    }
  }, [
    publicUserModalChecked,
    showingPublicUserModal,
    dontShowDashboardInfoOnStart,
  ]);

  const showNav = () => {
    setShowEditCanvas(true);
    if (activeAppTour) {
      setTimeout(() => {
        setAppTourStep(41);
      }, 400);
    }
  };

  function onCancel() {
    setTimeout(() => {
      resetTabs();
      setIsEditing(false);
    }, 100); // This ensures that the old overlay doesn't show after the new buttons appear
  }

  function onAddGridItem() {
    const { gridItems, id: activeTabId } = getActiveTab();
    let maxGridItemI = gridItems.reduce((acc, value) => {
      return (acc = acc > parseInt(value.i) ? acc : parseInt(value.i));
    }, 0);

    const newGridItem = {
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
      uuid: uuidv4(),
      id: null,
      i: `${parseInt(maxGridItemI) + 1}`,
    };
    let updatedGridItems;
    if (unrestrictedPlacement) {
      updatedGridItems = [...gridItems, newGridItem];
    } else {
      updatedGridItems = [newGridItem, ...gridItems];
    }
    updateTab(activeTabId, { gridItems: updatedGridItems });
  }

  function onImportGridItem(importResult) {
    if (importResult.gridItems.length > 0) {
      const { gridItems, id: activeTabId } = getActiveTab();
      let maxGridItemI = gridItems.reduce((acc, value) => {
        return (acc = acc > parseInt(value.i) ? acc : parseInt(value.i));
      }, 0);

      const newGridItems = importResult.gridItems.map((item) => {
        maxGridItemI += 1;
        return {
          ...item,
          uuid: uuidv4(),
          id: null,
          i: `${maxGridItemI}`,
        };
      });

      let updatedGridItems;
      if (unrestrictedPlacement) {
        updatedGridItems = [...gridItems, ...newGridItems];
      } else {
        updatedGridItems = [...newGridItems, ...gridItems];
      }
      updateTab(activeTabId, { gridItems: updatedGridItems });
    }

    if (importResult.tabs.length > 0) {
      const newTabs = importResult.tabs.map((tab) => {
        const gridItems = tab.gridItems.map((item, index) => ({
          ...item,
          uuid: uuidv4(),
          id: null,
          i: `${index + 1}`,
        }));
        return {
          id: `imported-${uuidv4()}`,
          name: tab.name || "Imported Tab",
          gridItems,
        };
      });
      importTabs(newTabs);
    }
  }

  function onEdit() {
    setTimeout(() => {
      setIsEditing(true);
    }, 100); // This ensures that the old overlay doesn't show after the new buttons appear
    if (activeAppTour) {
      setTimeout(() => {
        setAppTourStep((previousStep) => previousStep + 1);
      }, 400);
    }
  }

  async function onSave() {
    // delete item then save bring back old item
    setShowSuccessMessage(false);
    setShowErrorMessage(false);
    setIsSaving(true);

    const response = await saveLayoutContext({ tabs });
    if (response.success) {
      setSuccessMessage("Change have been saved.");
      setShowSuccessMessage(true);
      setIsEditing(false);
      setThumbnailPending(true);
    } else {
      // The server's own reason, such as a refused secret change, is written
      // to be shown; without one, the generic text stands.
      setErrorMessage(
        typeof response.message === "string" && response.message
          ? response.message
          : "Failed to save changes. Check server logs for more information.",
      );
      setShowErrorMessage(true);
    }

    setIsSaving(false);
  }

  return (
    <>
      <AppBar
        title={name}
        leading={
          <TooltipButton
            onClick={() => {
              navigate("/");
            }}
            tooltipPlacement={tipAt}
            tooltipText="Return to Landing Page"
            aria-label="dashboardExitButton"
            className="dashboardExitButton"
            disabled={isSaving}
          >
            <BsGrid3X3Gap size="1.5rem" />
          </TooltipButton>
        }
      >
        {editable && (
          <>
            {isEditing ? (
              <>
                {isSaving && (
                  <StyledSpinner
                    data-testid="header-loading"
                    animation="border"
                    variant="info"
                  />
                )}
                <TooltipButton
                  tooltipPlacement={tipAt}
                  tooltipText="Cancel Changes"
                  onClick={onCancel}
                  aria-label="cancelButton"
                  className="cancelChangesButton"
                  disabled={isSaving}
                >
                  <CiUndo size="1.5rem" strokeWidth={1.5} />
                </TooltipButton>
                <TooltipButton
                  onClick={onSave}
                  tooltipPlacement={tipAt}
                  tooltipText="Save Changes"
                  aria-label="saveButton"
                  className="saveChangesButton"
                  disabled={isSaving}
                >
                  <BsFloppy size="1.5rem" />
                </TooltipButton>
                <TooltipButton
                  tooltipPlacement={tipAt}
                  tooltipText="Add Dashboard Item"
                  onClick={onAddGridItem}
                  aria-label="addGridItemButton"
                  className="addGridItemsButton"
                  disabled={isSaving}
                >
                  <FaPlus size="1.5rem" />
                </TooltipButton>
                <TooltipButton
                  tooltipPlacement={tipAt}
                  tooltipText="Add Tab"
                  onClick={addTab}
                  aria-label="addTabButton"
                  className="addTabButton"
                  disabled={isSaving}
                >
                  <BsWindowPlus size="1.5rem" />
                </TooltipButton>
                <TooltipButton
                  tooltipPlacement={tipAt}
                  tooltipText={
                    disabledEditingMovement
                      ? "Unlock Movement"
                      : "Lock Movement"
                  }
                  onClick={() =>
                    setDisabledEditingMovement(!disabledEditingMovement)
                  }
                  aria-label="Disable Movement Button"
                  className="lockUnlocKMovementButton"
                  disabled={isSaving}
                >
                  <LockedIcon locked={disabledEditingMovement} />
                </TooltipButton>
                <TooltipButton
                  onClick={() => setShowImportModal(true)}
                  tooltipPlacement={tipAt}
                  tooltipText="Import Dashboard Item"
                  aria-label="importDashboardItemButton"
                  className="importDashboardItemButton"
                >
                  <BsUpload size="1.5rem" />
                </TooltipButton>
                <ToolbarDivider />
              </>
            ) : (
              <TooltipButton
                tooltipPlacement={tipAt}
                tooltipText="Edit Dashboard"
                onClick={onEdit}
                aria-label={"editButton"}
                className={"editDashboardButton"}
              >
                <BsPencilSquare size="1.5rem" />
              </TooltipButton>
            )}
            <TooltipButton
              onClick={() => setShowInfoModal(true)}
              tooltipPlacement={tipAt}
              tooltipText="App Info"
              aria-label="appInfoButton"
            >
              <BsInfo size="1.5rem" />
            </TooltipButton>
          </>
        )}
        {!user?.username && (
          <TooltipButton
            onClick={() => {
              window.location.assign(
                `${TETHYS_PORTAL_BASE}/accounts/login?next=${window.location.pathname}`,
              );
            }}
            tooltipPlacement={tipAt}
            tooltipText="Login"
            aria-label={"dashboardLoginButton"}
            disabled={isSaving}
          >
            <BsFillPersonFill size="1.5rem" />
          </TooltipButton>
        )}
        <ExportImageButton disabled={isSaving} />
        <TooltipButton
          onClick={showNav}
          tooltipPlacement={tipAt}
          tooltipText="Dashboard Settings"
          aria-label="dashboardSettingButton"
          className={"dashboardSettingButton"}
          disabled={isSaving}
        >
          <BsGear size="1.5rem" />
        </TooltipButton>
      </AppBar>
      {showEditCanvas && (
        <DashboardEditorCanvas
          showCanvas={showEditCanvas}
          setShowCanvas={setShowEditCanvas}
        />
      )}
      {showInfoModal && (
        <AppInfoModal
          showModal={showInfoModal}
          setShowModal={setShowInfoModal}
          view="dashboard"
        />
      )}
      {showImportModal && (
        <DashboardImportModal
          showModal={showImportModal}
          setShowModal={setShowImportModal}
          onImportGridItem={onImportGridItem}
          targetGroupNames={claimedViewGroups}
        />
      )}
    </>
  );
};

LockedIcon.propTypes = {
  locked: PropTypes.bool,
};
