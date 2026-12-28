import { render, act, screen } from "@testing-library/react";
import PropTypes from "prop-types";
import {
  CONTENT_AREA_VARS,
  TOOLBAR_HEIGHT_VAR,
  measureContentArea,
  readPx,
  readContentArea,
  readContentTop,
  readToolbarClearance,
  useContentAreaRef,
  useFloatingHeader,
} from "components/layout/headerMode";

const rootStyle = () => document.documentElement.style;

let hostRoot = null;

function rect({ top = 0, height = 0 }) {
  return { top, bottom: top + height, height, left: 0, right: 0, width: 0 };
}

/* jsdom has no layout, so #root reports whatever box the test gives it. */
function mountRoot(box = { top: 0, height: 0 }) {
  const root = document.createElement("div");
  root.id = "root";
  root.getBoundingClientRect = () => rect(box);
  document.body.appendChild(root);
  hostRoot = root;
  return box;
}

/* jsdom has no ResizeObserver. This one records what it watches, and a test
   calls its callback as a browser would when one of them changes size. */
function mockResizeObserver() {
  const observers = [];
  global.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.observed = [];
      observers.push(this);
    }
    observe(element) {
      this.observed.push(element);
    }
    disconnect() {}
  };
  return observers;
}

afterEach(() => {
  hostRoot?.remove();
  hostRoot = null;
  delete global.ResizeObserver;
  for (const name of [
    ...CONTENT_AREA_VARS,
    TOOLBAR_HEIGHT_VAR,
    "--ts-tab-bar-height",
  ]) {
    rootStyle().removeProperty(name);
  }
});

