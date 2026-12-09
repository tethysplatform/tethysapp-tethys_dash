import PropTypes from "prop-types";
import { useState } from "react";
import styled, { createGlobalStyle } from "styled-components";
import Modal from "react-bootstrap/Modal";

// An image item's "Click to Enlarge" setting (`enlargeOnClick` in the item's
// metadata) opens the clicked image in this modal, in front of the dashboard.
// The image is fitted inside most of the window, keeping its aspect ratio,
// and is never drawn larger than its natural size.

export const ENLARGEABLE_VIZ_TYPES = [
  "image",
  "imageSequence",
  "imageCollection",
];

const StyledModal = styled(Modal)`
  .modal-dialog {
    max-width: 95vw;
    min-width: min(20rem, 95vw);
    width: fit-content;
  }

  .modal-body {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 0.5rem;
  }
`;

const StyledImg = styled.img`
  max-width: 90vw;
  max-height: 85vh;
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

// Props that make a click on an image open the enlarged view, under a zoom-in
// cursor.
export function enlargeProps(onEnlarge) {
  return {
    "data-enlargeable": "true",
    onClick: onEnlarge,
  };
}

const EnlargedImage = ({ show, source, alt, onHide }) => {
  // The last image given, kept while the modal fades out after closing, and
  // while a sequence's next frame loads.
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

  return (
    <>
      <EnlargeableCursor />
      <EscapeBoundary onKeyDown={onKeyDown}>
        <StyledModal
          show={show && !!shown.source}
          onHide={onHide}
          centered
          aria-label="Enlarged image"
        >
          <Modal.Header closeButton />
          <Modal.Body>
            <StyledImg src={shown.source} alt={shown.alt} onClick={onHide} />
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
};

export default EnlargedImage;
