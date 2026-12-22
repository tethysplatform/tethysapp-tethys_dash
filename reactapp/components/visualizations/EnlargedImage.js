import PropTypes from "prop-types";
import { useCallback, useEffect, useState } from "react";
import styled, { createGlobalStyle } from "styled-components";
import Modal from "react-bootstrap/Modal";

// An image item's "Click to Enlarge" setting (`enlargeOnClick` in the item's
// metadata) opens the clicked image in this modal, in front of the dashboard.
// The image is fitted inside the window, keeping its aspect ratio, and is
// never drawn larger than its natural size.

export const ENLARGEABLE_VIZ_TYPES = [
  "image",
  "imageSequence",
  "imageCollection",
];

// Bootstrap centres the dialog with auto side margins only from its small
// breakpoint up; below it the margins are fixed, which leaves a dialog
// narrower than the window at its left edge.
const StyledModal = styled(Modal)`
  .modal-dialog {
    max-width: 95vw;
    min-width: min(20rem, 95vw);
    width: fit-content;
    margin-left: auto;
    margin-right: auto;
  }

  .modal-body {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0.5rem;
  }
`;

// The height the dialog takes around the image: its margins above and below,
// the header (its padding, the close button's 1em and its border), the body's
// padding and the content's border. Bootstrap's own variables, so the dialog
// fits the window on any screen and theme. The dvh line is for phones, whose
// address bar the vh line ignores.
const chrome = `2 * var(--bs-modal-margin) + 2 * var(--bs-modal-header-padding-y) + 1em + var(--bs-modal-header-border-width) + 1rem + 2 * var(--bs-modal-border-width)`;

const StyledImg = styled.img`
  max-width: 90vw;
  max-height: calc(100vh - (${chrome}));
  max-height: calc(100dvh - (${chrome}));
  object-fit: contain;
  cursor: zoom-out;
`;

// React passes a portal's events up to the components that hold it, so the
// modal sits inside this: it adds no box of its own to the tile.
const EscapeBoundary = styled.div`
  display: contents;
`;

// The cursor goes on by attribute rather than inline style, so it never
// collides with an image's own style.
//
// react-grid-layout's stylesheet turns clicks off for every image in a tile
// (`.react-grid-item img { pointer-events: none }`), so dragging a tile in
// edit mode never drags its picture instead. An image is enlargeable only
// outside edit mode, so it takes clicks back; the selector outranks the
// library's whichever stylesheet loads last.
const EnlargeableCursor = createGlobalStyle`
  img[data-enlargeable="true"] {
    cursor: zoom-in;
  }

  .react-grid-item img[data-enlargeable="true"] {
    pointer-events: auto;
  }
`;

// What a collection calls the image at a position, in the tile and in the
// enlarged view alike.
export const collectionImageAlt = (index) => `image-${index}`;

// Props that make a click on an image open the enlarged view, under a zoom-in
// cursor.
export function enlargeProps(onEnlarge) {
  return {
    "data-enlargeable": "true",
    onClick: onEnlarge,
  };
}

/**
 * The image an enlarged view shows, from an item's current data: a single
 * image, an image sequence's current frame, or the image at the clicked
 * position of a collection. Null when the data holds no image there.
 *
 * A sequence's frame is handed over as soon as the slider reaches it: on an
 * image whose address changes, the browser keeps drawing the last picture
 * until the next one has loaded, so the view never shows a blank between
 * frames.
 */
export function enlargedImageOf(vizType, vizData, index) {
  if (vizType === "image" || vizType === "imageSequence") {
    const source = vizType === "image" ? vizData?.source : vizData?.activeUrl;
    return source ? { source, alt: vizData.alt } : null;
  }
  if (vizType === "imageCollection") {
    const source = vizData?.urls?.[index];
    return source ? { source, alt: collectionImageAlt(index) } : null;
  }
  return null;
}

/**
 * An item's enlarged view, kept by its Visualization rather than by the image
 * component inside it. A refresh puts the loader in place of the image
 * component while it fetches; the view stays open through that, keeping the
 * image it has, and shows the refreshed image once it arrives.
 *
 * It closes when the setting goes off (entering edit mode does), when the
 * refreshed data holds no image at the clicked position, and when the image
 * fails to load.
 *
 * @returns {{onEnlarge: Function|undefined, view: ?JSX.Element}} the click
 *   handler for the image component (undefined while enlarging is off; a
 *   collection passes the clicked position) and the view to render.
 */
export function useEnlargedView({ enabled, vizType, vizData }) {
  // The clicked image, by its position in a collection (0 otherwise), so a
  // repeated url opens the right one, and a refreshed collection shows the
  // image now in that place.
  const [clicked, setClicked] = useState(null);

  const image = clicked && enlargedImageOf(vizType, vizData, clicked.index);
  const gone = !!clicked && vizType !== "loader" && !image;
  useEffect(() => {
    if (!enabled || gone) setClicked(null);
  }, [enabled, gone]);

  const open = useCallback((index = 0) => setClicked({ index }), []);
  const close = useCallback(() => setClicked(null), []);

  return {
    onEnlarge: enabled ? open : undefined,
    view: enabled ? (
      <EnlargedImage
        show={!!clicked}
        source={image?.source ?? null}
        alt={image?.alt}
        onHide={close}
        onError={close}
      />
    ) : null,
  };
}

const EnlargedImage = ({ show, source, alt, onHide, onError }) => {
  // The last image given, kept while the item reloads and while the modal
  // fades out after closing.
  const [shown, setShown] = useState({ source, alt });
  if (source && (source !== shown.source || alt !== shown.alt)) {
    setShown({ source, alt });
  }

  // Esc is handled here and stopped. The modal is in a portal, and React
  // would otherwise pass the key on to whatever holds the image -- a map
  // popup closes on Esc too. React-bootstrap hands Modal's own extra props to
  // the inner dialog, not the element that has focus, so this sits around it.
  function onKeyDown(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onHide();
    }
  }

  // The second click of a double-click lands on the view the first one just
  // opened, on the image or beside it, and would close it again at once. It
  // is stopped before the modal's own handlers see it.
  function onClickCapture(e) {
    if (e.detail > 1) e.stopPropagation();
  }

  return (
    <>
      <EnlargeableCursor />
      <EscapeBoundary onKeyDown={onKeyDown} onClickCapture={onClickCapture}>
        <StyledModal
          show={show && !!shown.source}
          onHide={onHide}
          centered
          aria-label="Enlarged image"
        >
          <Modal.Header closeButton />
          <Modal.Body>
            <StyledImg
              src={shown.source}
              alt={shown.alt}
              onClick={onHide}
              onError={onError}
            />
          </Modal.Body>
        </StyledModal>
      </EscapeBoundary>
    </>
  );
};

EnlargedImage.propTypes = {
  show: PropTypes.bool, // open; also needs an image, given now or before
  source: PropTypes.string, // the image; null keeps the last one shown
  alt: PropTypes.string,
  onHide: PropTypes.func.isRequired,
  onError: PropTypes.func, // the image failed to load
};

export default EnlargedImage;
