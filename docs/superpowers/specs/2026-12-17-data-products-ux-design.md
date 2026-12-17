# Data Products: one place for a product and its ports

Date: 2026-12-17. Status: approved in conversation. Branch: `feat/data-products`.

## Why

Data Products work, but they do not feel like the rest of the app. The list opens
with charts instead of products, creation uses a drawer nothing else uses, the
overview says little, and a port is managed in three places that look different
(product page, asset page, SQL workbench). People should find, build and share a
product without knowing that a port is also an asset.

## Goals

- The list is about the products, with their usage on the card and in the sort.
- Creating and editing is a full page with the same stepper as a new source.
- After the name and description, people get suggested tables and products, each
  with the reason. This works without AI.
- The canvas shows possible links and asks before adding them, wherever it is used.
- One page for a product and its ports. One place for access: the product.

## Non-goals

- No change to what a product or port is, to masks, consent, versions or health.
- No removal of backing assets. Ports stay governed assets in Discover Assets.
- No revoking of access people already hold.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **1. A port lives inside the product (chosen)** | One page and one place for access. A port has no separate asset page any more |
| 2. Two pages with the same layout | Less change, but people still learn which page does what |

Approach 1 was recommended and approved, because most of the confusion comes from
having two homes for one thing.

## Design

### Product page

- Tabs: Overview, Output ports, Access, Activity, Versions.
- Overview opens with a canvas: input ports, the product, output ports. Clicking a
  port opens it. Purpose, ownership and AI context follow below.
- Output ports: one port is selected at a time, kept in the URL (`?tab=ports&port=<name>`).
  Sub-tabs as in Query data: Data, Overview, Definition, Governance, Connections.
  They have no access controls of their own.
- Input ports and their consent are shown on the canvas side of Overview and in
  each port's Governance, not as a tab of their own.
- Opening a port's asset page goes to the product with that port selected. The
  asset's sub-tab is kept where there is one. Discover Assets still lists ports.

### Access

- Given and requested on the product only. Connecting a tool is product-scoped.
- Groups that hold access to a single port from before are listed on the Access tab,
  marked with the port, and can be removed there. Their access stays valid.

### Activity

- Events of the product and all its ports, with a filter by port.

### Create and edit

- Full page, vertical stepper on the right, horizontal on small screens.
- Steps: Basics, Suggested data, Design, Access, Review.
- "Publish from SQL" uses the same page with the SQL already filled in. Adding a
  port to a product uses the steps that apply to a port.
- People without a publishing team propose, as today.

### Suggested data

- Candidates come from hybrid asset search on the name and description. It falls
  back to word matching when embeddings are off.
- Candidates are joined by what is connected to the ones already picked: foreign
  keys, lineage, matching key columns.
- Each suggestion carries its reasons. The ranking is a pure, tested function.
- With an AI provider set up, AI may reorder and explain that list. It never adds
  something the person cannot see. Without it nothing is missing from the flow.

### Canvas links

- Possible links between placed tables are drawn dashed, with a prompt:
  "These tables look connected. Link them?"
- Yes adds them. No keeps a badge with the count, which opens the list again.
- Dismissed links are stored with the canvas, so they are not asked again.
- Built into the shared canvas, so the SQL workbench gets it too.

### List

- No health or usage charts above the list.
- Cards show reads in the last 30 days, readers and a small trend.
- Sort by most used, rising, newest or name. The table view has the same columns.

## Constraints

- Reuse: `stepper-nav`, `WorkbenchObjectShell`, the asset tab's content,
  `ExploreWorkspace` or its table cards, `findLinks`, `searchAssets`.
- Flat 4px frames, no offset shadows, toolbar rows like the assets filter bar.
- All text in `en.json` and `de.json`. A `changelog.d/` fragment. Docs updated.
- Never name columns or tables the person cannot see in a suggestion or link.

## Left to the builder

- Component and file boundaries, the exact score weights, and the wording.

## Order

1. Product page and access. 2. Create and edit. 3. Canvas links. 4. List.
