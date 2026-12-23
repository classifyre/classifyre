import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { SourceTypeSelector } from "@/components/source-type-selector";

test("each source card says whether it can be queried with SQL", async ({
  mount,
  page,
}) => {
  const component = await mount(<SourceTypeSelector onSelect={() => {}} />);

  for (const [type, queryable] of [
    ["POSTGRESQL", true],
    ["ORACLE", true],
    ["MONGODB", true],
    ["JIRA", false],
  ] as const) {
    const label = queryable ? "Query with SQL" : "Scan only";
    await expect(component.getByTestId(`source-query-${type}`)).toHaveAttribute(
      "data-queryable",
      String(queryable),
    );
    // Said to a screen reader as part of the card, not by colour alone.
    await expect(
      component.getByTestId(`source-type-${type}`),
    ).toHaveAccessibleName(new RegExp(label));
  }

  await component.getByTestId("source-query-JIRA").hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "cannot be queried with SQL yet",
  );
});

test("the catalogue can be searched for what can be queried", async ({
  mount,
}) => {
  const component = await mount(<SourceTypeSelector onSelect={() => {}} />);
  await component.getByRole("textbox").fill("scan only");
  await expect(component.getByTestId("source-type-JIRA")).toBeVisible();
  await expect(component.getByTestId("source-type-MONGODB")).toHaveCount(0);
  await component.getByRole("textbox").fill("query with sql");
  await expect(component.getByTestId("source-type-MONGODB")).toBeVisible();
  await expect(component.getByTestId("source-type-JIRA")).toHaveCount(0);
});

test("a card can still be picked by its mark", async ({ mount }) => {
  const picked: string[] = [];
  const component = await mount(
    <SourceTypeSelector onSelect={(type) => picked.push(type)} />,
  );
  await component.getByTestId("source-query-MONGODB").click();
  expect(picked).toEqual(["MONGODB"]);
});
