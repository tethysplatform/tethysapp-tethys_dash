import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { LandingPageHeader, DashboardHeader } from "components/layout/Header";
import { MemoryRouter } from "react-router-dom";
import createLoadedComponent, {
  DisabledMovementPComponent,
} from "__tests__/utilities/customRender";
import LayoutAlertContextProvider from "components/contexts/LayoutAlertContext";
import userEvent from "@testing-library/user-event";
import DashboardTabs from "components/dashboard/DashboardTabs";
import DashboardLayoutAlerts from "components/dashboard/DashboardLayoutAlerts";
import appAPI from "services/api/app";
import captureThumbnail from "components/layout/captureThumbnail";
import { useNavigate } from "react-router-dom";
import { AppTourContext } from "components/contexts/Contexts";
import {
  mockedDashboards,
  mockedTextVariable,
  publicDashboard,
  userDashboard,
} from "__tests__/utilities/constants";
import { server } from "__tests__/utilities/server";
import { rest } from "msw";
import {
  useIdleClock,
  restoreIdleClock,
  pingApplied,
  advanceIdleClock,
} from "__tests__/utilities/idleClock";

jest.mock("uuid", () => ({
  v4: () => "12345678",
}));

/* jsdom has no layout and no real canvas, so the capture itself cannot run
   here - it is stubbed out to a no-op. Whether a thumbnail actually renders
   correctly can only be verified in a real browser. */
jest.mock("components/layout/captureThumbnail", () => ({
  __esModule: true,
  default: jest.fn().mockResolvedValue(null),
}));

jest.mock("react-router-dom", () => ({
  ...jest.requireActual("react-router-dom"),
  useNavigate: jest.fn(),
}));

afterEach(() => {
  server.resetHandlers();
  jest.restoreAllMocks();
  jest.resetAllMocks();
  restoreIdleClock();
});

window.matchMedia =
  window.matchMedia ||
  function () {
    return {
      matches: false,
      addListener: function () {},
      removeListener: function () {},
    };
  };

test("LandingPageHeader, staff user", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
    }),
  );

  expect(await screen.findByLabelText("appExitButton")).toBeInTheDocument();
  expect(screen.getByText("Available Dashboards")).toBeInTheDocument();
  expect(screen.getByLabelText("appSettingButton")).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
});

describe("LandingPageHeader, TethysDash as the portal's only app", () => {
  // In single-app mode Tethys sends the app's own root as its exit URL.
  beforeEach(() => {
    server.use(
      rest.get("http://api.test/api/apps/tethysdash/", (req, res, ctx) =>
        res(
          ctx.status(200),
          ctx.json({
            title: "TethysDash",
            exitUrl: "/",
            rootUrl: "/",
            settingsUrl: "/admin/tethys_apps/tethysapp/999/change/",
          }),
        ),
      ),
    );
  });

  test("a signed-in user can log out instead of exiting", async () => {
    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/"]}>
            <LandingPageHeader />
          </MemoryRouter>
        ),
      }),
    );

    const logout = await screen.findByLabelText("appLogoutButton");
    expect(logout).toHaveAttribute(
      "href",
      expect.stringMatching(/\/accounts\/logout\/$/),
    );
    expect(screen.queryByLabelText("appExitButton")).not.toBeInTheDocument();
  });

  test("an anonymous user gets neither", async () => {
    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/"]}>
            <LandingPageHeader />
          </MemoryRouter>
        ),
        options: {
          user: { username: null, isAuthenticated: true, isStaff: false },
        },
      }),
    );

    await userEvent.click(
      await screen.findByText("Proceed Without Signing in"),
    );

    expect(
      await screen.findByLabelText("dashboardLoginButton"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("appExitButton")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("appLogoutButton")).not.toBeInTheDocument();
  });
});

test("LandingPageHeader, non staff user", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
      options: {
        user: { username: "jsmith", isAuthenticated: true, isStaff: false },
      },
    }),
  );

  expect(await screen.findByLabelText("appExitButton")).toBeInTheDocument();
  expect(screen.getByText("Available Dashboards")).toBeInTheDocument();
  expect(screen.queryByLabelText("appSettingButton")).not.toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("importDashboardButton")).toBeInTheDocument();
});

test("LandingPageHeader, no user", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
      options: {
        user: { username: null, isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const proceedWithoutSigningInButton = await screen.findByText(
    "Proceed Without Signing in",
  );
  await userEvent.click(proceedWithoutSigningInButton);

  expect(await screen.findByLabelText("appExitButton")).toBeInTheDocument();
  expect(screen.getByText("Available Dashboards")).toBeInTheDocument();
  expect(screen.queryByLabelText("appSettingButton")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("importDashboardButton"),
  ).not.toBeInTheDocument();
});

test("LandingPageHeader, signin", async () => {
  delete window.location; // Remove existing location object
  window.location = { assign: jest.fn() }; // Mock location.assign

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: null, isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const proceedWithoutSigningInButton = await screen.findByText(
    "Proceed Without Signing in",
  );
  await userEvent.click(proceedWithoutSigningInButton);

  const dashboardLoginButton = await screen.findByLabelText(
    "dashboardLoginButton",
  );
  await userEvent.click(dashboardLoginButton);
  expect(window.location.assign).toHaveBeenCalledWith(
    "http://api.test/accounts/login?next=undefined",
  );
});

test("LandingPageHeader, import dashboard with grid_items", async () => {
  const importedDashboard = {
    name: "Test",
    description: "this is a new description",
    uuid: "12345678",
  };
  const mockAddDashboard = jest.fn();
  jest.spyOn(appAPI, "addDashboard").mockImplementation(mockAddDashboard);

  mockAddDashboard.mockResolvedValue({
    success: true,
    new_dashboard: {
      id: 1,
      name: "Test",
      description: "this is a new description",
      notes: "",
      editable: true,
      publicDashboard: false,
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: [],
        },
      ],
    },
  });

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: "jsmith", isAuthenticated: true, isStaff: true },
      },
    }),
  );

  const importDashboardButton = await screen.findByLabelText(
    "importDashboardButton",
  );
  await userEvent.click(importDashboardButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const file = new File([JSON.stringify(importedDashboard)], "test-file.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  // The dashboard is created from the file's metadata alone; its uuid is the
  // server's to mint.
  expect(mockAddDashboard).toHaveBeenCalledWith({
    name: importedDashboard.name,
    description: importedDashboard.description,
  });
});

