import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Layout from "components/layout/Layout";
import Loader from "components/loader/AppLoader";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { userDashboard } from "__tests__/utilities/constants";
import { ModalPriorityProvider } from "components/contexts/ModalPriorityContext";
import { server } from "__tests__/utilities/server";
import { rest } from "msw";

// eslint-disable-next-line
jest.mock("views/Dashboard", () => (props) => (
  <>
    <div>A Dashboard Loaded</div>
  </>
));

// Holds the app's dashboard list open so the loading screen is still up when a
// test looks for it. Otherwise the test races the app's own data load, which
// finishes almost at once now that tests give the loader no minimum on-screen
// time. Once released, the request falls through to the default handler.
const holdAppLoad = () => {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  server.use(
    rest.get("http://api.test/apps/tethysdash/dashboards/list/", async () => {
      await held;
    }),
  );
  return release;
};

test("Layout loading", async () => {
  const releaseAppLoad = holdAppLoad();
  render(
    <MemoryRouter initialEntries={["/dashboard/some_dashboard"]}>
      <ModalPriorityProvider>
        <Loader>
          <Layout />
        </Loader>
      </ModalPriorityProvider>
    </MemoryRouter>,
  );

  expect(await screen.findByTestId("loading-animation")).toBeInTheDocument();
  releaseAppLoad();
  expect(await screen.findByText("Page Not Found")).toBeInTheDocument();
});

test("Layout not found", async () => {
  render(
    <MemoryRouter initialEntries={["/some_bad_url"]}>
      <ModalPriorityProvider>
        <Loader>
          <Layout />
        </Loader>
      </ModalPriorityProvider>
    </MemoryRouter>,
  );

  expect(await screen.findByText("Page Not Found")).toBeInTheDocument();
});

test("Layout loading valid dashboard", async () => {
  const releaseAppLoad = holdAppLoad();
  render(
    <MemoryRouter initialEntries={[`/dashboard/${userDashboard.uuid}`]}>
      <ModalPriorityProvider>
        <Loader>
          <Layout />
        </Loader>
      </ModalPriorityProvider>
    </MemoryRouter>,
  );

  expect(await screen.findByTestId("loading-animation")).toBeInTheDocument();
  releaseAppLoad();
  expect(await screen.findByText("A Dashboard Loaded")).toBeInTheDocument();
});

test("Layout loading invalid dashboard", async () => {
  const releaseAppLoad = holdAppLoad();
  render(
    <MemoryRouter initialEntries={["/dashboard/nonexist"]}>
      <ModalPriorityProvider>
        <Loader>
          <Layout />
        </Loader>
      </ModalPriorityProvider>
    </MemoryRouter>,
  );

  expect(await screen.findByTestId("loading-animation")).toBeInTheDocument();
  releaseAppLoad();
  expect(await screen.findByText("Page Not Found")).toBeInTheDocument();
});

test("Layout starts each page at the top of the window", async () => {
  // While the controls float the window itself scrolls (headerMode.js), and
  // moving to another page in the app would keep its offset.
  const scrollTo = jest.spyOn(window, "scrollTo").mockImplementation(() => {});
  const scrollY = Object.getOwnPropertyDescriptor(window, "scrollY");
  function GoElsewhere() {
    const navigate = useNavigate();
    return <button onClick={() => navigate("/another_bad_url")}>go</button>;
  }

  try {
    render(
      <MemoryRouter initialEntries={["/some_bad_url"]}>
        <ModalPriorityProvider>
          <Loader>
            <Layout>
              <GoElsewhere />
            </Layout>
          </Loader>
        </ModalPriorityProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Page Not Found")).toBeInTheDocument();
    // Already at the top: nothing to do.
    expect(scrollTo).not.toHaveBeenCalled();

    // Scrolled down this page, then on to another.
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      value: 400,
    });
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  } finally {
    Object.defineProperty(window, "scrollY", scrollY);
  }
});
