import { useContext, memo } from "react";
import { TabContext, EditingContext } from "components/contexts/Contexts";
import DashboardLayout from "./DashboardLayout";
import EditableTabs from "./EditableTabs";

const DashboardTabs = () => {
  const { isEditing } = useContext(EditingContext);
  const {
    tabs,
    addTab,
    setActiveTabId,
    activeTabId,
    updateTab,
    deleteTab,
    reorderTabs,
  } = useContext(TabContext);

  return (
    <EditableTabs
      className="dashboard-tabs"
      tabs={tabs}
      activeTabId={activeTabId}
      isEditing={isEditing}
      onSelect={setActiveTabId}
      onAdd={addTab}
      onRename={(tabId, name) => updateTab(tabId, { name })}
      onDelete={deleteTab}
      onReorder={reorderTabs}
      renderPanel={(tab) => (
        <DashboardLayout
          tabId={tab.id}
          gridItems={tab.gridItems}
          shouldLoad={tab.id === activeTabId}
        />
      )}
    />
  );
};
export default memo(DashboardTabs);
