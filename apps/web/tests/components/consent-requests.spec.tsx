import * as React from "react";
import { expect, test } from "@playwright/experimental-ct-react";
import { ConsentRequestListHarness } from "./fixtures/data-product-pages-harness";
import { ALICE, consent, NOW, TEAM } from "./fixtures/data-products";

const request = {
  dataProductId: "dp-1",
  dataProductName: "Regional deal value",
  dataProductSlug: "regional_deal_value",
  owningGroup: TEAM,
  assetId: "asset-deals",
  inputName: "shop.crm.deals",
  consent: {
    ...consent("approved", "owner_decision"),
    canDecide: true,
    decidedBy: { ref: "user:olga", name: "Olga" },
    decidedAt: NOW,
    expiresAt: "2027-06-17T23:59:59.000Z",
    approvedColumns: ["amount_eur", "deal_id", "region"],
    change: {
      reason: "new_columns",
      columns: ["amount_eur", "deal_id", "region", "trip"],
      requestedBy: ALICE,
      requestedAt: NOW,
      note: null,
      refused: false,
      refusedNote: null,
    },
  },
  usage: {
    purpose: "Deal value per region for the weekly revenue review",
    owner: ALICE,
    readerGroups: [{ id: "grp-sales", name: "Sales", expiresAt: null }],
    columns: [
      { name: "amount_eur", access: "clear", mask: null },
      { name: "trip", access: "clear", mask: null },
    ],
    rows: "all",
  },
};

test("asking again names only the columns not approved yet", async ({
  mount,
}) => {
  const page = await mount(
    <ConsentRequestListHarness requests={[request as never]} />,
  );
  const change = page.getByTestId("dp-consent-change");
  await expect(change).toContainText("also uses trip.");
  await expect(change).not.toContainText("deal_id");
  await expect(
    page.getByRole("button", { name: "Reject change" }),
  ).toBeVisible();
});

test("says that reader groups added later get the columns masked as now", async ({
  mount,
}) => {
  const page = await mount(
    <ConsentRequestListHarness requests={[request as never]} />,
  );
  await expect(page.getByTestId("dp-consent-readers-note")).toContainText(
    "masked as now, never more",
  );
});
