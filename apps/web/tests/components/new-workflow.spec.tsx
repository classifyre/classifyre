import { expect, test } from "@playwright/experimental-ct-react";
import { CATALOG } from "./fixtures/data-products";
import {
  NewWorkflowHarness,
  TableAssistantHarness,
  WorkflowTablesHarness,
} from "./fixtures/new-workflow-harness";
import { mockStorage } from "./fixtures/storage-api";

test.use({ viewport: { width: 1360, height: 1000 } });

type Saved = {
  name: string;
  inputs: unknown[];
  outputs: { name: string; design?: { tables: unknown[] } }[];
  cells: { id: string; source: string }[];
};

test("a workflow starts with the code of its canvas", async ({
  mount,
  page,
}) => {
  await mockStorage(page, { localWorkflows: true, sources: [] });
  const stored = {
    id: "w-1",
    name: "Revenue",
    revision: 1,
    cells: [{ id: "main", type: "code", source: "" }],
    inputs: [],
    outputs: [],
    packages: [],
    variables: {},
    secretNames: [],
    results: [],
    dataProducts: [],
    scheduleEnabled: false,
  };
  let saved: Saved | null = null;
  await page.route(/\/api\/.*(data-query\/catalog|workflows)/, (route) => {
    const request = route.request();
    if (request.method() === "PATCH" || request.method() === "PUT") {
      saved = request.postDataJSON() as Saved;
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        request.url().includes("catalog")
          ? CATALOG
          : request.url().endsWith("/workflow-engines")
            ? []
            : stored,
      ),
    });
  });
  const component = await mount(<NewWorkflowHarness />);
  const create = component.getByTestId("workflow-create");
  await expect(create).toBeDisabled();
  await component.getByLabel(/^Name/).first().fill("Revenue");

  await component.getByTestId("workflow-add-output").click();
  await component.getByTestId("workflow-output-name").fill("big_orders");
  await component.getByTestId("add-table-shop.public.orders").click();
  await expect(component.getByTestId("workflow-canvas-code")).toContainText(
    "FROM orders",
  );
  await expect(component.getByTestId("workflow-input-name")).toHaveValue(
    "orders",
  );
  // It is on the canvas: that is where it is taken off.
  await expect(component.getByTestId("workflow-input")).toContainText(
    "On the canvas",
  );
  // Enter on the canvas must not create the workflow.
  await component.getByTestId("workflow-output-name").press("Enter");
  expect(saved).toBeNull();

  await create.click();
  await expect.poll(() => saved).not.toBeNull();
  expect(saved!.inputs).toEqual([{ name: "orders", assetId: "a-orders" }]);
  expect(saved!.outputs[0]?.design?.tables).toHaveLength(1);
  expect(saved!.cells).toHaveLength(1);
  expect(saved!.cells[0]?.source).toContain('ctx.write("big_orders"');
});

test("only a name is needed", async ({ mount, page }) => {
  await mockStorage(page);
  const component = await mount(<NewWorkflowHarness />);
  await component.getByLabel(/^Name/).first().fill("Clean up");
  await expect(component.getByTestId("workflow-create")).toBeEnabled();
});

test("the canvas leaves code alone that somebody wrote", async ({ mount }) => {
  const component = await mount(
    <WorkflowTablesHarness
      start={{
        inputs: [],
        outputs: [{ name: "totals" }],
        cells: [{ id: "main", type: "code", source: "" }],
        engineSourceId: null,
      }}
    />,
  );
  const cell = component.getByLabel("cell");
  await component.getByTestId("add-table-shop.public.orders").click();
  await expect(cell).toHaveValue(/FROM orders/);
  await component.getByTestId("workflow-input-name").fill("purchases");
  await expect(cell).toHaveValue(/FROM purchases/);

  await cell.fill('ctx.write("totals", mine)');
  await expect(component.getByTestId("workflow-canvas-state")).toContainText(
    "your own code",
  );
  await component.getByTestId("workflow-output-name").fill("sums");
  await expect(cell).toHaveValue('ctx.write("totals", mine)');
  await component.getByTestId("workflow-output-name").fill("totals");
  await component.getByTestId("workflow-canvas-replace").click();
  await expect(cell).toHaveValue(/FROM purchases/);
  await expect(component.getByTestId("workflow-canvas-replace")).toHaveCount(0);
});

test("the chat draws the table, names it and sets its columns", async ({
  mount,
}) => {
  const component = await mount(<TableAssistantHarness />);
  await component.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(component.getByTestId("output")).toContainText(
    "The number of the order",
  );
  await expect(component.getByTestId("output")).toContainText(
    '"name":"order_numbers"',
  );
  await expect(component.getByTestId("sql")).toContainText("order_id");

  const before = await component.getByTestId("output").textContent();
  await component.getByRole("button", { name: "Apply unknown" }).click();
  await expect(component.getByTestId("error")).not.toBeEmpty();
  await expect(component.getByTestId("output")).toHaveText(before!);
});

test("the chat can start the first table", async ({ mount }) => {
  const component = await mount(
    <WorkflowTablesHarness
      start={{
        inputs: [],
        outputs: [],
        cells: [{ id: "main", type: "code", source: "" }],
        engineSourceId: null,
      }}
    />,
  );
  await component.getByTestId("workflow-ask-ai").click();
  await expect(component.getByTestId("workflow-output-name")).toHaveValue(
    "result",
  );
  await expect(
    component.getByTestId("embedded-assistant-overlay"),
  ).toBeVisible();
});
