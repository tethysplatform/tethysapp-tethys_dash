import { render, act } from "@testing-library/react";
import PropTypes from "prop-types";
import {
  CONTENT_AREA_VARS,
  getHeaderMode,
  measureContentArea,
  readContentTop,
  useFloatingHeader,
} from "components/layout/headerMode";

const rootStyle = () => document.documentElement.style;

let hostRoot = null;

function rect({ top = 0, height = 0 }) {
  return { top, bottom: top + height, height, left: 0, right: 0, width: 0 };
}

/* jsdom has no layout, so #root reports whatever box the test gives it. */
function mountRoot(mode, box = { top: 0, height: 0 }) {
  const root = document.createElement("div");
  root.id = "root";
  if (mode !== undefined) root.dataset.header = mode;
  root.getBoundingClientRect = () => rect(box);
  document.body.appendChild(root);
  hostRoot = root;
  return box;
}

afterEach(() => {
  hostRoot?.remove();
  hostRoot = null;
  for (const name of CONTENT_AREA_VARS) rootStyle().removeProperty(name);
});

describe("getHeaderMode", () => {
  test("is fixed when the page says nothing", () => {
    mountRoot();
    expect(getHeaderMode()).toBe("fixed");
  });

  test("is fixed when there is no #root", () => {
    expect(getHeaderMode()).toBe("fixed");
  });

  test("is floating when the page asks for it", () => {
    mountRoot("floating");
    expect(getHeaderMode()).toBe("floating");
  });

  test("falls back to fixed for a mode it does not know", () => {
    mountRoot("inline");
    expect(getHeaderMode()).toBe("fixed");
  });
});

describe("measureContentArea", () => {
  test("starts the content at the top of #root, below a portal header", () => {
    const root = {
      getBoundingClientRect: () => rect({ top: 130, height: 800 }),
    };
    expect(measureContentArea(root, 800)).toEqual({
      "--ts-header-height": "0px",
      "--ts-content-top": "130px",
      "--ts-content-bottom": "800px",
    });
  });

  test("ends the content at #root when a footer is on screen below it", () => {
    const root = {
      getBoundingClientRect: () => rect({ top: -400, height: 900 }),
    };
    expect(measureContentArea(root, 800)["--ts-content-bottom"]).toBe("500px");
  });
});

describe("readContentTop", () => {
  test("reads the measured content top", () => {
    rootStyle().setProperty("--ts-content-top", "130px");
    expect(readContentTop()).toBe(130);
  });

  test("never goes above the window once the portal header has scrolled off", () => {
    rootStyle().setProperty("--ts-content-top", "-40px");
    expect(readContentTop()).toBe(0);
  });

  test("falls back to the header height when only that is declared", () => {
    rootStyle().setProperty("--ts-header-height", "56px");
    expect(readContentTop()).toBe(56);
  });

  test("is zero when window is not defined", () => {
    const savedWindow = global.window;
    delete global.window;
    let top;
    try {
      top = readContentTop();
    } finally {
      global.window = savedWindow;
    }
    expect(top).toBe(0);
  });
});

function Probe({ enabled }) {
  useFloatingHeader(enabled);
  return null;
}

Probe.propTypes = { enabled: PropTypes.bool };

describe("useFloatingHeader", () => {
  let frames;

  beforeEach(() => {
    frames = [];
    jest
      .spyOn(window, "requestAnimationFrame")
      .mockImplementation((callback) => frames.push(callback));
    jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const flushFrames = () =>
    act(() => {
      frames.splice(0).forEach((callback) => callback());
    });

  const written = () =>
    CONTENT_AREA_VARS.map((name) => rootStyle().getPropertyValue(name));

  test("writes nothing in fixed mode", () => {
    mountRoot("fixed", { top: 130, height: 800 });
    render(<Probe enabled={false} />);
    expect(written()).toEqual(["", "", ""]);
  });

  test("writes nothing without a #root", () => {
    render(<Probe enabled />);
    expect(written()).toEqual(["", "", ""]);
  });

  test("gives the whole of #root to the dashboard as soon as it mounts", () => {
    mountRoot("floating", { top: 130, height: 800 });
    render(<Probe enabled />);
    expect(rootStyle().getPropertyValue("--ts-header-height")).toBe("0px");
    expect(rootStyle().getPropertyValue("--ts-content-top")).toBe("130px");
  });

  test("follows #root as the page scrolls", () => {
    const box = mountRoot("floating", { top: 130, height: 800 });
    render(<Probe enabled />);

    box.top = -100;
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    flushFrames();

    expect(rootStyle().getPropertyValue("--ts-content-top")).toBe("-100px");
  });

  test("measures once per frame however many events arrive", () => {
    mountRoot("floating", { top: 130, height: 800 });
    render(<Probe enabled />);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("resize"));
    });
    expect(frames).toHaveLength(1);
  });

  test("removes what it wrote when the toolbar goes away", () => {
    mountRoot("floating", { top: 130, height: 800 });
    const { unmount } = render(<Probe enabled />);
    unmount();
    expect(written()).toEqual(["", "", ""]);
  });
});
