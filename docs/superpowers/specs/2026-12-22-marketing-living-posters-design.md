# Marketing site as living posters

Approved in conversation on 2026-12-22.

## Why

The site looks generic: animations restart into empty white boxes, every step carries two
paragraphs, four tags, a caption and a fake app window, the phone home page is about 31 screens,
and Mr. Fyre is not on it. A visitor should understand Classifyre in seconds and remember it.

## Goals

- One idea, one object, one or two sentences per section, in the poster language of the Data
  Products film thumbnails (flat colour, huge League Gothic, one strong object).
- Every animation explains itself, answers a tap, and is never blank: the server-rendered state is
  a finished picture.
- Phone first-class: touch targets of 44px or more, no sideways scroll, 3D loads after the text.
- EN and DE together. The long texts stay in the HTML, folded.

## Non-goals and anti-goals

- No new fonts or palette: League Gothic, Archivo Black, IBM Plex; accent green, black, white.
  Not the films' cream paper, and red only for something refused or broken.
- Not the Blender Mr. Fyre. His look is the ink drawings in `mascot/poses`.
- No price, speed or customer claims. Records are never labelled "sample".
- No hard offset shadows on frames.

## Approaches

1. **Mr. Fyre as live 3D drawn in ink**: can turn round, but the user finds the 3D model never looks right.
2. **The ink art cut into paper layers (chosen)**: the original drawing, with hat and head on their
   own layers that follow the cursor, line boil, and hard pose changes. Keeps his look.
3. **Static ink drawings**: no risk, no life.

Three.js is used where a real object turns (the tin). The hero uses CSS 3D on real text, so it is
readable before any script runs.

## Sections

| Section | Object | What a tap does |
| --- | --- | --- |
| Opening | One customer record in giant letters on green | Analyst: slabs cover name and most of the IBAN, email is hashed. Finance: slabs fly off. AI agent: slabs lift, then slam back, because it has the rights of the person who asked |
| Find | Wall of boxes | A light turns boxes with personal data green |
| Access | Keyhole | Choose a group, see what fits through |
| Data Product | The tin | Spin it, or pick a side, to read its label |
| Use | One plug | Power BI, Excel, SQL, AI |
| Proof | Receipt | Prints each read |

Product pages each get their own object; comparison pages use the sliced-name poster.

## Order

The opening and the tin are built first and shown in the browser. The rest follows once the user has judged them.

## Left to the builder

Exact timings, layer cuts, copy lengths, and how the old hero's details fold.

## Update after the first review (2026-12-22)

- The hero must fit one window (from 1000x700) and say at once that this is data governance on all levels. It is now three panels under one line: Find it (systems with flags), Govern it (the Data Product tin and Mr. Fyre), Use it safely (one table read through Power BI, SQL and an AI agent over MCP). Files: `poster/opening.tsx`, `poster/slab.tsx`; the single giant record is gone.
- Mr. Fyre is not cut into paper layers: a shader bends the original ink drawing (`poster/fyre-puppet.ts`).

## Stage 2 (2026-12-22): the rest of the home page and all product pages

Asked for: creative, but informative and useful, easy to understand, not pure marketing. So every section answers one question a visitor has, with something to try, and the long text is folded (`Fold`, native `<details>`, always in the HTML).

| Home section | Question | What you can do |
| --- | --- | --- |
| `copies-poster` | Why would I need it? | Gather six copies of one list back into one table |
| `source-wall` | Does it read my systems? | Search all connectors |
| `scan-poster` | What does it find? | Paste text; `lib/detect.ts` checks it in the browser and sends nothing |
| `mask-poster` | What do people still see? | Pick a mask, see what still works and who sees the value |
| `tin-poster` | How do people get data? | Turn the tin |
| `plug-poster` | With which tool? | Real steps and a line to copy |
| `receipt-poster` | Can I prove it? | Ask the read log. It names person, table, tool and time, never masks: the product does not log those |
| `start-poster` | Is it for me? | Every product and comparison page, named by situation |
| `run-poster` | How do I run it? | One command; also on every product page |

Topic pages open with their own object (`access-board`, `request-sorter`, `scrub-card`, `same-person`); comparisons open with "choose them if / choose us if" (`versus.tsx`). The Data Products page opens with the tin.

Copy: `content/posters.ts` and `posters-de.ts`. What the examples do must match docs.classifyre.com. Styles: `css/poster-sections.css`; a band's `data-tone="ink"` is the opposite of the page, so it turns light in dark mode.

## Stage 3 (2026-12-22): the home page, after the second review

