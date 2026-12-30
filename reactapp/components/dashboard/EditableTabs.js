import { useState } from "react";
import PropTypes from "prop-types";
import Tab from "react-bootstrap/Tab";
import Tabs from "react-bootstrap/Tabs";
import { BsX } from "react-icons/bs";
import styled, { css } from "styled-components";
import { confirm } from "components/inputs/DeleteConfirmation";

const EditableTabTitle = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
  width: 100%;
  height: 100%;
  justify-content: center;
  opacity: ${(props) => (props.$isDragging ? 0.5 : 1)};
  background-color: ${(props) =>
    props.$isDropTarget ? "rgba(0, 123, 255, 0.1)" : "transparent"};
  border-radius: 4px;
  transition: background-color 0.2s ease;
`;

const TabTitleInput = styled.input`
  background: none;
  border: none;
  color: inherit;
  font: inherit;
  padding: 0;
  margin: 0;
  min-width: 0;
  max-width: none;
  text-align: center;
  flex: 1;

  &:focus {
    outline: 1px solid #007bff;
    outline-offset: 1px;
    border-radius: 2px;
  }
`;

const TabTitleText = styled.span`
  cursor: ${(props) => (props.$isActive ? "pointer" : "default")};
  display: block;
  min-width: 0;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  flex: 1;

  &:hover {
    background-color: ${(props) =>
      props.$isActive ? "rgba(0, 123, 255, 0.1)" : "transparent"};
    border-radius: 2px;
  }
`;

const DeleteButton = styled.button`
  background: none;
  border: none;
  color: #dc3545;
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
  border-radius: 2px;

  &:hover {
    background-color: rgba(220, 53, 69, 0.1);
  }
`;

const StyledTabs = styled(Tabs)`
  display: ${(props) => (props.$shouldHideTabBar ? "none" : "flex")};

  .nav-item {
    flex: 1;
    min-width: 0;
  }

  .nav-link {
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    width: 100%;
    min-width: 0;
    min-height: var(--ts-tab-bar-height);
    max-height: var(--ts-tab-bar-height);
    overflow: hidden;
    background-color: #e3f2fd;
    border: 1px solid #d0d0d0;
    color: #333;

    &:hover {
      background-color: #bbdefb;
    }

    &.active {
      background-color: white;
      border-right: 1px solid #999;
      border-left: 1px solid #999;
      color: #333;
    }
  }