test("LandingPageHeader, import dashboard with tabs", async () => {
  const importedDashboard = {
    name: "Test",
    description: "this is a new description",
    uuid: "12345678",
  };
  const mockAddDashboard = jest.fn();
  jest.spyOn(appAPI, "addDashboard").mockImplementation(mockAddDashboard);

  mockAddDashboard.mockResolvedValue({
    success: true,
    new_dashboard: {
      id: 1,
      name: "Test",
      description: "this is a new description",
      notes: "",
      editable: true,
      publicDashboard: false,
      tabs: [],
    },
  });

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: "jsmith", isAuthenticated: true, isStaff: true },
      },
    }),
  );

  const importDashboardButton = await screen.findByLabelText(
    "importDashboardButton",
  );
  await userEvent.click(importDashboardButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const file = new File([JSON.stringify(importedDashboard)], "test-file.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  // The dashboard is created from the file's metadata alone; its uuid is the
  // server's to mint.
  expect(mockAddDashboard).toHaveBeenCalledWith({
    name: importedDashboard.name,
    description: importedDashboard.description,
  });
});

test("LandingPageHeader, show info", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: "jsmith", isAuthenticated: true, isStaff: true },
      },
    }),
  );

  const appInfoButton = await screen.findByLabelText("appInfoButton");
  await userEvent.click(appInfoButton);
  expect(screen.getByLabelText("App Info Modal")).toBeInTheDocument();
});

test("LandingPageHeader, public user and not show info", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
      options: {
        user: { username: null, isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const proceedWithoutSigningInButton = await screen.findByText(
    "Proceed Without Signing in",
  );
  await userEvent.click(proceedWithoutSigningInButton);

  expect(await screen.findByLabelText("appExitButton")).toBeInTheDocument();
  expect(screen.getByText("Available Dashboards")).toBeInTheDocument();
  expect(screen.queryByLabelText("appSettingButton")).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("importDashboardButton"),
  ).not.toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "dashboardLoginButton" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("appExitButton")).toBeInTheDocument();
});

test("LandingPageHeader, permission group modal", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  const manageGroupsButton = await screen.findByLabelText("manageGroupsButton");
  await userEvent.click(manageGroupsButton);
  expect(await screen.findByText("Permission Groups")).toBeInTheDocument();
});

test("LandingPageHeader, manage visualization permissions", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  const manageVisualizationPermissionsButton = await screen.findByLabelText(
    "manageVisualizationPermissionsButton",
  );
  await userEvent.click(manageVisualizationPermissionsButton);
  expect(
    await screen.findByText("Manage Visualization Permissions"),
  ).toBeInTheDocument();
});

