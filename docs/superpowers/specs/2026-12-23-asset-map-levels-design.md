# Discover Assets: the map, one level at a time

Status: approved in conversation, 2026-12-23. Replaces the overview canvas of
`2026-12-07-discover-assets-map-design.md` (the clusters that open in place).

## Intent

The overview was "almost unreadable": boxes in boxes, unnamed squares, red
everywhere, "(no schema)" as a level, and a zoom that only magnified. The
canvas is the page's main component, so it has to say *what is here and what
flows where* at any size, without losing an asset or a link.

Measured on the dev stack: 1,485 of 1,513 assets red in one workspace; a
600-view schema opened into hundreds of unnamed bars; 223,607 assets took
about 16 s to answer; the filters sat below the canvas they control.

## Goals

- Every card on the canvas has a readable name, whatever the zoom.
- One level at a time: sources → schemas → assets → columns (today's close-up).
- Lineage is never silently cut: what is linked outside the level stands at its edge.
- Every asset is reachable: on a card, or in the list beside the canvas.
- The canvas fills the page; filters above it; the list is a slim panel.
- The 223k workspace answers in about a second or two.

## Non-goals / anti-goals

- No new library: React Flow and ELK are already in the app.
- No change to Raw or Governed, nor to what the close-up canvas draws.
- Not a view of two opened sources in full side by side.
- Never a hidden cap: what has no card is counted, and listed.

## Approaches

1. **One level at a time (picked).** Readable at any size; one place in full at a time.
2. One canvas, better labels: smaller change, crowds again as things open.

## Design

**Levels.** `at` (in the address, so Back works) names the place: nothing (all
sources), `s:<sourceId>`, `g:<sourceId>/<schema>`. A level with one choice is
skipped ("(no schema)" is never a level of its own when it is the only one). A
place holding 40 assets or fewer shows the assets themselves at once.

**Cards.** One size. Name, what it is, counts; findings are a small number,
never a fill. At most 60 cards; above that, the 40 most connected (a hub with
its neighbours, so lineage stays whole) and one card for the rest, which opens
the list. An asset card says how many assets feed it and it feeds, over all
its lineage. Picking an asset from the list gives it and its neighbours cards.

**Lineage.** Left to right (ELK layered), an arrow per pair, with the count
between groups. Places outside the level that it is linked to are dashed cards
at the left or right edge; more than 12 are summed in one. Clicking a card
lights everything upstream and downstream of it on the canvas. What has no
lineage is a grid under the flow, under its own heading.

**Zoom.** Names keep their size on screen; zoomed out, a card shows its name
only. Zooming into a card opens it, zooming out past the whole level goes back
up, and the path at the top does the same.

**Layout of the page.** Slim tabs, one filter row, the path row with its few
controls, then canvas and list filling the rest of the window.

**API.** `POST explore/overview` takes `at` and `pick` instead of `expand` and
`connectedOnly`, and answers one level. The map is its only client.

## Left to the builder

Card size, zoom thresholds, how the counts are joined, wording.