Feedback: the paste box asks too much, masking was told again and again, the real features were missing, too many folds, "buzz words without a catching part". Wanted back from the old page: the chain from source to use, and the picture with sources left, Classifyre in the middle, tools right. Liked: the tin, "hyper realism mixed with animation and UI".

The table of home sections under stage 2 no longer holds. The home page is now: hero, `layer-poster` (the main features of the Product menu as slabs between sources and tools), `chain-poster` + `line-scene.ts` (one tin rides a production line through five stations, by itself or by click; contract and log run underneath), `tin-poster`, `agents-poster` + `switch-scene.ts` (the Read/Act switches of agents, outcomes from `apps/api/src/agents/agent-templates.ts`), `cases-poster` (Salesforce, CRM, incidents, links to the comparisons), `run-poster`, FAQ. Copy: `content/home.ts`, `home-de.ts`; styles: `css/poster-home.css`.

Rules learned: a section tells something no other section tells; it plays by itself and can be clicked, and never needs typing; steel objects carry flat UI.

## Stage 4: one line, three tables, a robot

Feedback: the line was too green and slow, always "Customers", the AI section unclear, the headaches abstract.

- The home page follows a chosen table (Orders, Support cases, Payroll) on a black line; the tin in the next section carries the same table.
- "AI does the chores" is a steel robot with a question card. Claude or ChatGPT over MCP act as the person who made the token; Read/Act switches belong only to agents built in Classifyre.
- The three headaches are one steel scene each. HowTo, FAQ and SoftwareApplication structured data.

## Stage 5: see the label, and a machine on every Product page

Feedback: what changes on the tin was hard to see; pipes in the background distracted; do the same for the Product pages.

- The camera moves close to the label while a station works and back for the ride. No pipes, posts or portals behind the line.
- Every Product page has one steel machine showing what that page is about, built on `poster/machine.ts` and `poster/demo-panel.tsx`: choices, scene, one sentence. It plays by itself, stops when clicked.
  Data Products `making`, data access `access`, automated governance `sorter` (robot), CRM `same`, Salesforce `scrub`, sources `drums`, incident response `rack`.
- Sources and Incident response use the band design. Sources has ItemList, Incident response HowTo structured data.
- The two diagrams on the automated governance page are copies in brand colours (`static/marketing/diagrams`); the blog keeps the originals.

## Stage 6: moving heroes, blog, showcase covers, /get, comparisons

Feedback: use the logos of sources; heroes should move without a click; blog, articles and cases look out of style; new pictures for the cases, also usable in the showcase workspaces; redesign `/get/` around copyable commands (Docker, then Kubernetes at scale, OpenShift on its own); redesign the comparisons with real logos.

- Tables on the line carry the logo of their source. Logos: `poster/brand-mark.tsx`, props of the scenes: `poster/props.ts`.
- Machines change by themselves after 1.5 s, then every 3.8 s, with a pause button. Off with reduced motion.
- `/get/`: `components/get/`, copy `content/get.ts` and `get-de.ts`. All commands are in `lib/deploy-commands.ts` and come from the deployment guides; change both together. No version is printed for a snapshot. Every snippet is in the static HTML.
- Comparisons: one gantry with five systems, `poster/gantry-scene.ts`, copy `content/gantry.ts`; then "choose them if / choose us if".
- Blog: `components/blog/`, copy `content/blog-pages.ts`, styles `css/poster-blog.css`. Articles keep their ink pictures.
- Showcase covers: `scripts/covers/scenes.ts`, one scene per workspace, EN and DE. Render from `apps/marketing`:
  `bun --tsconfig-override=./tsconfig.json scripts/covers/render.ts [slug…] [--stills] [--out folder]`.
  It writes `<slug>-<lang>.webp` (1280×720) and `<slug>-<lang>-loop.webp` (960×540, moving, under 2 MB, so it fits as a workspace picture). The site plays the loop on hover, on phones while the card is in the middle of the screen.

## Stage 7: support, security, legal notice

Brief: `/support/` is the page for business and C-level who want Classifyre to fit their company. No prices; a clear call to write to us. Same style for `/security/`. The legal notice names Austria, no city.

- `/support/`: `components/support/`, copy `content/support.ts`. A key is cut for the company (`poster/key-scene.ts`). The message is clicked together and opened in the reader's own mail program; nothing is sent or stored by the site. No promise about response times.
- `/security/`: `components/security/`, copy `content/security.ts`. A safe one can look into (`poster/safe-scene.ts`), six rules, two deadlines for people who leave, seven limits, how to check a release. Every sentence follows the documentation; change both together.
- `/impressum/`: `components/imprint/`. Styles of all three: `css/poster-help.css`.