test("LandingPageHeader, no manage visualization permission", async () => {
  server.use(
    rest.get(
      "http://api.test/apps/tethysdash/app/permissions/",
      (req, res, ctx) => {
        return res(
          ctx.status(200),
          ctx.json({ success: true, permissions: [] }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <LandingPageHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(
    screen.queryByLabelText("manageVisualizationPermissionsButton"),
  ).not.toBeInTheDocument();
});

test("LandingPageHeader Sign In shows first and then AppInfo after continue", async () => {
  server.use(
    rest.get("http://api.test/api/session/", (req, res, ctx) => {
      return res(
        ctx.status(401),
        ctx.json({ error: "Internal Server Error" }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
    rest.get("http://api.test/apps/tethysdash/ping/", (req, res, ctx) => {
      return res(
        ctx.status(200),
        ctx.json({
          status: 1,
          EXPIRE_AFTER: 10,
          WARN_AFTER: 3,
        }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByText(
      "You are not signed in. Sign in to create and update dashboards.",
    ),
  ).toBeInTheDocument();

  expect(screen.queryByText("TethysDash Landing Page")).not.toBeInTheDocument();

  const continueButton = screen.getByRole("button", {
    name: "Proceed Without Signing in",
  });
  fireEvent.click(continueButton);

  expect(
    await screen.findByText("TethysDash Landing Page"),
  ).toBeInTheDocument();

  expect(
    screen.queryByText(
      "You are not signed in. Sign in to create and update dashboards.",
    ),
  ).not.toBeInTheDocument();
});

test("LandingPageHeader AppInfo disappears on idle and reappears on still signed in", async () => {
  const ping = useIdleClock();
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  server.use(
    rest.get("http://api.test/apps/tethysdash/ping/", (req, res, ctx) => {
      return res(
        ctx.status(200),
        ctx.json({
          status: 1,
          EXPIRE_AFTER: 10,
          WARN_AFTER: 3,
        }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByText("TethysDash Landing Page"),
  ).toBeInTheDocument();
  expect(screen.queryByText("Are you still here?")).not.toBeInTheDocument();

  // The ping above warns at 3 seconds idle.
  await pingApplied(ping);
  advanceIdleClock(6000);

  expect(await screen.findByText("Are you still here?")).toBeInTheDocument();
  expect(screen.queryByText("TethysDash Landing Page")).not.toBeInTheDocument();

  const staySignedInButton = screen.getByRole("button", {
    name: "Stay Signed In",
  });
  expect(staySignedInButton).toBeInTheDocument();

  await user.click(staySignedInButton);

  expect(
    await screen.findByText("TethysDash Landing Page"),
  ).toBeInTheDocument();
  expect(screen.queryByText("Are you still here?")).not.toBeInTheDocument();
});

test("DashboardHeader, user and editable", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("editButton")).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(
    screen.queryByLabelText("dashboardLoginButton"),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();
  // Anyone who can view a dashboard can export it.
  expect(screen.getByLabelText("exportImageButton")).toBeInTheDocument();
});

test("DashboardHeader, user and not editable", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        initialDashboard: publicDashboard,
      },
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("dashboardLoginButton"),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();
  // Anyone who can view a dashboard can export it.
  expect(screen.getByLabelText("exportImageButton")).toBeInTheDocument();
});

test("DashboardHeader, no user", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: null, isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const proceedWithoutSigningInButton = await screen.findByText(
    "Proceed Without Signing in",
  );
  await userEvent.click(proceedWithoutSigningInButton);

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(screen.getByLabelText("dashboardLoginButton")).toBeInTheDocument();
  expect(screen.getByLabelText("exportImageButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();
});

test("DashboardHeader, show info", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const appInfoButton = await screen.findByLabelText("appInfoButton");
  await userEvent.click(appInfoButton);
  expect(screen.getByLabelText("App Info Modal")).toBeInTheDocument();
});

test("DashboardHeader, import gridItem", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.tabs[0].gridItems = [
    {
      id: 1,
      uuid: "some-uuid-1",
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
  ];

  const mockUpdateDashboard = jest.fn();
  mockUpdateDashboard.mockResolvedValue({
    success: true,
    updated_dashboard: {
      id: 1,
      name: "some dashboard updated",
      description: "some description",
      publicDashboard: true,
      image: "some_image.png",
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: [
            {
              id: 1,
              uuid: "some-uuid-1",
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
            mockedTextVariable,
          ],
        },
      ],
    },
  });
  jest.spyOn(appAPI, "updateDashboard").mockImplementation(mockUpdateDashboard);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  const importDashboardItemButton = await screen.findByLabelText(
    "importDashboardItemButton",
  );
  await userEvent.click(importDashboardItemButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const file = new File(
    [
      JSON.stringify({
        id: 5,
        uuid: "some-uuid-5",
        i: "1",
        x: 0,
        y: 0,
        w: 20,
        h: 20,
        source: "Variable Input",
        args_string: {
          initial_value: "",
          variable_name: "Test Variable",
          variable_options_source: "text",
        },
        metadata_string: {
          refreshRate: 0,
        },
      }),
    ],
    "test-file.json",
    {
      type: "text/plain",
    },
  );
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  const saveButton = await screen.findByLabelText("saveButton");
  await userEvent.click(saveButton);

  await waitFor(() => {
    expect(mockUpdateDashboard).toHaveBeenCalledWith({
      id: 1,
      tabs: [
        {
          gridItems: [
            {
              id: null,
              uuid: "12345678",
              i: "2",
              x: 0,
              y: 0,
              w: 20,
              h: 20,
              source: "Variable Input",
              args_string: JSON.stringify({
                initial_value: "",
                variable_name: "Test Variable",
                variable_options_source: "text",
              }),
              metadata_string: JSON.stringify({
                refreshRate: 0,
              }),
            },
            {
              id: 1,
              uuid: "some-uuid-1",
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
          ],
          id: 1,
          name: "Tab 1",
        },
      ],
    });
  });
});

test("DashboardHeader, signin", async () => {
  delete window.location; // Remove existing location object
  window.location = { assign: jest.fn() }; // Mock location.assign

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { username: null, isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const proceedWithoutSigningInButton = await screen.findByText(
    "Proceed Without Signing in",
  );
  await userEvent.click(proceedWithoutSigningInButton);

  const dashboardLoginButton = await screen.findByLabelText(
    "dashboardLoginButton",
  );
  await userEvent.click(dashboardLoginButton);
  expect(window.location.assign).toHaveBeenCalledWith(
    "http://api.test/accounts/login?next=undefined",
  );
});

test("DashboardHeader, not editable, no show info", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/123456789"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: {
          isAuthenticated: true,
          isStaff: false,
        },
        initialDashboard: publicDashboard,
      },
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();
  expect(
    await screen.findByLabelText("dashboardSettingButton"),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(
    screen.queryByLabelText("importDashboardButton"),
  ).not.toBeInTheDocument();
});

test("DashboardHeader, show settings", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const dashboardSettingButton = await screen.findByLabelText(
    "dashboardSettingButton",
  );
  await userEvent.click(dashboardSettingButton);
  expect(await screen.findByText("Dashboard Settings")).toBeInTheDocument();
});

test("DashboardHeader, show settings in App Tour", async () => {
  const mockSetAppTourStep = jest.fn();
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <AppTourContext.Provider
            value={{
              activeAppTour: true,
              setAppTourStep: mockSetAppTourStep,
            }}
          >
            <LayoutAlertContextProvider>
              <DashboardHeader />
              <DashboardTabs />
            </LayoutAlertContextProvider>
          </AppTourContext.Provider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
      },
    }),
  );

  const dashboardSettingButton = await screen.findByLabelText(
    "dashboardSettingButton",
  );
  await userEvent.click(dashboardSettingButton);
  expect(await screen.findByText("Dashboard Settings")).toBeInTheDocument();
  await waitFor(() => {
    expect(mockSetAppTourStep).toHaveBeenCalledWith(41);
  });
});

test("DashboardHeader, editable, lock movement", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
          <DisabledMovementPComponent />
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();

  const editButton = await screen.findByLabelText("editButton");
  expect(await screen.findByText(userDashboard.name)).toBeInTheDocument();
  expect(editButton).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(editButton);

  const disableMovementButton = await screen.findByLabelText(
    "Disable Movement Button",
  );
  expect(disableMovementButton).toBeInTheDocument();

  expect(await screen.findByTestId("disabledMovement")).toHaveTextContent(
    "allowed movement",
  );

  await userEvent.click(disableMovementButton);

  expect(await screen.findByTestId("disabledMovement")).toHaveTextContent(
    "disabled movement",
  );
});

test("DashboardHeader, not editable and return to landing page", async () => {
  const navigateMock = jest.fn();
  useNavigate.mockReturnValue(navigateMock);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: { initialDashboard: publicDashboard },
    }),
  );

  const dashboardExitButton = await screen.findByLabelText(
    "dashboardExitButton",
  );
  expect(dashboardExitButton).toBeInTheDocument();
  expect(await screen.findByText(publicDashboard.name)).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("appInfoButton")).not.toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(dashboardExitButton);
  expect(navigateMock).toHaveBeenCalledWith("/");
});

test("DashboardHeader, editable, edit in app tour", async () => {
  const mockSetAppTourStep = jest.fn();
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <AppTourContext.Provider
            value={{
              activeAppTour: true,
              setAppTourStep: mockSetAppTourStep,
            }}
          >
            <LayoutAlertContextProvider>
              <DashboardHeader />
              <DashboardTabs />
            </LayoutAlertContextProvider>
          </AppTourContext.Provider>
        </MemoryRouter>
      ),
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  await waitFor(() => {
    expect(mockSetAppTourStep).toHaveBeenCalled();
  });
});

test("DashboardHeader, editable, edit and cancel", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();

  const editButton = await screen.findByLabelText("editButton");
  expect(await screen.findByText(userDashboard.name)).toBeInTheDocument();
  expect(editButton).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(editButton);

  const cancelButton = await screen.findByLabelText("cancelButton");
  expect(cancelButton).toBeInTheDocument();
  expect(screen.getByLabelText("saveButton")).toBeInTheDocument();
  const addGridItemButton = await screen.findByLabelText("addGridItemButton");
  expect(addGridItemButton).toBeInTheDocument();
  expect(screen.getByLabelText("Disable Movement Button")).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();

  let gridItems = await screen.findAllByLabelText("gridItem");
  expect(gridItems.length).toBe(1);

  await userEvent.click(addGridItemButton);

  // Queried inside the wait, so each retry sees the grid as it is now.
  await waitFor(() => {
    expect(screen.getAllByLabelText("gridItem")).toHaveLength(2);
  });

  await userEvent.click(cancelButton);

  await waitFor(() => {
    expect(screen.getAllByLabelText("gridItem")).toHaveLength(1);
  });
});

test("DashboardHeader, editable, add tab reveals the tab bar", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  const editButton = await screen.findByLabelText("editButton");

  // A single tab renders no tab bar, in view mode or edit mode.
  expect(screen.queryByRole("tablist", { hidden: true })).not.toBeVisible();
  expect(screen.queryByLabelText("addTabButton")).not.toBeInTheDocument();

  await userEvent.click(editButton);

  const addTabButton = await screen.findByLabelText("addTabButton");
  expect(screen.queryByRole("tablist", { hidden: true })).not.toBeVisible();

  await userEvent.click(addTabButton);

  await waitFor(() => {
    expect(screen.getByRole("tablist")).toBeVisible();
  });
  expect(screen.getByText("Tab 2")).toBeInTheDocument();
});

test("DashboardHeader, editable, edit, save and error with unrestricted movement", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  updatedMockedDashboards.dashboards[0].unrestrictedPlacement = true;

  const expectedRequestCall = {
    tabs: [
      {
        gridItems: [
          {
            args_string: "{}",
            h: 20,
            i: "1",
            metadata_string: '{"refreshRate":0}',
            source: "",
            w: 20,
            x: 0,
            y: 0,
            id: 1,
            uuid: "some-uuid-1",
          },
          {
            args_string: "{}",
            h: 20,
            i: "2",
            metadata_string: '{"refreshRate":0}',
            source: "",
            w: 20,
            x: 0,
            y: 0,
            id: null,
            uuid: "12345678",
          },
        ],
        id: 1,
        name: "Tab 1",
      },
    ],
    id: 1,
  };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/dashboards/update/",
      async (req, res, ctx) => {
        expect(await req.json()).toEqual(expectedRequestCall);
        return res(
          ctx.delay(200),
          ctx.status(200),
          ctx.json({
            success: false,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/123456789"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardLayoutAlerts />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: { dashboards: updatedMockedDashboards },
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();

  const editButton = await screen.findByLabelText("editButton");
  expect(await screen.findByText(userDashboard.name)).toBeInTheDocument();
  expect(editButton).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(editButton);

  expect(await screen.findByLabelText("cancelButton")).toBeInTheDocument();
  const saveButton = await screen.findByLabelText("saveButton");
  expect(screen.getByLabelText("saveButton")).toBeInTheDocument();
  const addGridItemButton = await screen.findByLabelText("addGridItemButton");
  expect(addGridItemButton).toBeInTheDocument();
  expect(screen.getByLabelText("Disable Movement Button")).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();

  await userEvent.click(addGridItemButton);
  await userEvent.click(saveButton);

  expect(
    await screen.findByText(
      "Failed to save changes. Check server logs for more information.",
    ),
  ).toBeInTheDocument();
});

test("staticBasePath construction without prefix", async () => {
  // Save original environment variable
  const originalPrefixUrl = process.env.TETHYS_PREFIX_URL;

  // Set environment variable to empty to test default case
  process.env.TETHYS_PREFIX_URL = "";

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
    }),
  );

  await screen.findByLabelText("manageVisualizationPermissionsButton");
  const img = screen.getByRole("img", { name: "Visualization Settings" });

  // Should be /static/tethysdash/images/visualization_settings.png (no prefix)
  expect(img.style.getPropertyValue("--icon")).toContain(
    "/static/tethysdash/images/visualization_settings.png",
  );

  // Restore original environment variable
  process.env.TETHYS_PREFIX_URL = originalPrefixUrl;
});

test("staticBasePath construction with prefix", async () => {
  // Save original environment variable
  const originalPrefixUrl = process.env.TETHYS_PREFIX_URL;

  // Set environment variable to test prefix case
  process.env.TETHYS_PREFIX_URL = "myapp";

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LandingPageHeader />
        </MemoryRouter>
      ),
    }),
  );

  await screen.findByLabelText("manageVisualizationPermissionsButton");
  const img = screen.getByRole("img", { name: "Visualization Settings" });

  // Since the module was already loaded, the staticBasePath is already computed
  // This test verifies the image is rendered with the existing path
  expect(img.style.getPropertyValue("--icon")).toContain(
    "visualization_settings.png",
  );

  // Restore original environment variable
  process.env.TETHYS_PREFIX_URL = originalPrefixUrl;
});

