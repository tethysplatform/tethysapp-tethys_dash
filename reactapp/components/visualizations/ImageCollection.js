import PropTypes from "prop-types";
import styled from "styled-components";
import { memo, useState, useCallback, useEffect } from "react";
import EnlargedImage, {
  enlargeProps,
} from "components/visualizations/EnlargedImage";

const Container = styled.div`
  width: 100%;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
`;

const Title = styled.h5`
  text-align: center;
  margin: 8px 0;
  flex-shrink: 0;
`;

const Grid = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px;
  justify-content: center;
  align-items: flex-start;
  flex: 1;
`;

const ImageWrapper = styled.div`
  flex: ${({ $columns }) =>
    $columns ? `0 0 calc(${100 / $columns}% - 8px)` : "1 1 200px"};
  display: flex;
  justify-content: center;
  align-items: center;
`;

const StyledImg = styled.img`
  width: 100%;
  height: auto;
  object-fit: contain;
`;

const ErrorText = styled.div`
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100px;
  color: #888;
`;

const ImageCollection = ({
  urls,
  title,
  columns,
  imageError,
  visualizationRef,
  enlargeOnClick,
}) => {
  const [errorUrls, setErrorUrls] = useState(() => new Set());
  // The clicked image, by its position, so a repeated url opens the right alt.
  const [enlargedIndex, setEnlargedIndex] = useState(null);

  const enlargedUrl = enlargedIndex === null ? null : urls[enlargedIndex];
  const enlargedHasError = !!enlargedUrl && errorUrls.has(enlargedUrl);

  // Closed if the setting is turned off, as entering edit mode does, or the
  // image fails.
  useEffect(() => {
    if (!enlargeOnClick || enlargedHasError) setEnlargedIndex(null);
  }, [enlargeOnClick, enlargedHasError]);

  // Closed when the collection changes, since the position clicked may now
  // hold another image. Compared by content: a rerender can hand over an
  // equal list.
  const urlsKey = urls.join("\n");
  useEffect(() => {
    setEnlargedIndex(null);
  }, [urlsKey]);

  const onError = useCallback((url) => {
    setErrorUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }, []);

  return (
    <Container ref={visualizationRef}>
      {title && <Title>{title}</Title>}
      <Grid>
        {urls.map((url, index) => (
          <ImageWrapper key={url + index} $columns={columns}>
            {errorUrls.has(url) ? (
              <ErrorText>
                <h6>{imageError ?? "Failed to get image."}</h6>
              </ErrorText>
            ) : (
              <StyledImg
                src={url}
                alt={`image-${index}`}
                onError={() => onError(url)}
                {...(enlargeOnClick
                  ? enlargeProps(
                      () => setEnlargedIndex(index),
                      `image-${index}`,
                    )
                  : {})}
              />
            )}
          </ImageWrapper>
        ))}
      </Grid>
      {enlargeOnClick && (
        <EnlargedImage
          show={enlargedIndex !== null}
          source={enlargedUrl}
          alt={enlargedIndex === null ? undefined : `image-${enlargedIndex}`}
          onHide={() => setEnlargedIndex(null)}
        />
      )}
    </Container>
  );
};

ImageCollection.propTypes = {
  urls: PropTypes.arrayOf(PropTypes.string).isRequired,
  title: PropTypes.string,
  columns: PropTypes.number,
  imageError: PropTypes.string,
  enlargeOnClick: PropTypes.bool, // a click opens that image larger, in front
  visualizationRef: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.shape({ current: PropTypes.any }),
  ]),
};

export default memo(ImageCollection);
