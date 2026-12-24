import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import type { WorkflowEngineDto } from "@workspace/api-client";
import { SourceForm } from "@/components/source-form";
import { SourceTypeSelector } from "@/components/source-type-selector";
import { RunsOn } from "@/components/workflows/runs-on";

const spark: WorkflowEngineDto = {
  id: "s1",
  name: "Analytics",
  type: "SPARK_CONNECT",
  address: "spark.company.com:443",
};

test("a workflow is put on Spark, and back", async ({ mount }) => {
  const chosen: (string | null)[] = [];
  const component = await mount(
    <RunsOn
      value={null}
      engines={[spark]}
      disabled={false}
      onChange={(id) => chosen.push(id)}
    />,
  );
  await expect(component.getByTestId("runs-on-classifyre")).toBeChecked();
  await component
    .getByRole("radio", { name: /Analytics.*spark\.company\.com/ })
    .click();
  await component.update(
    <RunsOn
      value="s1"
      engines={[spark]}
      disabled={false}
      onChange={(id) => chosen.push(id)}
    />,
  );
  await expect(component).toContainText("ctx.spark_read");
  await component.getByTestId("runs-on-classifyre").click();
  expect(chosen).toEqual(["s1", null]);
});

test("nothing to choose shows nothing, a source without access its name", async ({
  mount,
}) => {
  const props = { disabled: false, onChange: () => {} };
  const component = await mount(
    <div>
      <RunsOn value={null} engines={[]} {...props} />
    </div>,
  );
  await expect(component.getByTestId("workflow-runs-on")).toHaveCount(0);
  await component.update(
    <div>
      <RunsOn value="s2" name="Finance Spark" engines={[spark]} {...props} />
    </div>,
  );
  const own = component.getByRole("radio", { name: /Finance Spark/ });
  await expect(own).toBeChecked();
  await expect(component).toContainText("You have no access to it");
});

test("a Spark source is a connection only, and warns without TLS", async ({
  mount,
}) => {
  const component = await mount(
    <SourceForm
      sourceType="SPARK_CONNECT"
      mode="edit"
      defaultValues={{
        name: "Analytics",
        type: "SPARK_CONNECT",
        required: { address: "spark:15002", spark_version: "4.3.0" },
        optional: { connection: { use_tls: false } },
      }}
      onSubmit={() => {}}
    />,
  );
  await expect(component.getByTestId("spark-without-tls")).toBeVisible();
  await expect(component.getByText("Sampling")).toHaveCount(0);
  await expect(component.getByText("Run schedule")).toHaveCount(0);
});

test("the catalogue says that Spark runs code", async ({ mount }) => {
  const component = await mount(<SourceTypeSelector onSelect={() => {}} />);
  await expect(
    component.getByTestId("source-type-SPARK_CONNECT"),
  ).toHaveAccessibleName(/Runs code/);
});
