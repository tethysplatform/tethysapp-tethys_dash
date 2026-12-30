import {
  maxGridItemI,
  moveGridItem,
  newTabName,
  readPopupTabs,
  writePopupTabs,
} from "components/modals/PopupModal/popupTabs";

const item = (uuid, overrides = {}) => ({
  uuid,
  i: "1",
  x: 0,
  y: 0,
  w: 20,
  h: 20,
  ...overrides,
});
const savedTabs = [
  { id: "a", name: "Plot" },
  { id: "b", name: "Images" },
];

describe("readPopupTabs", () => {
  test.each([
    ["no popup", null],
    ["no items", { gridItems: null }],
    ["an empty tab list", { gridItems: [], tabs: [] }],
    ["a tab list that is not one", { gridItems: [], tabs: "a" }],
  ])("%s is one empty tab", (_, popupConfig) => {
    expect(readPopupTabs(popupConfig)).toEqual([
      { id: "popup", name: "Tab 1", gridItems: [] },
    ]);
  });

  test("a layout saved without tabs is one tab holding every item", () => {
    const gridItems = [item("1"), item("2")];
    expect(readPopupTabs({ gridItems })[0].gridItems).toEqual(gridItems);
  });

  test("an item naming no listed tab goes on the first", () => {
    const tabs = readPopupTabs({
      tabs: savedTabs,
      gridItems: [
        item("unnamed"),
        item("gone", { tabId: "deleted" }),
        item("named", { tabId: "b" }),
      ],
    });

    expect(tabs).toEqual([
      { ...savedTabs[0], gridItems: [item("unnamed"), item("gone")] },
      { ...savedTabs[1], gridItems: [item("named")] },
    ]);
  });
});

test("several tabs are saved as one list and read back as they were", () => {
  const tabs = [
    { ...savedTabs[0], gridItems: [item("1")] },
    { ...savedTabs[1], gridItems: [] },
  ];

  const saved = writePopupTabs(tabs);

  expect(saved).toEqual({
    tabs: savedTabs,
    gridItems: [item("1", { tabId: "a" })],
  });
  expect(readPopupTabs(saved)).toEqual(tabs);
});

test("one tab is saved as a layout without tabs", () => {
  expect(writePopupTabs([{ ...savedTabs[1], gridItems: [item("1")] }])).toEqual(
    { gridItems: [item("1")], tabs: undefined },
  );
});

test.each([
  [["Tab 1"], "Tab 2"],
  [["Tab 1", "Tab 3"], "Tab 4"],
  [["Plot"], "Tab 2"],
])("after %j a new tab is named %s", (names, expected) => {
  expect(newTabName(names.map((name) => ({ name })))).toBe(expected);
});

test("maxGridItemI skips an i that is not a number", () => {
  expect(maxGridItemI([{ i: "2" }, { i: "probe" }, { i: "1" }])).toBe(2);
  expect(maxGridItemI([])).toBe(0);
});

test("a moved item goes below its new tab's items, under an i of its own", () => {
  const tabs = [
    { id: "a", gridItems: [item("stays"), item("moves", { i: "2", x: 30 })] },
    { id: "b", gridItems: [item("there", { i: "3", y: 5 })] },
    { id: "c", gridItems: [] },
  ];

  expect(moveGridItem(tabs, "a", 1, "b")).toEqual([
    { id: "a", gridItems: [item("stays")] },
    {
      id: "b",
      gridItems: [
        item("there", { i: "3", y: 5 }),
        item("moves", { i: "4", x: 30, y: 25 }),
      ],
    },
    { id: "c", gridItems: [] },
  ]);
  expect(moveGridItem(tabs, "a", 0, "c")[2].gridItems[0].y).toBe(0);
});
