import PropTypes from "prop-types";
import styled from "styled-components";
import { memo, useState, useEffect } from "react";
import EnlargedImage, {
  enlargeProps,
} from "components/visualizations/EnlargedImage";

// With a locked aspect ratio the image is fitted inside the tile rather than
// stretched to it, since the tile's shape drifts with the screen's. The img has
// no background, so the letterbox bars show the tile behind it.
const StyledImg = styled.img`
  height: 100%;
  width: 100%;
  ${(props) => props.$keepAspectRatio && "object-fit: contain;"}
`;

const StyledDiv = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
`;

const Image = ({
  source,
  alt,
  visualizationRef,
  imageError,
  keepAspectRatio,
  enlargeOnClick,
}) => {
  const [imageWarning, setImageWarning] = useState(false);
  const [enlarged, setEnlarged] = useState(false);

  useEffect(() => {
    setImageWarning(false);
  }, [source]);

  // Closed if the setting is turned off, as entering edit mode does.
  useEffect(() => {
    if (!enlargeOnClick) setEnlarged(false);
  }, [enlargeOnClick]);

  function onImageError() {
    setImageWarning(true);
    setEnlarged(false);
  }

  return (
    <>
      {imageWarning ? (
        <StyledDiv>
          <h2>{imageError ?? "Failed to get image."}</h2>
        </StyledDiv>
      ) : (
        <StyledImg
          src={source}
          alt={alt}
          onError={onImageError}
          ref={visualizationRef}
          $keepAspectRatio={keepAspectRatio}
          {...(enlargeOnClick
            ? enlargeProps(() => setEnlarged(true), alt)
            : {})}
        />
      )}
      {enlargeOnClick && (
        <EnlargedImage
          show={enlarged}
          source={source}
          alt={alt}
          onHide={() => setEnlarged(false)}
        />
      )}
    </>
  );
};

Image.propTypes = {
  source: PropTypes.string,
  alt: PropTypes.string,
  onError: PropTypes.func,
  imageError: PropTypes.string,
  keepAspectRatio: PropTypes.bool,
  enlargeOnClick: PropTypes.bool, // a click opens the image larger, in front
  visualizationRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
};

export default memo(Image);
