import { useCallback, useEffect, useRef, useState } from "react";

/* The app's controls float over the dashboard as a toolbar, and all of #root is
   dashboard. A portal may put its own header above #root and its own footer
   below it (tethysdash/base.html), so the content area is measured from #root
   as the page scrolls. */

/* The CSS variables the layout reads. App.scss gives defaults on <html>; the
   content area is measured and written only onto the elements that read it
   (useContentAreaRef): a change on <html> would restyle the whole page on every
   scrolled frame, every plot and map included.

   --ts-content-top     Viewport y where the app's content starts: the top of
                        #root, so below a portal's header.
                        Negative once that has scrolled off. Positions the
                        overlays that are position:fixed (fill-viewport items,
                        alerts, popups); they clamp it at 0.
   --ts-content-bottom  Viewport y where the app's content ends: the bottom of
                        #root, or of the window if that is higher. Keeps
                        fill-viewport items and the floating toolbar off a
                        footer below the app.
   --ts-toolbar-height  Height of the toolbar, which grows when its
                        buttons wrap (a phone in edit mode). App.scss turns it
                        into --ts-toolbar-clearance, the room kept clear of the
                        toolbar. Written on <html>: it changes only when the
                        toolbar does, never as the page scrolls. */
export const CONTENT_AREA_VARS = Object.freeze([
  "--ts-content-top",
  "--ts-content-bottom",
]);
export const TOOLBAR_HEIGHT_VAR = "--ts-toolbar-height";

export function measureContentArea(root, viewportHeight) {
  const rect = root.getBoundingClientRect();
  return {
    "--ts-content-top": `${rect.top}px`,
    "--ts-content-bottom": `${Math.min(rect.bottom, viewportHeight)}px`,
  };
}

function writeVars(style, values) {
  for (const [name, value] of Object.entries(values)) {
    style.setProperty(name, value);
  }
}

function clearVars(style) {
  for (const name of CONTENT_AREA_VARS) style.removeProperty(name);
}

// The elements that read the measured values, and the latest measurement
// (null while no toolbar is mounted).
const readers = new Set();
let measured = null;

/* A callback ref for an element that reads --ts-content-top or
   --ts-content-bottom: the floating toolbar, the alerts, a fill-viewport item.
   While a toolbar is mounted it gets the measured values as it mounts and on
   every update; otherwise it reads App.scss's from <html>. */
export function useContentAreaRef() {
  const current = useRef(null);
  return useCallback((element) => {
    if (current.current) {
      readers.delete(current.current);
      clearVars(current.current.style);
    }
    current.current = element;
    if (element) {
      readers.add(element);
      if (measured) writeVars(element.style, measured);
    }
  }, []);
}

/* Keeps the content-area variables in step with #root while the toolbar is mounted: on
   mount, on every scroll, when the window resizes, and when #root or the
   portal's header above it changes size. Body is no help there: App.scss keeps
   it as tall as the window, so it resizes only with the window. #root grows
   and shrinks with the dashboard (a load, a tab switch) and a header moves it
   without a scroll (a menu that opens, a logo that loads). Removes what it
   wrote on unmount, so the landing page and dashboard toolbars, which replace
   each other, never leave a stale value behind.

   Returns the callback ref for the toolbar itself: it reads the content area
   like any other reader, and its height is kept in --ts-toolbar-height. */
export function useFloatingHeader() {
  const readerRef = useContentAreaRef();
  const [toolbar, setToolbar] = useState(null);

  useEffect(() => {
    if (!toolbar || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const style = document.documentElement.style;
    const observer = new ResizeObserver(() => {
      style.setProperty(TOOLBAR_HEIGHT_VAR, `${toolbar.offsetHeight}px`);
    });
    observer.observe(toolbar);
    return () => {
      observer.disconnect();
      style.removeProperty(TOOLBAR_HEIGHT_VAR);
    };
  }, [toolbar]);

  useEffect(() => {
    const root = document.getElementById("root");
    if (!root) return undefined;

    let frame = null;

    const update = () => {
      frame = null;
      measured = measureContentArea(root, window.innerHeight);
      for (const element of readers) writeVars(element.style, measured);
    };
    const schedule = () => {
      if (frame === null) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    observer?.observe(root);
    for (
      let el = root.previousElementSibling;
      el;
      el = el.previousElementSibling
    ) {
      observer?.observe(el);
    }

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      measured = null;
      for (const element of readers) clearVars(element.style);
    };
  }, []);

  return useCallback(
    (element) => {
      readerRef(element);
      setToolbar(element);
    },
    [readerRef],
  );
}

/* Reads a CSS variable declared on <html> as pixels, for code that positions
   things from JavaScript. */
export function readPx(name, fallback = 0) {
  if (typeof window === "undefined") return fallback;
  const parsed = parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(name),
  );
  return Number.isFinite(parsed) ? parsed : fallback;
}

/* Where the content area is on screen now, within the window: #root measured
   now, so below a portal's header and above its footer. */
export function readContentArea() {
  if (typeof window === "undefined") return { top: 0, bottom: 0 };
  const root = document.getElementById("root");
  if (!root) return { top: 0, bottom: window.innerHeight };
  const rect = root.getBoundingClientRect();
  return {
    top: Math.max(0, rect.top),
    bottom: Math.min(rect.bottom, window.innerHeight),
  };
}

export function readContentTop() {
  return readContentArea().top;
}

/* How far up from the window's bottom edge something pinned there has to stay
   to clear the toolbar, with a 0.5rem gap. */
export function readToolbarClearance() {
  if (typeof window === "undefined") return 0;
  const toolbar = document.querySelector(".tethysdash-toolbar");
  if (!toolbar) return 0;
  const { top } = toolbar.getBoundingClientRect();
  return Math.max(0, Math.round(window.innerHeight - top + 8));
}
