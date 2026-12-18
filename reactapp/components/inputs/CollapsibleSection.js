import { useState } from "react";
import PropTypes from "prop-types";
import styled from "styled-components";

// A titled group of inputs that opens and closes from its header: the map's
// Map Extent, Map Controls, Map Drawing, Map Annotations and Map Selection
// sections in the visualization editor. Closed at first; its content is
// rendered only while it is open. The header is a button, so a section opens
// from the keyboard too and says whether it is open.

const Frame = styled.div`
  border: 1px solid #dedddd;
`;

const Header = styled.button`
  width: 100%;
  border: none;
  cursor: pointer;
  font-weight: bold;
  background: #f2f2f2;
  padding: 0.5rem 1rem;
  border-radius: 4px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  user-select: none;
`;

const Arrow = styled.span`
  font-size: 1.5rem;
  line-height: 1;
  user-select: none;
`;

const CollapsibleSection = ({ title, children }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Frame>
      <Header
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span>{title}</span>
        <Arrow aria-hidden="true">{isOpen ? "▾" : "▸"}</Arrow>
      </Header>
      {isOpen && children}
    </Frame>
  );
};

CollapsibleSection.propTypes = {
  /** The header's text, which is also the button's name. */
  title: PropTypes.string.isRequired,
  /** The section's content, rendered only while it is open. */
  children: PropTypes.node,
};

export default CollapsibleSection;