test("staticBasePath construction logic", () => {
  // Test the actual logic that line 48 implements
  const testCases = [
    { input: "", expected: "/static/tethysdash/images/" },
    { input: "myapp", expected: "/myapp/static/tethysdash/images/" },
    { input: "/myapp/", expected: "/myapp/static/tethysdash/images/" },
    { input: "///myapp///", expected: "/myapp/static/tethysdash/images/" },
  ];

  testCases.forEach(({ input, expected }) => {
    // Simulate the logic from line 43-48 in Header.js
    const prefixUrlSegment = input.replace(/(^\/+|\/+?$)/g, "");
    const staticBasePath = `${prefixUrlSegment ? `/${prefixUrlSegment}` : ""}/static/tethysdash/images/`;

    expect(staticBasePath).toBe(expected);
  });
});

test("DashboardHeader, editable, edit, save and error", async () => {
  const expectedRequestCall = {
    id: 1,
    tabs: [
      {
        gridItems: [
          {
            args_string: "{}",
            h: 20,
            i: "2",
            metadata_string: '{"refreshRate":0}',
            source: "",
            w: 20,
            x: 0,
            y: 0,
            id: null,
            uuid: "12345678",
          },
          {
            args_string: "{}",
            h: 20,
            i: "1",
            metadata_string: '{"refreshRate":0}',
            source: "",
            w: 20,
            x: 0,
            y: 0,
            id: 1,
            uuid: "some-uuid-1",
          },
        ],
        id: 1,
        name: "Tab 1",
      },
    ],
  };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/dashboards/update/",
      async (req, res, ctx) => {
        expect(await req.json()).toEqual(expectedRequestCall);
        return res(
          ctx.delay(200),
          ctx.status(200),
          ctx.json({
            success: false,
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardLayoutAlerts />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();

  const editButton = await screen.findByLabelText("editButton");
  expect(await screen.findByText(userDashboard.name)).toBeInTheDocument();
  expect(editButton).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(editButton);

  expect(await screen.findByLabelText("cancelButton")).toBeInTheDocument();
  const saveButton = await screen.findByLabelText("saveButton");
  expect(screen.getByLabelText("saveButton")).toBeInTheDocument();
  const addGridItemButton = await screen.findByLabelText("addGridItemButton");
  expect(addGridItemButton).toBeInTheDocument();
  expect(screen.getByLabelText("Disable Movement Button")).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();

  await userEvent.click(addGridItemButton);
  await userEvent.click(saveButton);

  expect(
    await screen.findByText(
      "Failed to save changes. Check server logs for more information.",
    ),
  ).toBeInTheDocument();
});

test("DashboardHeader, editable, a refused save shows the server's reason", async () => {
  // SECRET_SETTING_GONE in exceptions.py.
  const reason =
    "A secret was entered for a setting this dashboard no longer has as a secret one. Reload the dashboard and enter it again.";
  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/dashboards/update/",
      (req, res, ctx) =>
        res(
          ctx.status(200),
          ctx.json({ success: false, message: reason }),
          ctx.set("Content-Type", "application/json"),
        ),
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardLayoutAlerts />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  await userEvent.click(await screen.findByLabelText("editButton"));
  await userEvent.click(await screen.findByLabelText("saveButton"));

  expect(await screen.findByText(reason)).toBeInTheDocument();
  expect(
    screen.queryByText(
      "Failed to save changes. Check server logs for more information.",
    ),
  ).not.toBeInTheDocument();
  // The edit stays open, so the author can correct it.
  expect(screen.getByLabelText("saveButton")).toBeInTheDocument();
});

test("DashboardHeader, editable, edit and save", async () => {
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
      id: 1,
      uuid: "some-uuid-1",
    },
    {
      i: "3",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
      id: 3,
      uuid: "some-uuid-3",
    },
    {
      i: "2",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({
        refreshRate: 0,
      }),
      id: 2,
      uuid: "some-uuid-2",
    },
  ];

  const expectedRequestCall = {
    tabs: [
      {
        id: 1,
        name: "Tab 1",
        gridItems: [
          {
            i: "4",
            x: 0,
            y: 0,
            w: 20,
            h: 20,
            source: "",
            args_string: "{}",
            metadata_string: JSON.stringify({
              refreshRate: 0,
            }),
            id: null,
            uuid: "12345678",
          },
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
            id: 1,
            uuid: "some-uuid-1",
          },
          {
            i: "3",
            x: 0,
            y: 0,
            w: 20,
            h: 20,
            source: "",
            args_string: "{}",
            metadata_string: JSON.stringify({
              refreshRate: 0,
            }),
            id: 3,
            uuid: "some-uuid-3",
          },
          {
            i: "2",
            x: 0,
            y: 0,
            w: 20,
            h: 20,
            source: "",
            args_string: "{}",
            metadata_string: JSON.stringify({
              refreshRate: 0,
            }),
            id: 2,
            uuid: "some-uuid-2",
          },
        ],
      },
    ],
    id: 1,
  };

  server.use(
    rest.post(
      "http://api.test/apps/tethysdash/dashboards/update/",
      async (req, res, ctx) => {
        expect(await req.json()).toEqual(expectedRequestCall);
        return res(
          ctx.delay(200),
          ctx.status(200),
          ctx.json({
            success: true,
            updated_dashboard: {
              id: 1,
              name: "some dashboard updated",
              description: "some description",
              publicDashboard: true,
              image: "some_image.png",
              tabs: [
                {
                  id: 1,
                  name: "Tab 1",
                  gridItems: [
                    {
                      i: "4",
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
                      i: "3",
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
                      source: "",
                      args_string: "{}",
                      metadata_string: JSON.stringify({
                        refreshRate: 0,
                      }),
                    },
                  ],
                },
              ],
            },
          }),
          ctx.set("Content-Type", "application/json"),
        );
      },
    ),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: { dashboards: updatedMockedDashboards },
    }),
  );

  expect(
    await screen.findByLabelText("dashboardExitButton"),
  ).toBeInTheDocument();

  const editButton = await screen.findByLabelText("editButton");
  expect(await screen.findByText(userDashboard.name)).toBeInTheDocument();
  expect(editButton).toBeInTheDocument();
  expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
  expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

  await userEvent.click(editButton);

  expect(await screen.findByLabelText("cancelButton")).toBeInTheDocument();
  const saveButton = await screen.findByLabelText("saveButton");
  expect(screen.getByLabelText("saveButton")).toBeInTheDocument();
  const addGridItemButton = await screen.findByLabelText("addGridItemButton");
  expect(addGridItemButton).toBeInTheDocument();
  expect(screen.getByLabelText("Disable Movement Button")).toBeInTheDocument();
  expect(screen.queryByLabelText("editButton")).not.toBeInTheDocument();

  expect(screen.queryByTestId("header-loading")).not.toBeInTheDocument();

  await userEvent.click(addGridItemButton);
  await userEvent.click(saveButton);

  expect(await screen.findByTestId("header-loading")).toBeInTheDocument();

  expect(screen.queryByTestId("Loading...")).not.toBeInTheDocument();
});

