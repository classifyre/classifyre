import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { CellListHarness } from "./fixtures/cell-list-harness";
import type { NotebookCell } from "@/lib/notebook-cells";

const scaffold = (): NotebookCell[] => [
  { id: "intro", type: "markdown", source: "# Custom connector" },
  { id: "imports", type: "code", source: "from classifyre import Asset, ctx" },
  {
    id: "test-connection",
    type: "code",
    source: "def test_connection():\n    return {}",
  },
  {
    id: "extract",
    type: "code",
    source: "def extract():\n    yield Asset(id='1')",
  },
];

test("a cell that carries a required function cannot be deleted", async ({
  mount,
}) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await expect(component.getByTestId("delete-cell-extract")).toBeDisabled();
  await expect(
    component.getByTestId("delete-cell-test-connection"),
  ).toBeDisabled();
});

test("ordinary cells stay deletable", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await expect(component.getByTestId("delete-cell-imports")).toBeEnabled();

  await component.getByTestId("delete-cell-imports").click();
  await expect(component.getByTestId("cell-ids")).toHaveText(
    "intro,test-connection,extract",
  );
});

test("code and markdown cells can be added", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);

  await component.getByTestId("notebook-add-code").click();
  await expect(component.getByTestId("cell-count")).toHaveText("5");

  await component.getByTestId("notebook-add-markdown").click();
  await expect(component.getByTestId("cell-count")).toHaveText("6");
});

test("a cell can be inserted directly below another", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("add-code-below-intro").click();
  const ids = (await component.getByTestId("cell-ids").textContent())!.split(
    ",",
  );
  expect(ids[0]).toBe("intro");
  expect(ids[1]).toMatch(/^cell-/);
});

test("a markdown cell can be inserted below any cell", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("add-markdown-below-test-connection").click();
  const ids = (await component.getByTestId("cell-ids").textContent())!.split(
    ",",
  );
  expect(ids[3]).toMatch(/^note-/);
});

test("cell controls are visible without hovering", async ({ mount }) => {
  // These are the only way to reorder or extend a notebook; a control found
  // only by hovering is a control most people never find.
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await expect(component.getByTestId("cell-toolbar-extract")).toBeVisible();
  await expect(component.getByTestId("move-up-extract")).toBeVisible();
  await expect(component.getByTestId("add-code-below-imports")).toBeVisible();
});

test("duplicating a cell copies it directly below", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("duplicate-imports").click();

  const ids = (await component.getByTestId("cell-ids").textContent())!.split(
    ",",
  );
  expect(ids).toHaveLength(5);
  expect(ids[1]).toBe("imports");
  expect(ids[2]).toMatch(/^cell-/);
});

test("cells can be reordered", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("move-up-imports").click();
  await expect(component.getByTestId("cell-ids")).toHaveText(
    "imports,intro,test-connection,extract",
  );
});

test("a markdown cell shows its position, so ordering is legible", async ({
  mount,
}) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await expect(component.getByTestId("cell-intro")).toContainText("[1]");
});

test("run is not offered before the source exists", async ({ mount }) => {
  // An execution names a revision of a stored notebook. Before there is one,
  // the control is absent rather than present and inert.
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await expect(component.getByTestId("run-cell-extract")).toHaveCount(0);
});

test("run is offered once the notebook can be executed", async ({ mount }) => {
  const component = await mount(
    <CellListHarness initialCells={scaffold()} runnable />,
  );
  await component.getByTestId("run-cell-extract").click();
  await expect(component.getByTestId("ran-cell")).toHaveText("extract");
});

// -- the keys people know from Jupyter and Databricks -------------------------

const ids = (component: {
  getByTestId: (id: string) => import("@playwright/test").Locator;
}) => component.getByTestId("cell-ids");

test("letters add, move and delete the selected cell, and undo brings it back", async ({
  mount,
  page,
}) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("cell-imports").focus();

  await page.keyboard.press("Alt+ArrowUp");
  await expect(ids(component)).toHaveText(
    "imports,intro,test-connection,extract",
  );
  // Moving keeps it selected, so the next key acts on the same cell.
  await page.keyboard.press("Alt+ArrowDown");
  await expect(ids(component)).toHaveText(
    "intro,imports,test-connection,extract",
  );

  // One D is a slip; two are meant.
  await page.keyboard.press("d");
  await expect(component.getByTestId("cell-count")).toHaveText("4");
  await page.keyboard.press("d");
  await expect(ids(component)).toHaveText("intro,test-connection,extract");
  await page.keyboard.press("z");
  await expect(ids(component)).toHaveText(
    "intro,imports,test-connection,extract",
  );

  await page.keyboard.press("a");
  await expect(ids(component)).toHaveText(
    /^intro,cell-[^,]+,imports,test-connection,extract$/,
  );
});

test("keys cannot take away a required function either", async ({
  mount,
  page,
}) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("cell-extract").focus();
  for (const key of ["d", "d", "m"]) await page.keyboard.press(key);
  await expect(component.getByTestId("cell-count")).toHaveText("4");
  await expect(component.getByTestId("run-cell-extract")).toHaveCount(0);
  await expect(component.getByTestId("toggle-code-extract")).toBeVisible();
});

test("Enter writes in the cell, letters are text there, Esc selects it again", async ({
  mount,
  page,
}) => {
  const component = await mount(
    <CellListHarness
      initialCells={[
        { id: "one", type: "code", source: "" },
        { id: "two", type: "code", source: "" },
      ]}
      runnable
    />,
  );
  await expect(component.locator(".monaco-editor").nth(1)).toBeVisible({
    timeout: 20_000,
  });
  await component.getByTestId("cell-one").focus();
  await page.keyboard.press("Enter");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest(".monaco-editor")),
      ),
    )
    .toBe(true);
  await page.keyboard.type("dd = 1", { delay: 40 });
  await expect(component.getByTestId("cell-sources")).toContainText(
    "one:dd = 1",
  );
  await expect(component.getByTestId("cell-count")).toHaveText("2");

  // Runs the cell it was pressed in, not the editor made last.
  // Monaco goes by the user agent, which the test's device may not share with
  // the machine it runs on.
  const mac = await page.evaluate(() => navigator.userAgent.includes("Mac"));
  await page.keyboard.press(mac ? "Meta+Enter" : "Control+Enter");
  await expect(component.getByTestId("ran-cell")).toHaveText("one");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(component.getByTestId("cell-one")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(component.getByTestId("cell-two")).toBeFocused();
  await page.keyboard.press("Shift+Enter");
  await expect(component.getByTestId("ran-cell")).toHaveText("two");
  // After the last cell there is a new one to go on in.
  await expect(component.getByTestId("cell-count")).toHaveText("3");
});

test("code can be folded away, which leaves its title", async ({ mount }) => {
  const component = await mount(<CellListHarness initialCells={scaffold()} />);
  await component.getByTestId("toggle-code-extract").click();
  await expect(component.getByTestId("toggle-code-extract")).toContainText(
    "def extract():",
  );
  await expect(
    component.getByTestId("cell-extract").locator(".monaco-editor"),
  ).toBeHidden();
});