describe("measureContentArea", () => {
  test("starts the content at the top of #root, below a portal header", () => {
    const root = {
      getBoundingClientRect: () => rect({ top: 130, height: 800 }),
    };
    expect(measureContentArea(root, 800)).toEqual({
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
  test("is zero when there is no #root", () => {
    expect(readContentTop()).toBe(0);
  });

  test("measures #root, below a portal header", () => {
    mountRoot({ top: 182, height: 900 });
    expect(readContentTop()).toBe(182);
  });

  test("is zero once the portal header has scrolled off", () => {
    mountRoot({ top: -300, height: 900 });
    expect(readContentTop()).toBe(0);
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

describe("readPx", () => {
  test("reads a variable declared on <html> as pixels", () => {
    rootStyle().setProperty("--ts-tab-bar-height", "56px");
    expect(readPx("--ts-tab-bar-height")).toBe(56);
  });

  test("falls back when the variable is missing or not a number", () => {
    expect(readPx("--ts-tab-bar-height", 44)).toBe(44);
    rootStyle().setProperty("--ts-tab-bar-height", "auto");
    expect(readPx("--ts-tab-bar-height")).toBe(0);
  });

  test("falls back when window is not defined", () => {
    const savedWindow = global.window;
    delete global.window;
    let px;
    try {
      px = readPx("--ts-tab-bar-height", 56);
    } finally {
      global.window = savedWindow;
    }
    expect(px).toBe(56);
  });
});

describe("readContentArea", () => {
  test("is #root on screen, inside the window", () => {
    // The portal's header has scrolled off and its footer is on screen.
    mountRoot({ top: -40, height: 600 });
    expect(readContentArea()).toEqual({ top: 0, bottom: 560 });
  });

  test("is the whole window when there is no #root", () => {
    expect(readContentArea()).toEqual({ top: 0, bottom: window.innerHeight });
  });

  test("is empty when window is not defined", () => {
    const savedWindow = global.window;
    delete global.window;
    let area;
    try {
      area = readContentArea();
    } finally {
      global.window = savedWindow;
    }
    expect(area).toEqual({ top: 0, bottom: 0 });
  });
});

describe("readToolbarClearance", () => {
  test("is zero without a toolbar", () => {
    mountRoot();
    expect(readToolbarClearance()).toBe(0);
  });

  test("is zero when window is not defined", () => {
    const savedWindow = global.window;
    delete global.window;
    let clearance;
    try {
      clearance = readToolbarClearance();
    } finally {
      global.window = savedWindow;
    }
    expect(clearance).toBe(0);
  });

  test("reaches past the floating toolbar's top, with a gap", () => {
    mountRoot({ top: 0, height: 2000 });
    const toolbar = document.createElement("div");
    toolbar.className = "tethysdash-toolbar";
    // 52px tall, 16px above the window's bottom edge.
    toolbar.getBoundingClientRect = () =>
      rect({ top: window.innerHeight - 68, height: 52 });
    document.body.appendChild(toolbar);
    try {
      expect(readToolbarClearance()).toBe(76);
    } finally {
      toolbar.remove();
    }
  });
});

// The hook, and one element that reads the content area, as the toolbar does.
function Probe({ reader = true }) {
  useFloatingHeader();
  const ref = useContentAreaRef();
  return reader ? <div data-testid="reader" ref={ref} /> : null;
}

Probe.propTypes = { reader: PropTypes.bool };

const readerStyle = () => screen.getByTestId("reader").style;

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

  const written = (style = readerStyle()) =>
    CONTENT_AREA_VARS.map((name) => style.getPropertyValue(name));

  test("writes nothing without a #root", () => {
    render(<Probe />);
    expect(written()).toEqual(["", ""]);
  });

  test("gives the whole of #root to the dashboard as soon as it mounts", () => {
    mountRoot({ top: 130, height: 800 });
    render(<Probe />);
    expect(readerStyle().getPropertyValue("--ts-content-top")).toBe("130px");
  });

  test("never writes onto <html>, which would restyle the whole page", () => {
    mountRoot({ top: 130, height: 800 });
    render(<Probe />);
    expect(written(rootStyle())).toEqual(["", ""]);
  });

  test("gives a reader that mounts later the current values", () => {
    mountRoot({ top: 130, height: 800 });
    const { rerender } = render(<Probe reader={false} />);
    rerender(<Probe />);
    expect(readerStyle().getPropertyValue("--ts-content-top")).toBe("130px");
  });

  test("clears an element that stops reading", () => {
    mountRoot({ top: 130, height: 800 });
    function Toggle({ reads }) {
      useFloatingHeader();
      const ref = useContentAreaRef();
      return <div data-testid="reader" ref={reads ? ref : undefined} />;
    }
    Toggle.propTypes = { reads: PropTypes.bool };
    const { rerender } = render(<Toggle reads />);
    rerender(<Toggle reads={false} />);
    expect(written()).toEqual(["", ""]);
  });

  test("follows #root as the page scrolls", () => {
    const box = mountRoot({ top: 130, height: 800 });
    render(<Probe />);

    box.top = -100;
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    flushFrames();

    expect(readerStyle().getPropertyValue("--ts-content-top")).toBe("-100px");
  });

  test("measures once per frame however many events arrive", () => {
    mountRoot({ top: 130, height: 800 });
    render(<Probe />);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("scroll"));
      window.dispatchEvent(new Event("resize"));
    });
    expect(frames).toHaveLength(1);
  });

  test("clears its readers when the toolbar goes away", () => {
    mountRoot({ top: 130, height: 800 });
    function Reader() {
      return <div data-testid="reader" ref={useContentAreaRef()} />;
    }
    function Hook() {
      useFloatingHeader();
      return null;
    }
    const { rerender } = render(
      <>
        <Hook />
        <Reader />
      </>,
    );
    expect(readerStyle().getPropertyValue("--ts-content-top")).toBe("130px");
    rerender(<Reader />);
    expect(written()).toEqual(["", ""]);
  });

  test("re-measures when #root or the portal's header resizes, with no scroll", () => {
    const observers = mockResizeObserver();
    const header = document.createElement("header");
    document.body.appendChild(header);
    try {
      const box = mountRoot({ top: 130, height: 800 });
      render(<Probe />);
      const observed = observers.flatMap((observer) => observer.observed);
      expect(observed).toEqual(expect.arrayContaining([hostRoot, header]));
      // Body is as tall as the window, so it would only see the window resize.
      expect(observed).not.toContain(document.body);

      // The header's logo loads and pushes #root down.
      box.top = 200;
      act(() => observers.forEach((observer) => observer.callback([])));
      flushFrames();
      expect(readerStyle().getPropertyValue("--ts-content-top")).toBe("200px");
    } finally {
      header.remove();
    }
  });

  test("keeps the toolbar's height on <html> while it is mounted", () => {
    const observers = mockResizeObserver();
    mountRoot({ top: 0, height: 800 });
    function Toolbar() {
      return <div data-testid="toolbar" ref={useFloatingHeader()} />;
    }
    const { unmount } = render(<Toolbar />);
    const toolbar = screen.getByTestId("toolbar");
    // Its buttons wrap to a second row.
    Object.defineProperty(toolbar, "offsetHeight", { value: 104 });
    const sizer = observers.find((observer) =>
      observer.observed.includes(toolbar),
    );
    act(() => sizer.callback([]));

    expect(rootStyle().getPropertyValue(TOOLBAR_HEIGHT_VAR)).toBe("104px");
    // The toolbar reads the content area like any other reader.
    expect(toolbar.style.getPropertyValue("--ts-content-top")).toBe("0px");

    unmount();
    expect(rootStyle().getPropertyValue(TOOLBAR_HEIGHT_VAR)).toBe("");
  });
});