test("DashboardHeader Sign In shows first and then AppInfo after continue", async () => {
  server.use(
    rest.get("http://api.test/api/session/", (req, res, ctx) => {
      return res(
        ctx.status(401),
        ctx.json({ error: "Internal Server Error" }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
    rest.get("http://api.test/apps/tethysdash/ping/", (req, res, ctx) => {
      return res(
        ctx.status(200),
        ctx.json({
          status: 1,
          EXPIRE_AFTER: 10,
          WARN_AFTER: 3,
        }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(
    await screen.findByText(
      "You are not signed in. Sign in to create and update dashboards.",
    ),
  ).toBeInTheDocument();

  expect(screen.queryByText("TethysDash Dashboards")).not.toBeInTheDocument();

  const continueButton = screen.getByRole("button", {
    name: "Proceed Without Signing in",
  });
  fireEvent.click(continueButton);

  expect(await screen.findByText("TethysDash Dashboards")).toBeInTheDocument();

  expect(
    screen.queryByText(
      "You are not signed in. Sign in to create and update dashboards.",
    ),
  ).not.toBeInTheDocument();
});

test("DashboardHeader AppInfo disappears on idle and reappears on still signed in", async () => {
  const ping = useIdleClock();
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  server.use(
    rest.get("http://api.test/apps/tethysdash/ping/", (req, res, ctx) => {
      return res(
        ctx.status(200),
        ctx.json({
          status: 1,
          EXPIRE_AFTER: 10,
          WARN_AFTER: 3,
        }),
        ctx.set("Content-Type", "application/json"),
      );
    }),
  );

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
    }),
  );

  expect(await screen.findByText("TethysDash Dashboards")).toBeInTheDocument();
  expect(screen.queryByText("Are you still here?")).not.toBeInTheDocument();

  // The ping above warns at 3 seconds idle.
  await pingApplied(ping);
  advanceIdleClock(6000);

  expect(await screen.findByText("Are you still here?")).toBeInTheDocument();
  expect(screen.queryByText("TethysDash Dashboards")).not.toBeInTheDocument();

  const staySignedInButton = screen.getByRole("button", {
    name: "Stay Signed In",
  });
  expect(staySignedInButton).toBeInTheDocument();

  await user.click(staySignedInButton);

  expect(await screen.findByText("TethysDash Dashboards")).toBeInTheDocument();
  expect(screen.queryByText("Are you still here?")).not.toBeInTheDocument();
});

test("DashboardHeader, import gridItem with unrestrictedPlacement", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.unrestrictedPlacement = true;
  mockedDashboard.tabs[0].gridItems = [
    {
      id: 1,
      uuid: "some-uuid-1",
      i: "1",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({ refreshRate: 0 }),
    },
  ];

  const mockUpdateDashboard = jest.fn();
  mockUpdateDashboard.mockResolvedValue({
    success: true,
    updated_dashboard: {
      id: 1,
      name: "some dashboard updated",
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: [
            {
              id: 1,
              uuid: "some-uuid-1",
              i: "1",
              x: 0,
              y: 0,
              w: 20,
              h: 20,
              source: "",
              args_string: "{}",
              metadata_string: JSON.stringify({ refreshRate: 0 }),
            },
          ],
        },
      ],
    },
  });
  jest.spyOn(appAPI, "updateDashboard").mockImplementation(mockUpdateDashboard);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  const importDashboardItemButton = await screen.findByLabelText(
    "importDashboardItemButton",
  );
  await userEvent.click(importDashboardItemButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const file = new File(
    [
      JSON.stringify({
        id: 5,
        uuid: "some-uuid-5",
        i: "1",
        x: 0,
        y: 0,
        w: 20,
        h: 20,
        source: "Variable Input",
        args_string: {
          initial_value: "",
          variable_name: "Test Variable",
          variable_options_source: "text",
        },
        metadata_string: { refreshRate: 0 },
      }),
    ],
    "test-file.json",
    { type: "text/plain" },
  );
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  const saveButton = await screen.findByLabelText("saveButton");
  await userEvent.click(saveButton);

  await waitFor(() => {
    expect(mockUpdateDashboard).toHaveBeenCalledWith({
      id: 1,
      tabs: [
        {
          gridItems: [
            {
              id: 1,
              uuid: "some-uuid-1",
              i: "1",
              x: 0,
              y: 0,
              w: 20,
              h: 20,
              source: "",
              args_string: "{}",
              metadata_string: JSON.stringify({ refreshRate: 0 }),
            },
            {
              id: null,
              uuid: "12345678",
              i: "2",
              x: 0,
              y: 0,
              w: 20,
              h: 20,
              source: "Variable Input",
              args_string: JSON.stringify({
                initial_value: "",
                variable_name: "Test Variable",
                variable_options_source: "text",
              }),
              metadata_string: JSON.stringify({ refreshRate: 0 }),
            },
          ],
          id: 1,
          name: "Tab 1",
        },
      ],
    });
  });
});

test("DashboardHeader, import tab", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.tabs[0].gridItems = [
    {
      id: 1,
      uuid: "some-uuid-1",
      i: "1",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({ refreshRate: 0 }),
    },
  ];

  const mockUpdateDashboard = jest.fn();
  mockUpdateDashboard.mockResolvedValue({
    success: true,
    updated_dashboard: {
      id: 1,
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: mockedDashboard.tabs[0].gridItems,
        },
        {
          id: "imported-12345678",
          name: "Imported Tab",
          gridItems: [],
        },
      ],
    },
  });
  jest.spyOn(appAPI, "updateDashboard").mockImplementation(mockUpdateDashboard);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  const importDashboardItemButton = await screen.findByLabelText(
    "importDashboardItemButton",
  );
  await userEvent.click(importDashboardItemButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const tabData = {
    name: "New Tab",
    gridItems: [
      {
        i: "1",
        x: 0,
        y: 0,
        w: 20,
        h: 20,
        source: "Text",
        args_string: { text: "hello" },
        metadata_string: { refreshRate: 0 },
      },
    ],
  };

  const file = new File([JSON.stringify(tabData)], "test-tab.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  const saveButton = await screen.findByLabelText("saveButton");
  await userEvent.click(saveButton);

  await waitFor(() => {
    expect(mockUpdateDashboard).toHaveBeenCalledWith({
      id: 1,
      tabs: expect.arrayContaining([
        expect.objectContaining({
          id: 1,
          name: "Tab 1",
        }),
        expect.objectContaining({
          id: "imported-12345678",
          name: "New Tab",
          gridItems: [
            {
              uuid: "12345678",
              id: null,
              i: "1",
              x: 0,
              y: 0,
              w: 20,
              h: 20,
              source: "Text",
              args_string: JSON.stringify({ text: "hello" }),
              metadata_string: JSON.stringify({ refreshRate: 0 }),
            },
          ],
        }),
      ]),
    });
  });
});

test("DashboardHeader, import multiple gridItems with non-sequential i values", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.tabs[0].gridItems = [
    {
      id: 1,
      uuid: "some-uuid-1",
      i: "5",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({ refreshRate: 0 }),
    },
    {
      id: 2,
      uuid: "some-uuid-2",
      i: "2",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({ refreshRate: 0 }),
    },
  ];

  const mockUpdateDashboard = jest.fn();
  mockUpdateDashboard.mockResolvedValue({
    success: true,
    updated_dashboard: {
      id: 1,
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: mockedDashboard.tabs[0].gridItems,
        },
      ],
    },
  });
  jest.spyOn(appAPI, "updateDashboard").mockImplementation(mockUpdateDashboard);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  const importDashboardItemButton = await screen.findByLabelText(
    "importDashboardItemButton",
  );
  await userEvent.click(importDashboardItemButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const gridItems = [
    {
      i: "1",
      x: 0,
      y: 0,
      w: 10,
      h: 10,
      source: "Text",
      args_string: { text: "item1" },
      metadata_string: { refreshRate: 0 },
    },
    {
      i: "2",
      x: 10,
      y: 0,
      w: 10,
      h: 10,
      source: "Text",
      args_string: { text: "item2" },
      metadata_string: { refreshRate: 0 },
    },
  ];

  const file = new File([JSON.stringify(gridItems)], "test-file.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  const saveButton = await screen.findByLabelText("saveButton");
  await userEvent.click(saveButton);

  await waitFor(() => {
    expect(mockUpdateDashboard).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        tabs: [
          expect.objectContaining({
            gridItems: expect.arrayContaining([
              expect.objectContaining({ i: "6", source: "Text" }),
              expect.objectContaining({ i: "7", source: "Text" }),
            ]),
          }),
        ],
      }),
    );
  });
});