`;

/**
 * For a parent that is a flex column of fixed height: the open tab's panel
 * takes the height the tab bar leaves.
 */
export const fillWithOpenTab = css`
  > .nav {
    flex: 0 0 auto;
  }

  > .tab-content {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  > .tab-content > .tab-pane.active {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
`;

/**
 * Tabs that, while editing, can be added, renamed, reordered and deleted. The
 * dashboard's own, and a map popup's. Every tab stays mounted.
 */
const EditableTabs = ({
  tabs,
  activeTabId,
  isEditing,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  onReorder,
  renderPanel,
  className,
}) => {
  const [editingTabId, setEditingTabId] = useState(null);
  const [draggedTabId, setDraggedTabId] = useState(null);
  const [dragOverTabId, setDragOverTabId] = useState(null);

  const handleTabSelect = (selectedTabId) => {
    if (selectedTabId === "add-tab") {
      onAdd();
    } else {
      // A tab's key comes back as text, whatever its id was.
      onSelect(tabs.find((tab) => String(tab.id) === selectedTabId).id);
    }
  };

  const handleTabNameClick = (tabId) => {
    if (isEditing && tabId === activeTabId) {
      setEditingTabId(tabId);
    }
  };

  const handleTabNameChange = (tabId, newName) => {
    if (newName.trim()) {
      onRename(tabId, newName.trim());
    }
    setEditingTabId(null);
  };

  const handleTabNameKeyDown = (e, tabId) => {
    if (e.key === "Enter") {
      handleTabNameChange(tabId, e.target.value);
    } else if (e.key === "Escape") {
      // Kept from a dialog the tabs are in, which would close on it.
      e.stopPropagation();
      setEditingTabId(null);
    }
  };

  const handleDeleteTab = async (e, tabId, tabName) => {
    e.stopPropagation();
    if (
      await confirm(`Are you sure you want to delete the tab "${tabName}"?`)
    ) {
      onDelete(tabId);
    }
  };

  const handleDragStart = (e, tabId) => {
    setDraggedTabId(tabId);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e, tabId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (draggedTabId && draggedTabId !== tabId) {
      setDragOverTabId(tabId);
    }
  };

  const handleDragLeave = (e) => {
    // Only clear drag over if we're leaving the tab entirely
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setDragOverTabId(null);
    }
  };

  const handleDrop = (e, targetTabId) => {
    e.preventDefault();
    if (draggedTabId && draggedTabId !== targetTabId) {
      // Find the indices of the dragged and target tabs
      const draggedIndex = tabs.findIndex((tab) => tab.id === draggedTabId);
      const targetIndex = tabs.findIndex((tab) => tab.id === targetTabId);

      // Create a new array with reordered tabs
      const newTabs = [...tabs];
      const [draggedTab] = newTabs.splice(draggedIndex, 1);
      newTabs.splice(targetIndex, 0, draggedTab);

      onReorder(newTabs);
    }
    setDraggedTabId(null);
    setDragOverTabId(null);
  };

  const handleDragEnd = () => {
    setDraggedTabId(null);
    setDragOverTabId(null);
  };

  const renderTabTitle = (tab) => {
    if (!isEditing) {
      return <TabTitleText title={tab.name}>{tab.name}</TabTitleText>;
    }

    const isDragging = draggedTabId === tab.id;
    const isDropTarget = dragOverTabId === tab.id && draggedTabId !== tab.id;

    return (
      <EditableTabTitle
        // Not while its name is edited, when a drag selects the text.
        draggable={editingTabId !== tab.id}
        $isDragging={isDragging}
        $isDropTarget={isDropTarget}
        title={tab.name}
        onDragStart={(e) => handleDragStart(e, tab.id)}
        onDragOver={(e) => handleDragOver(e, tab.id)}
        onDragLeave={handleDragLeave}
        onDrop={(e) => handleDrop(e, tab.id)}
        onDragEnd={handleDragEnd}
      >
        {editingTabId === tab.id ? (
          <TabTitleInput
            aria-label={`name-input-${tab.id}`}
            defaultValue={tab.name}
            autoFocus
            onBlur={(e) => handleTabNameChange(tab.id, e.target.value)}
            onKeyDown={(e) => handleTabNameKeyDown(e, tab.id)}
            onClick={(e) => e.stopPropagation()}
            onDragStart={(e) => e.stopPropagation()}
          />
        ) : (
          <TabTitleText
            $isActive={tab.id === activeTabId}
            aria-label={`tab-title-${tab.id}`}
            onClick={() => handleTabNameClick(tab.id)}
          >
            {tab.name}
          </TabTitleText>
        )}

        {isEditing && tabs.length > 1 && (
          <DeleteButton onClick={(e) => handleDeleteTab(e, tab.id, tab.name)}>
            <BsX size={16} />
          </DeleteButton>
        )}
      </EditableTabTitle>
    );
  };

  // Hide the tab bar when there is only one tab; tabs are only meaningful when
  // there is more than one.
  const shouldHideTabBar = tabs.length === 1;

  return (
    <StyledTabs
      className={className}
      activeKey={activeTabId}
      onSelect={handleTabSelect}
      $shouldHideTabBar={shouldHideTabBar}
    >
      {tabs.map((tab) => (
        <Tab eventKey={tab.id} title={renderTabTitle(tab)} key={tab.id}>
          {renderPanel(tab)}
        </Tab>
      ))}
      {isEditing && <Tab eventKey="add-tab" title="+" aria-label="add-tab" />}
    </StyledTabs>
  );
};

const tabIdPropType = PropTypes.oneOfType([PropTypes.string, PropTypes.number]);

EditableTabs.propTypes = {
  tabs: PropTypes.arrayOf(
    PropTypes.shape({ id: tabIdPropType.isRequired, name: PropTypes.string }),
  ).isRequired,
  activeTabId: tabIdPropType,
  isEditing: PropTypes.bool,
  onSelect: PropTypes.func.isRequired,
  // Called only while editing.
  onAdd: PropTypes.func,
  onRename: PropTypes.func,
  onDelete: PropTypes.func,
  onReorder: PropTypes.func,
  renderPanel: PropTypes.func.isRequired,
  className: PropTypes.string,
};

export default EditableTabs;
