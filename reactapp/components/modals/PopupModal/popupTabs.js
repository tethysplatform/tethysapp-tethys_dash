/**
 * A popup layout's tabs.
 *
 * Saved flat: `popupConfig.gridItems` holds every tab's items, each naming its
 * tab in `tabId`, and `popupConfig.tabs` lists the tabs, `[{id, name}]`. The
 * server and the import rules walk that one list, so none of them has to know
 * about tabs. A layout with one tab has neither key.
 */
import { POPUP_TAB_ID } from "components/map/viewGroup";

const defaultTab = { id: POPUP_TAB_ID, name: "Tab 1" };

/**
 * The layout's tabs with their items, `[{id, name, gridItems}]`, always at
 * least one. An item whose tab is not listed goes on the first, so none is
 * ever out of sight.
 */
export function readPopupTabs(popupConfig) {
  const saved = popupConfig?.tabs;
  const tabs = (
    Array.isArray(saved) && saved.length > 0 ? saved : [defaultTab]
  ).map(({ id, name }) => ({ id, name, gridItems: [] }));

  for (const { tabId, ...gridItem } of popupConfig?.gridItems ?? []) {
    const tab = tabs.find(({ id }) => id === tabId) ?? tabs[0];
    tab.gridItems.push(gridItem);
  }
  return tabs;
}

/** The layout as saved: `{gridItems, tabs}`, `tabs` undefined for one tab. */
export function writePopupTabs(tabs) {
  if (tabs.length === 1) {
    return { gridItems: tabs[0].gridItems, tabs: undefined };
  }
  return {
    gridItems: tabs.flatMap(({ id, gridItems }) =>
      gridItems.map((gridItem) => ({ ...gridItem, tabId: id })),
    ),
    tabs: tabs.map(({ id, name }) => ({ id, name })),
  };
}

/** "Tab N", with the first N past the number of tabs that no tab has. */
export function newTabName(tabs) {
  const names = new Set(tabs.map(({ name }) => name));
  let number = tabs.length + 1;
  while (names.has(`Tab ${number}`)) number += 1;
  return `Tab ${number}`;
}

/** The highest numeric `i` among grid items, 0 for none. */
export function maxGridItemI(gridItems) {
  return gridItems.reduce((max, { i }) => {
    const parsed = parseInt(i, 10);
    return Number.isFinite(parsed) && parsed > max ? parsed : max;
  }, 0);
}

/**
 * Move the item at `index` of one tab to the bottom of another. It keeps its
 * uuid, which its stored secrets are found by, and takes an `i` no item has.
 */
export function moveGridItem(tabs, fromId, index, toId) {
  const moved = tabs.find(({ id }) => id === fromId).gridItems[index];
  const i = `${maxGridItemI(tabs.flatMap(({ gridItems }) => gridItems)) + 1}`;
  return tabs.map((tab) => {
    if (tab.id === fromId) {
      return {
        ...tab,
        gridItems: tab.gridItems.filter((gridItem) => gridItem !== moved),
      };
    }
    if (tab.id === toId) {
      const y = Math.max(0, ...tab.gridItems.map((item) => item.y + item.h));
      return { ...tab, gridItems: [...tab.gridItems, { ...moved, i, y }] };
    }
    return tab;
  });
}