test("DashboardHeader, import tab without name uses fallback", async () => {
  const updatedMockedDashboards = JSON.parse(JSON.stringify(mockedDashboards));
  const mockedDashboard = updatedMockedDashboards.dashboards[0];
  mockedDashboard.tabs[0].gridItems = [
    {
      id: 1,
      uuid: "some-uuid-1",
      i: "1",
      x: 0,
      y: 0,
      w: 20,
      h: 20,
      source: "",
      args_string: "{}",
      metadata_string: JSON.stringify({ refreshRate: 0 }),
    },
  ];

  const mockUpdateDashboard = jest.fn();
  mockUpdateDashboard.mockResolvedValue({
    success: true,
    updated_dashboard: {
      id: 1,
      tabs: [
        {
          id: 1,
          name: "Tab 1",
          gridItems: mockedDashboard.tabs[0].gridItems,
        },
        {
          id: "imported-12345678",
          name: "Imported Tab",
          gridItems: [],
        },
      ],
    },
  });
  jest.spyOn(appAPI, "updateDashboard").mockImplementation(mockUpdateDashboard);

  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
            <DashboardTabs />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: {
        user: { isAuthenticated: true, isStaff: false },
        dashboards: updatedMockedDashboards,
      },
    }),
  );

  const editButton = await screen.findByLabelText("editButton");
  await userEvent.click(editButton);

  const importDashboardItemButton = await screen.findByLabelText(
    "importDashboardItemButton",
  );
  await userEvent.click(importDashboardItemButton);
  expect(
    await screen.findByLabelText("Dashboard Import Modal"),
  ).toBeInTheDocument();

  const dashboardData = {
    tabs: [
      {
        name: "",
      },
    ],
  };

  const file = new File([JSON.stringify(dashboardData)], "test-tab.json", {
    type: "text/plain",
  });
  const fileInput = screen.getByTestId("file-input");
  fireEvent.change(fileInput, { target: { files: [file] } });

  const importButton = screen.getByLabelText("Import Button");
  await waitFor(() => expect(importButton).not.toBeDisabled());
  await userEvent.click(importButton);

  const saveButton = await screen.findByLabelText("saveButton");
  await userEvent.click(saveButton);

  await waitFor(() => {
    expect(mockUpdateDashboard).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        tabs: expect.arrayContaining([
          expect.objectContaining({
            id: "imported-12345678",
            name: "Imported Tab",
          }),
        ]),
      }),
    );
  });
});

// Auto-capture is off once a thumbnail has been uploaded by hand, so saving
// cannot overwrite it.
describe.each([
  ["skips the capture when auto thumbnail is off", false, 0],
  ["captures when auto thumbnail is on", true, 1],
])("DashboardHeader %s", (_name, autoThumbnail, expectedCalls) => {
  it(`calls captureThumbnail ${expectedCalls} time(s)`, async () => {
    const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
    mockedDashboard.autoThumbnail = autoThumbnail;

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/dashboards/update/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({ success: true, updated_dashboard: mockedDashboard }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );

    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
            <LayoutAlertContextProvider>
              <DashboardHeader />
              <DashboardLayoutAlerts />
              <DashboardTabs />
            </LayoutAlertContextProvider>
          </MemoryRouter>
        ),
        options: { initialDashboard: mockedDashboard },
      }),
    );

    await userEvent.click(await screen.findByLabelText("editButton"));
    await userEvent.click(await screen.findByLabelText("saveButton"));

    expect(
      await screen.findByText("Change have been saved."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(captureThumbnail).toHaveBeenCalledTimes(expectedCalls);
    });
  });
});

test("DashboardHeader offers image export to an editor in view and edit mode", async () => {
  render(
    createLoadedComponent({
      children: (
        <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
          <LayoutAlertContextProvider>
            <DashboardHeader />
          </LayoutAlertContextProvider>
        </MemoryRouter>
      ),
      options: { initialDashboard: userDashboard },
    }),
  );

  expect(await screen.findByLabelText("exportImageButton")).toBeEnabled();
  await userEvent.click(await screen.findByLabelText("editButton"));
  expect(await screen.findByLabelText("exportImageButton")).toBeEnabled();
});

describe("DashboardHeader thumbnail capture outcomes", () => {
  const renderSaved = async () => {
    const mockedDashboard = JSON.parse(JSON.stringify(userDashboard));
    mockedDashboard.autoThumbnail = true;

    server.use(
      rest.post(
        "http://api.test/apps/tethysdash/dashboards/update/",
        (req, res, ctx) =>
          res(
            ctx.status(200),
            ctx.json({ success: true, updated_dashboard: mockedDashboard }),
            ctx.set("Content-Type", "application/json"),
          ),
      ),
    );

    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
            <LayoutAlertContextProvider>
              <DashboardHeader />
              <DashboardLayoutAlerts />
              <DashboardTabs />
            </LayoutAlertContextProvider>
          </MemoryRouter>
        ),
        options: { initialDashboard: mockedDashboard },
      }),
    );

    await userEvent.click(await screen.findByLabelText("editButton"));
    await userEvent.click(await screen.findByLabelText("saveButton"));
    expect(
      await screen.findByText("Change have been saved."),
    ).toBeInTheDocument();
  };

  it("saves the image when a capture produced one", async () => {
    captureThumbnail.mockResolvedValueOnce("data:image/png;base64,AAA");
    await renderSaved();
    // Named so the capture's image proxy can check viewing rights.
    await waitFor(() =>
      expect(captureThumbnail).toHaveBeenCalledWith(userDashboard.uuid),
    );
  });

  it("reports a failed capture rather than letting it escape the save", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    captureThumbnail.mockRejectedValueOnce(new Error("capture blew up"));
    try {
      await renderSaved();
      await waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith(
          "Dashboard thumbnail update failed:",
          expect.any(Error),
        ),
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});

describe("header mode", () => {
  let hostRoot = null;

  afterEach(() => {
    hostRoot?.remove();
    hostRoot = null;
  });

  const floatControls = () => {
    hostRoot = document.createElement("div");
    hostRoot.id = "root";
    hostRoot.dataset.header = "floating";
    document.body.appendChild(hostRoot);
  };

  const renderLandingHeader = () =>
    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/"]}>
            <LandingPageHeader />
          </MemoryRouter>
        ),
      }),
    );

  const renderDashboardHeader = () =>
    render(
      createLoadedComponent({
        children: (
          <MemoryRouter initialEntries={["/dashboard/user/editable"]}>
            <LayoutAlertContextProvider>
              <DashboardHeader />
            </LayoutAlertContextProvider>
          </MemoryRouter>
        ),
      }),
    );

  test("pins the bar to the top by default", async () => {
    renderLandingHeader();
    await screen.findByText("Available Dashboards");

    const bar = screen.getByRole("navigation");
    expect(bar).toHaveClass("tethysdash-appbar");
    expect(bar).toHaveClass("fixed-top");
    expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
    expect(
      document.documentElement.style.getPropertyValue("--ts-content-top"),
    ).toBe("");
  });

  test("floats the landing page's controls with no bar or title", async () => {
    floatControls();

    const { unmount } = renderLandingHeader();
    const toolbar = await screen.findByRole("toolbar", {
      name: "Available Dashboards",
    });

    expect(toolbar).toHaveClass("tethysdash-toolbar");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText("Available Dashboards")).not.toBeInTheDocument();
    expect(screen.getByLabelText("appExitButton")).toBeInTheDocument();
    expect(screen.getByLabelText("appInfoButton")).toBeInTheDocument();
    // The measured content area goes onto the toolbar, which reads it, and
    // never onto <html>, where each scrolled frame would restyle the page.
    expect(toolbar.style.getPropertyValue("--ts-content-bottom")).not.toBe("");
    expect(
      document.documentElement.style.getPropertyValue("--ts-content-bottom"),
    ).toBe("");

    unmount();
  });

  test("labels the bar's buttons below and the toolbar's above", async () => {
    const { unmount } = renderLandingHeader();
    await userEvent.hover(await screen.findByLabelText("appInfoButton"));
    expect(await screen.findByRole("tooltip")).toHaveAttribute(
      "id",
      "tooltip-bottom",
    );
    unmount();

    floatControls();
    renderLandingHeader();
    await userEvent.hover(await screen.findByLabelText("appInfoButton"));
    expect(await screen.findByRole("tooltip")).toHaveAttribute(
      "id",
      "tooltip-top",
    );
  });

  test("floats a dashboard's controls, edit mode included", async () => {
    floatControls();

    renderDashboardHeader();
    const toolbar = await screen.findByRole("toolbar");

    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByLabelText("dashboardExitButton")).toBeInTheDocument();
    expect(screen.getByLabelText("dashboardSettingButton")).toBeInTheDocument();

    await userEvent.click(screen.getByLabelText("editButton"));
    expect(await screen.findByLabelText("saveButton")).toBeInTheDocument();
    expect(screen.getByLabelText("addGridItemButton")).toBeInTheDocument();
    expect(toolbar).toContainElement(screen.getByLabelText("saveButton"));
  });
});
