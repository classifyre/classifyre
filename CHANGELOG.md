# Changelog

All notable user-facing changes to Classifyre are documented here. Entries are
compiled at release time from per-PR fragments in `changelog.d/` (see
`changelog.d/README.md`). Commit messages and PR titles are never used as
release notes.

## [1.3.8] - 2027-01-01

### Added

- Added a compact Kubernetes Helm values profile (`helm/classifyre/values-compact.example.yaml`) and configurable Keycloak heap/GC reclamation settings for smaller clusters and resource-constrained environments.

### Changed

- The all-in-one Docker image now starts in compact mode on machines with 2 GB of RAM (down from a 4 GB minimum), shrinks container image sizes by 39% for all-in-one and 51% for the API image, and boots significantly faster on two-core hosts.

### Fixed

- Reduced idle database polling and connection pool contention in multi-workspace installations, reclaimed idle local embedding worker memory automatically, and eliminated redundant CLI startup overhead on scans and connection tests.

## [1.3.6] - 2026-12-31

### Added

- Webhook events and chat messages now name the person or agent who did something, instead of only saying "A person".
- Webhook events about incidents that open, reopen or resolve by themselves now say how severe the incident is and name the sources, workflows and Data Products known to be affected at that moment. Chat messages list every name in full; when there are too many, they end with how many more there are.

### Changed

- Webhook messages in Slack, Teams, Telegram and Discord are easier to read: the colour follows how a Data Product is doing, the reason comes first, and technical fields are left out.

### Fixed

- Approving a request for access to a Data Product now sends `data_product.access_granted` to webhooks. Before, only access given without a request did.
- What an agent did is now marked as done by an agent in webhook events, no longer as done by the person who owns it.
- Webhooks, incidents and agents now hear of an event within seconds even while long jobs, such as embeddings or an agent's run, take up all the workers. Before, an alert could wait for minutes.
- Events that happen together now reach a webhook in the order they happened.
- Resolving or reopening an incident by changing its status now sends `case.closed` or `case.reopened` to webhooks, not just `case.updated`, so a connected ticket system follows along.
- Webhook messages now name the source, detector, incident, watch or scan they are about, also when it was just deleted, and link to Data Products, agents and SQL connections. Messages about something deleted no longer link to a page that is gone.
- Webhooks that subscribe to an event type that no longer exists can be renamed and changed again.

### Security

- Webhooks no longer carry the raw error output of sources, workflows and AI providers, which may quote data. As with e-mails, the message says what failed and links to the details in the app.

## [1.3.5] - 2026-12-30

### Added

- An incident now shows what else is built on the things that fail: workflows and Data Products that are not listed yet, each with what it uses and a button to add it. Agents get the same list over MCP.

### Changed

- Two sources that fail within the same hour for different known reasons, such as a refused password and an unreachable system, now get an incident each.

### Fixed

- Asset and finding detail pages now show the record name in their heading instead of generic "Asset Details" and "Finding Details" labels.
- A Data Product that is built on several others turns healthy again as soon as all of them are. Before, it could stay degraded after the problem was gone, and keep its incident open.
- In a new workspace, the notification that the first scan is complete no longer takes up to five minutes when the scan finishes very quickly.
- Failed scans now say what went wrong in plain words, such as a refused sign-in or a system that cannot be reached, in the notification and on the incident, instead of showing program code.
- An incident about a sudden rise in findings is no longer mixed with failures of workflows and Data Products that happen to use the same source.
- A sudden rise in findings is now also noticed for a source that usually has none, and when it comes soon after an earlier one. Deleting the table that caused a rise no longer counts as another one.

## [1.3.4] - 2026-12-29

### Added

- The API now exposes a database-backed readiness check at `/health/ready`, used by both the Helm chart and the all-in-one Docker image so traffic waits until the control database is reachable.

### Changed

- OpenTelemetry export is now opt-in and only activates when an OTLP endpoint or `CLASSIFYRE_TELEMETRY=true` is configured.
- Default memory, heap, and temporary-disk bounds for Keycloak, PostgreSQL, the web server, and DuckDB scans are tightened across Kubernetes and Docker all-in-one deployments to reduce out-of-memory crashes.

### Removed

- The `lxml` and `msgraph-sdk` packages are no longer pre-installed in the default CLI and custom-connector notebook runtime; custom connectors that import them should declare them in their Packages table.

### Fixed

- Kubernetes pod warning events now surface on failed scan jobs instead of being silently dropped when the Events permission was missing.

### Security

- Web proxy endpoints, sample downloads, archive extraction, Git local-root checks, and the broken-links detector now enforce stricter SSRF, archive-size, and header-stripping protections alongside standard HTTP security headers.

## [1.3.3] - 2026-12-29

### Added

- Classifyre now opens an incident by itself when scans or scheduled workflow runs keep failing, when a Data Product is no longer healthy, or when a scan finds far more than usual. Failures that belong together share one incident, and it resolves itself when everything works again and nobody has worked on it. This is on after the upgrade; change it for each workspace under Settings, General, Automatic incidents.
- Webhooks can now report when the scheduled runs of a workflow fail and when they work again, with the events `workflow.failed` and `workflow.recovered`.

### Changed

- Cases are now called incidents, in every language of the app. An incident lists the sources, workflows and Data Products with a problem, shows them on its board with what is wrong and since when, and ends with a resolution instead of a conclusion. Incidents and watches open from one entry at the foot of the sidebar, and Findings moved to Intelligence. Old links to cases still work, and the names in the REST API, webhooks, MCP tools and rights did not change.

## [1.3.2] - 2026-12-28

### Added

- The website now has a page on the semantic layer and ontology: what they are, how metrics keep to access rights, and how Classifyre works with Apache Ossie. The Data Products page explains all four ways to build a Data Product, in all seven languages.

### Changed

- The showcase article on Data Products opens the current public workspace again, with new screenshots and a five-minute film.

### Fixed

- The Polish website shows Polish letters in the right typeface, and its headlines fit on a phone.

## [1.3.1] - 2026-12-28

### Added

- Data Products of a public workspace can be found by search engines: each has its own title, description and readable address, and the sitemap lists every active one.
- The Runs tab of a workflow has the logs of every earlier run: what each cell printed, how long it took, and where it failed. Only the person a run ran as sees them.

### Fixed

- A Data Product page no longer tells search engines that it is the same page as the list of all Data Products, and sharing that list shows a proper title and description.
- Averages and rates are no longer mistaken for identity or card numbers. The digits after the point of a number such as 1234.91891891891 could pass the checksum of a national ID by chance, and the whole column was then masked.
- Metrics imported from other tools, such as dbt, now show the table they read. The list said "Several tables" even when a metric used only one.
- Metrics exported as Apache Ossie files now work with the official converters for Snowflake and Databricks. The converters used to stop at the way the file named its tables.
- PostgreSQL sources know the primary keys of their tables again when the login may only read. The canvas now also suggests a link when a column has the name of the other table's key, such as an article number.
- Scans of large tables with a match in almost every row finish much sooner: each finding is now sent once instead of again with every later one.
- The activity of a workflow names your own detectors instead of showing their ids, and the test of a bucket no longer says "0 files" when only results of workflows are in it.
- A column of a workflow's result no longer gets its old mask back after a later check found nothing in it.

## [1.3.0] - 2026-12-27

### Added

- An assistant connected over MCP can list your notifications and what waits for your decision, and mark them read.
- AI agents now know your business objects: what a Customer or an Order line is, how they belong together, and which tables hold them. They can propose new ones too, which wait in the review queue until a person accepts them. A new part of the documentation, Semantic Layer, explains what an ontology and Apache Ossie are and why they matter, with a tutorial for a first metric and how to take metrics over from dbt.
- The glossary can now describe business objects, such as Customer or Order line: which properties they have, what each property means, and which of them tells one from another. A Data Product can say which of its tables holds which object, and suggests it from the terms you gave your columns. The map of the glossary has a new view, Model, that draws the objects and how they belong together, or lists them in plain sentences. Each object has a Properties tab that also shows which tables hold it.
- AI agents now use the metrics of a Data Product: asked for net revenue by region, an agent can take the agreed calculation instead of writing its own query. Ask AI on the Metrics tab suggests metrics, calculates them before you see them, and changes the draft only when you apply them.
- Data Products now have metrics: define a number such as net revenue once, and everybody calculates it the same way, by month, region or any other column. Try it asks for one or several metrics side by side without SQL, and the address of the page holds the question, so you can share it. Whoever may not read the values behind a metric gets the reason instead of a wrong number.
- Notifications now also arrive by email, addressed to you by name and with a button to the page where you can act. Whoever runs the installation connects a mail server in the Helm chart (`email.*`) or with `EMAIL_*` variables in the all-in-one image; without one, everything stays in the app.
- You decide what you are told: switch each kind of notification on or off for the app and for email, and follow or mute a single Data Product, asset, source or workflow with the bell on its page.
- Classifyre now speaks Spanish, Italian, French, Swedish and Polish as well as English and German: in the app, on the sign-in pages, and in the messages it sends to Slack, Teams, Discord and Telegram.
- Programs that speak the open Apache Ossie interface can now read the published metrics of your Data Products directly, without a file (beta). They see what the person behind the token may see, every model they read is in the activity log, and they can only read: publishing metrics stays a step a person takes.
- The metrics of a Data Product and the business objects of your glossary can be taken along as open Apache Ossie files. Under Standard files, a Data Product now offers its metrics, business objects and their mapping beside the ODPS file, to copy, to download or all in one ZIP; metrics also come in the older format that dbt and Snowflake read. The glossary exports its approved business objects from Import / export. Nobody finds a column in a file that they may not see: what is left out is counted, not named. The same now holds for the contracts and queries in the ZIP.
- Metrics and business objects can now come from Apache Ossie files. On the Metrics tab of a Data Product, Import reads a file with metrics, keys and links, and the glossary reads business objects with their properties. Check first shows what is new, what would change and what cannot be taken over, and why. Nothing is live by itself: everything arrives as a draft, an import never adds a table or a source, and rules in a file are kept but never run.

### Changed

- If you build your own image from Classifyre's CLI image, for example to add a database driver for the ODBC source, use the vendor's packages for Ubuntu 26.04 instead of Debian 13. Images built from the app or API image now install packages with `apk`.
- The app now opens in the first language of your browser settings that it supports. If you list English before German, you now get English; a language you picked yourself still wins.
- New workspaces can no longer be named `es`, `it`, `fr`, `sv` or `pl`, because those addresses now open the app in that language. An existing workspace with such a name keeps working at `/en/<name>/`; please update old bookmarks to it.
- Notifications are personal now. Owners, stewards, whole groups and the readers of a Data Product each hear about new versions, failed contracts and quality rules, and changes to sources and workflows, with the reason they were told. A source that keeps failing is reported once instead of after every scan. The setting under Settings → Access that sent notifications to groups is gone, and notifications from before this upgrade are no longer shown.
- The website opens in the first language of your browser it supports, instead of German whenever German is anywhere in the list.

### Fixed

- The German website uses the same word for each thing on every page, and three showcase posts have the examples and links their German versions were missing.
- The German app uses one word for each thing throughout, and texts that said something other than the English original are corrected.
- The schedule in the list of sources now follows your 12-hour or 24-hour setting.
- Publishing a new version of a Data Product no longer says that nobody read it when only people in the app did.

### Security

- The images of the Helm chart and the all-in-one image no longer contain any vulnerability rated critical, including two that Artifact Hub still reported although they were already patched. They now run on systems that publish fixes sooner: Ubuntu 26.04 LTS for scans and the database, and the small Wolfi for the app and the API. Existing databases are taken over as they are, with nothing to do on your side.

## [1.2.2] - 2026-12-26

### Added

- A Data Product can now be built by workflows, in Classifyre or on your own Spark. Create the workflow in the same form, pick tables of several workflows you have, or start from a workflow that works and make it a Data Product. The first run fills it and can publish it. A workflow builds one Data Product: one that is taken is shown as such. A shared table can no longer be renamed or deleted by accident. If an owner has to agree first, the page says so, and offers publishing as soon as they did.
- A workflow now starts on a canvas: pick tables, link them and choose the columns of the result, and the notebook already holds the code. Ask AI finds the tables, links them and sets the columns for you. Fixed columns are checked on every run, and a workflow no longer needs any input or output.

### Changed

- In the Helm chart, `logStorage` replaces `objectStorage` and only keeps the logs of finished scans; it is off by default. An installation that still sets `objectStorage` stops with a message that says what to change. If network policies are on and an S3 server uses another port than 443, name it in `networkPolicy.s3Ports`.
- Results of workflows now show on the source they are kept in, with their assets, findings and connections. The detectors of that source also read every result kept in it; owners of workflows can add to them.
- A scan now opens inside its source: the source's header and tabs stay in place, the path at the top leads back to its scans, and Older and Newer step through them. A scan of a workflow's results opens inside the workflow. Links to the old address still work.
- Spark is now set up in one short form: address, sign-in and a test, without detectors, schedule or sampling. You can add an engine right where a workflow or Data Product asks what it runs on, and other workflows can use it too.
- Uploaded files and workflow results are now kept in a source of yours. Workflows write their tables to an S3 bucket, a PostgreSQL database or a Databricks catalog; uploaded files go to S3. Choose and test the place where you create a workflow or upload files. An administrator no longer sets this up in Helm. On Kubernetes, add such a source before you upload files or run workflows that build tables. Files kept in the previously configured bucket are not carried over. While a source keeps files or results, it cannot be deleted or connected to another server. A workflow that keeps its results in PostgreSQL or Databricks can read up to 256 MB at once; with S3 it is 5 GB per table.

### Fixed

- Notifications and other pages no longer fail to load when many workspaces are open. Background work used to take up nearly all connections to the database.

### Security

- A search pattern that takes extremely long, or a very large invalid request, no longer keeps the API from answering everyone else. A pattern that is still running after a tenth of a second is stopped and matches nothing. An invalid source configuration now names the first problem instead of a long list.

## [1.2.1] - 2026-12-25

### Security

- Classifyre's images no longer contain the two remaining critical vulnerabilities, for which Debian offers no fix yet: SSH connections of the Git source use a newer OpenSSH, and Office documents and database XML are read with a patched library.
- Scans use newer versions of two Python libraries, fsspec and transformers, which close two vulnerabilities rated high. Sources and detectors work as before.

## [1.2.0] - 2026-12-25

### Added

- After a PostgreSQL major upgrade you can go back: set `postgres.embedded.majorUpgrade.rollback=true` in the Helm chart; the all-in-one `upgrade` command does it by itself when the new version does not start. The documentation now describes major upgrades for every kind of database, CloudNativePG and external ones included.

### Fixed

- Suggestions to link an asset to a glossary term no longer miss the best matching passage, or the right term, in workspaces with a lot of embedded content.
- The embeddings status now shows the version of pgvector that the database really has, also right after an upgrade.
- PostgreSQL major upgrades now work with the Helm chart. In 1.1.0 they stopped at the first check on Kubernetes, without changing anything. An upgrade that is interrupted, by a restart of the computer or the node for example, now goes on where it stopped, and the older database always stays usable or can be put back; in 1.1.0, an interruption at the wrong moment could leave the all-in-one image with a half-moved database that looked like a new installation. No released version has needed such an upgrade yet.

### Security

- The web server in the all-in-one image is now built with the current Go version, which removes the last fixable high-severity vulnerabilities from Classifyre's images.

## [1.1.0] - 2026-12-24

### Added

- Added opt-in automated PostgreSQL major-version upgrades using `pg_upgrade` (copy and `--link` modes, preserving the old data directory) for both the Helm chart (`postgres.embedded.majorUpgrade.enabled=true`) and the all-in-one `upgrade` command.
- Let the AI agent you already use write your workflows. Connect Claude Code, ChatGPT Codex, GitHub Copilot or another MCP client from the workflow page, or go on with a connection you already have: it edits the notebook, tests it and corrects itself, with your rights and masks. You watch every change live, and all of it is in the activity log.
- A chat beside the workflow notebook finds tables you may query, writes the code and tests it before showing it to you. Each proposal says whether its test passed. It needs a provider for in-app AI in the settings.
- Workflows can now read and write tables of up to 5 GB, far beyond the earlier limit of 256 MB. An admin decides how many rows a workflow may read, under Settings, in "SQL over tables"; until then the limit for exports applies. `ctx.open` gives code a table on disk, so it can be larger than memory, and `ctx.write` takes results from DuckDB or polars piece by piece. Data stays masked on the way, and the copies are deleted when the run ends.
- Workflows now wait for a free place instead of all starting at once, so many schedules at the same hour no longer take the memory of the whole installation. Set how many may run with `MAX_CONCURRENT_WORKFLOWS`, and per workspace with `MAX_CONCURRENT_WORKFLOWS_PER_WORKSPACE`. Tests are counted apart, runs you start yourself go before scheduled ones, and the page says when a run is waiting.
- The tables a workflow builds can now be scanned with the detectors you choose, including your own, and scanned again at any time without running the workflow. Personal data and secrets are always looked for. The page of a Spark source shows everything that was built on it: the tables, their scans and findings, and the tables they came from.
- Workflows can now run their heavy work on your own Spark. Add the Spark once as a source, with its address and token, and choose it in a workflow under "Runs on". Spark only receives masked rows, and only people with access to that source can use it. One input can have up to 1 GB. Spark 4.0 or newer is needed; Databricks uses the same protocol but has not been tested yet.
- Every save of a workflow is now kept as a version. You see who changed what and when, compare the code line by line, and restore an earlier version with one click.
- Workflows are new: write Python in Classifyre that reads the tables you may query and builds new ones. A workflow runs with your rights and reads masked columns masked, on a schedule if you like, and its results are checked for personal data before anyone can open them. Results need object storage on Kubernetes.

### Changed

- Notebooks work with the keyboard shortcuts known from Jupyter and Databricks. They show how each cell went and how long it took, take you to the failed cell, fold code and output, and bring back a deleted cell.
- The app now uses one name for each thing, in English and German. "Discover Assets" is "Assets". Inquiries and inquiry watches are "Watches" ("Beobachtungen"). A scan of a source is always a "Scan", no longer a run or runner. "Severity" is "Priority" everywhere. Addresses, the API, event names and tool names for AI assistants stay the same, so links and integrations keep working.
- The Helm chart now uses Classifyre's own signed `classifyre/postgres` image (PostgreSQL 18 + pgvector 1.0) for both the embedded database and the SQL catalog sidecar, and automatically updates existing pgvector extensions on startup. Custom `postgres.embedded.image` overrides continue to work unchanged, and external databases on pgvector 0.8 remain supported.
- Scans are now part of Sources instead of a separate entry in the sidebar. The Sources page has two cards to switch between your sources and all their scans, and every source has its own Scans tab with a trend and its scan history. You start a scan from its source; "Full rescan" moved to the menu on the source's page. Scan lists can be filtered by status and shared by link, and old links to the Scans page still work.
- The sign-in pages have a new, calmer look that matches classifyre.com: a plain white card with larger fields and buttons, in front of a dimmed production line. If you belong to several organizations, they are now listed one below the other.
- The page of a workflow now says what it runs on and links to the assets, findings and connections of the tables it built. The list of sources shows the address and version of a Spark source to people who can change it.

### Fixed

- Breadcrumbs of agents, AI providers and glossary terms now lead to pages that exist. Browser tabs name the Data Product, workflow, detector, agent, term or inquiry watch you have open. Names you give are shown as you wrote them in page headings, no longer in capitals.
- The in-app AI chat no longer waits up to half an hour when the AI provider stops answering. It asks again after two minutes, then says what went wrong.
- Installations with many workspaces no longer run out of database connections at regular moments. Scans, queries and workflow runs could fail with "An unexpected database error occurred".
- Pages show the progress of scans and other news on their own again, without a reload.
- Deleting a workspace or a tenant now also deletes the tables its workflows built and its scan logs in object storage. Before, only uploaded files were removed.

### Security

- Eliminated fixable high and critical vulnerabilities across Classifyre's database, API, CLI, and all-in-one container images by switching to a hardened `classifyre/postgres` image without `gosu`, updating transitive JavaScript and Python packages, removing `pip` in favor of `uv`, and expanding nightly vulnerability tracking to cover high-severity findings and Keycloak.
- Code in custom sources, detectors and source augmentations can no longer read the credentials of the scan that runs it, on Kubernetes. Redeploy to apply it. The all-in-one Docker image is not covered yet: there, only let people you trust write notebook code.
- The tables of a workflow can now only be scanned from the workflow, by its owner. Changing many sources at once no longer reaches them. A Spark source with a token but without TLS is refused when you save it, and a new network policy for jobs (`networkPolicy.cliJobs`) can block addresses such as the metadata service of your cloud.

## [1.0.3] - 2026-12-23

### Added

- The map on Discover Assets can be coloured by the glossary or by duplicates. By glossary, every card shows which schemes, terms and entities its assets carry, in the colours chosen for the schemes; click an entry of the legend to light the cards with it, or narrow the map to it. By duplicates, cards say how many of their assets have another copy, and a click lights the cards that hold it. Terms, schemes and entities in the glossary have a new "Assets on the map" button.
- The map on Discover Assets can be coloured by data products: every card shows which products read or publish its tables, and the map and list can be narrowed to one product. Glossary terms set on a data product now also count for the tables it publishes, in the map's colours and in the glossary filters.
- Quality rules can now check how recent the data itself is: "Data is recent" measures the hours since the newest date in a column, so a table that is still scanned but no longer filled is noticed.
- Settings has a new Duplicates tab. Turn duplicates on or off, choose Strict, Balanced or Loose, pick what counts (identical files, shared values, similar spelling, repeated text), list values to ignore, and check everything again with one click. Weights and exact thresholds are under Advanced. Matching stays as it was until you change something.
- Importing an ODCS contract now turns required, unique, primary key, allowed values, patterns and latency into quality rules, and lists every check it cannot run with the reason.

### Changed

- An asset's connections now use the same layout as the Discover Assets map: one toolbar for what to show, a legend for the kinds of connection, one side panel with tabs, and zoom buttons at the bottom left. It opens at a readable size with the asset's details beside it. "Open asset" comes first and opens in a new tab; adding to a case moved to the end.
- Discover Assets now opens on the map: Explore is the first tab, followed by the Raw assets and Governed assets tables.
- The map on Discover Assets now shows one level at a time (sources, schemas, assets, then columns), with cards you can read, counted lineage arrows and every asset of the level listed beside it. Double-click or zoom in to open a card, zoom out or use the path above the map to go back up; links to the previous map open at the top level.
- Answers from older Claude models, such as Claude Sonnet 4.5, can vary slightly more between runs, because Claude no longer accepts a temperature setting.
- The Helm chart and the all-in-one image now run the identity server on the 26.8.4-2 rebuild of Keycloak. If your values override `iam.image.tag`, raise that override to match.
- Exported ODCS contracts now give latency as the age of the data, no longer the time since the last scan.
- Quality rule schedules that can never run, such as hour 30 or 30 February, are now refused with the reason.
- Uploaded source files are now stored in S3-compatible object storage instead of PostgreSQL, and are removed automatically when a file, source, or workspace is deleted. When object storage is not configured in Kubernetes deployments, file uploads are refused and the upload area stays visible in a disabled state with an explanation; the all-in-one Docker image uses S3 when configured and otherwise falls back to its writable data volume.

### Removed

- Duplicate review is gone: the queue, patterns, pair pages, decisions and undo log no longer exist, and duplicates are decided by their score after every scan. **The upgrade permanently deletes all earlier review decisions**, so assets someone once ruled apart can be grouped again. Back up the database first if you need that history. Old links lead to the asset map or to the new settings, `correlation/review` API calls no longer work, and the permission `correlation.review` is now `correlation.manage`.

### Fixed

- AI features now work with Claude 4.7 and newer models, which rejected every request before.
- Lists of allowed or missing values now work in number columns: 1 also matches 1.0 and 1.00. Some rules on such columns can change their result after the upgrade.
- A pattern that cannot be checked, such as one with a lookahead, is now refused when you save or import it, and no longer stops the other quality rules of the table.
- Quality rules in percent are now compared exactly instead of rounded to two decimals. After the upgrade some rules that were green can turn red: they had a few bad rows before too.
- Quality checks that could not run are now shown as "not measured" instead of being left out of the score. After the upgrade some assets and Data Products that were green can turn amber.
- A table no longer stays on "measuring" for ten minutes when two quality runs begin to fail at the same moment.
- Uploaded files can be scanned again in private workspaces, and notebook runs and detector tests can read them too. The download was refused as not signed in.

## [1.0.2] - 2026-12-23

### Changed

- The Helm chart and the all-in-one image now run the identity server on Keycloak 26.8.4. If your values override `iam.image.tag`, raise that override to `26.8.4-1` to match.

### Fixed

- Visitors of a public workspace can now open its Data Products and look at their ports, SQL, versions, health and approvals, instead of seeing an error. Querying, exporting and seeing who has access still need a sign-in.

## [1.0.1] - 2026-12-22

### Added

- A MongoDB source can now store the CA certificate of a private certificate authority and a client certificate, encrypted like its password. Signing in with a client certificate (X.509) works for scans and SQL queries.
- Connections to Oracle can now be encrypted (TCPS), for scans and queries. The server's certificate is checked against a CA certificate you store on the source, or the system's trusted roots.
- CockroachDB can now be queried with SQL through the PostgreSQL source.
- Excel workbooks (`.xlsx`) in buckets and folders can now be queried with SQL. All sheets form one table with a `sheet` column, and a mask covers a column on every sheet.
- You can now query MongoDB collections with SQL and join them with your databases and files. Scan an existing MongoDB source once more first, so that its columns are known.
- You can now query Oracle sources with SQL, live, masked and logged like every other table. Scan an existing Oracle source once more first, so that its column types are known.
- Every source in the catalog now shows whether its data can be queried with SQL or is scanned only. The documentation says the same for each source and file format.

### Changed

- Large Excel workbooks are now scanned several times faster.
- MongoDB sources now accept only driver options that say how to connect, such as timeouts, pool size and read preference. Upgrade notice: a source with another additional driver option stops with a message that names it. Move `replicaSet`, `authSource`, `tls` and the like to the source's own fields, and certificate files such as `tlsCAFile` to the new certificate fields.

### Fixed

- Scans now read every cell of an Excel sheet, even when the program that wrote the file recorded a wrong sheet range. Before, cells outside that range were skipped.

### Security

- Personal data found in Meilisearch, Neo4j and MongoDB is now masked in SQL queries. Before, a finding did not say which field it was in, so people with read access could see the values unmasked. Tables of these sources with such findings stay locked until the source is scanned again.
- An Excel workbook made to unpack to far more than it claims can no longer use up the memory of a scan or query.
- A query of a file whose name contains `*`, `?` or `[`, such as `report_[2026].csv`, now always reads that file. Before, it could read another file with a similar name instead, without the masks set on that one.
- A folder source that follows links no longer lets a SQL query read a file through a link to a place that sources may not read, such as system folders or folders outside those mounted for data.
- Internal tables of TimescaleDB and CockroachDB are no longer scanned, listed or queryable. TimescaleDB keeps a second copy of each row in them, where masks and row filters did not apply.

## [1.0.0] - 2026-12-22

### Added

- The chat in the Data Product builder keeps your conversations for you, per Data Product: opening a product starts a fresh chat about it, and its earlier chats are under **Earlier**, after a reload or on another device you sign in from. Chats are never shown for another product, a new draft starts empty, and its chat moves along to the product when you save it. Only you can see your conversations.
- The chat over the canvas can be popped out to float over the page, where it can be dragged and resized out of the way, and docked back. Whether it was open, docked or floating, and where, is remembered for the next visit, and a Data Product's chat reopens on the conversation that was in front.
- The visual canvas in Query data and the Data Product builder now has a result table: list the columns you need, or let them fill from the tables you drop in, then count, sum or write formulas, and preview the first 20 rows without leaving the canvas. In a Data Product, the columns you ask for must be in the output before it can be published, and their descriptions become part of the port's contract.
- Changes you apply from the Data Product chat can be undone and redone, one by one, from the change itself in the chat. Undo still works after a reload on the same Data Product, and asks first when the change was edited since.
- The Connect button on sources, tables and Data Products now also shows how to reach the data from an AI assistant over MCP, next to the SQL connection.
- A new agent template, "Data Product consent reviewer", approves masked use of your tables for a stated purpose and flags everything else for you. Classifyre checks each of its decisions itself: an agent never rejects, and never approves personal data in clear, whole rows, or for longer than a year.
- Table owners now see what a Data Product asks for before they approve: its purpose and team, who reads it, which columns it uses with their masks, and which rows its team sees. They can approve for a set time, and are asked again only when the product wants a new column, another team runs it, or the approval ends.
- A Data Product can now belong to several domains, and domains are terms of your glossary with their own definition and relations. Pick them from a list or create a new one while you build the product. Domains you already used were moved to the glossary.
- A new workspace setting lets only Data Products whose tables all have an owner or steward be certified.
- Using a governed table in a Data Product now needs its owner's approval. It is given automatically when you or your team already answer for that table, and each decision is kept in the activity log with the reason.
- When a Data Product is used on a canvas, you now see what it was built from, all the way back to the first tables. You can switch this off.
- The dashboard shows "Your Data Products" with their health, certification and end dates, those you own or steward first, and the Data Products page has a Mine filter.
- SQL you type for a Data Product now appears on the canvas, so you can switch between the two. Sums, groupings and other parts that have no place on a card are kept when you go on with the canvas, and the editor tells you when a query cannot be drawn.
- Deprecating a Data Product now asks until when it can be read and what to use instead. Readers and the teams of products built on it are told at once and a week before, the end date shows wherever the product does, and on that day it retires by itself.
- A Data Product's health now reflects failing quality and freshness checks on the tables it reads, also further up a chain of Data Products, and says which. The Certified badge is suspended while a product is unhealthy and asks to be certified again after a breaking version or a new table nobody owns; health coming back never clears that.
- Every version of a Data Product now keeps its SQL, columns and inputs, so you can see what was in it and make any of them the main version again. When you publish, the old version is retired unless you keep it readable at its own address, and each version shows how often and by whom it is read, so you know when it is safe to retire.
- You can now build governed Data Products and find them in their own storefront. Start a draft, place tables, governed assets and other Data Products on the visual canvas, join them or write the SQL yourself, and publish the result live. Source masks carry over automatically, owners can block a use at any time, and products have versions, health and certification.
- You can now share a table that dbt, Databricks, Spark or another pipeline builds as an external Data Product: choose "Elsewhere" when you create the product, pick the table and its columns, and readers query it like any other Data Product. Masks and restricted columns carry over from the tables its data comes from, the port pauses when a shared column disappears or changes type, and certification requires known lineage.
- Visual Schema and the Data Product builder now point out tables that look connected and offer to link them with one click. If you decline, a badge keeps the suggestion within reach.

### Changed

- Discover Assets now opens on Raw assets, and the Explore map is its last tab.
- The chat about a Data Product now opens over the canvas from **Ask AI**, and can be asked from the result table and the Properties panel as well. It looks like a messenger, with answers in bubbles. After every answer it suggests what to ask or change next, keeping questions apart from changes. The steps it took sit in a small line under each answer, which opens to show each call. Properties now lists every result column, and can ask the chat to describe one or all of them.
- The dashboard now has a Data Products card that shows how many are ready to use, healthy, in need of attention, certified and in draft. It replaces the Incoming card; access requests still wait for you under “Waiting on you”.
- The chat in the Data Product builder now asks before it changes anything: it explains its idea, shows the SQL line by line against the query on the canvas and the fields it would fill in, and waits for you to apply them or say no and explain what is wrong. Saving or publishing is a proposal of its own, too.
- A version that breaks what readers use is now published beside the current one instead of replacing it, until you make it the main version. Before you publish, deprecate or retire, you see which Data Products, SQL connections and AI agents read the product, and readers are told when the main version changes.
- The designer warns when a Data Product is part of a chain of three or more products, and refuses chains longer than five, counting the products built on it too.
- Data Products are now created and edited on one full page with clear steps instead of a side panel, a dialog and a separate builder. Tables and other Data Products that fit the name and description, or are connected to what is on the canvas, are listed beside it to drag in, each with the reason. This works without AI; with an AI provider you can have the list sorted and explained.
- A Data Product with unpublished changes now says so, names the ports that changed and the version readers still get, and shows the changes as the next version.
- The lifecycle and the trust badge of a Data Product are now picked from tiles that say what each one means, and retiring is one of them instead of a separate button. The checks for the Certified badge and the list of inputs are on the Overview tab.
- A new Data Product first asks how it is built: in Classifyre, or elsewhere. Each choice shows a moving picture of the way data reaches readers. In Classifyre, your scanned sources run into live SQL. Elsewhere, a pipeline such as dbt, Databricks or Spark builds one table. In both, masks, row rules and the read log guard every read on its way to the SQL workbench, DBeaver, psql, Power BI, Excel, Tableau or AI agents. Adding an output port to an existing product is now the **Add Output Port** button on that product's page instead of a choice in the form.
- The Data Product page now draws its inputs and output ports, shows each port the way Query data shows a table, and has one activity log for the product and all its ports. Access is managed for the product in one place, and a port's asset page now opens the port inside its product.
- Data Products can no longer be deleted, also not over the API. Retire one instead: it leaves the list and cannot be read any more, while its history stays.
- A Data Product's Output Ports now always belong to the product's team, and **Move** next to the team on the product page hands the product to another of your groups. After a move the product pauses on each table until the table's owner agrees to the new team, even when that team has Data reader access of its own or the table was approved automatically for the old team.
- Data Product cards now show how often and by how many readers a product was read in the last 30 days, and you can sort products by most used, rising, newest or name. This replaces the portfolio health and usage charts above the list.
- The Data Products page now opens as a list, with every column sortable, and a small strip above it: how many products the filters leave, how much they were read in the last 30 days, how many need attention and how many are certified. Needs attention and Certified filter the list when clicked. The filters, the search, the order and the choice between list and cards are kept in the address, so a link or a reload opens the same list. A new filter picks products built in Classifyre or elsewhere.
- Loading placeholders are now a quiet grey with a slow sweep of light in both themes, instead of blinking acid green. They stay still when the system asks for reduced motion.
- Data Products and data contracts are now exported and imported as ODPS v1.1.0 and ODCS v3.2.0, checked against the official schemas. A Data Product and all its contracts can be downloaded as one ZIP file.
- Tables in Query data, on their own page and as ports of a Data Product now open on the overview instead of reading rows right away, which is faster and costs nothing at the source. Data is the last tab, and a new Activity tab shows who read or changed the table.

### Removed

- Data requests have been removed. Instead, anyone can propose a Data Product, and a team claims and publishes it. Upgrade notice: upgrading turns open data requests into proposed Data Products and permanently deletes closed requests and their comments, so make a backup first if you need them. Agents that watched data requests are paused, webhook subscriptions for data request events need to be switched to the Data Product events, and the data request MCP tools are gone.
- The floating AI assistant button is gone from every page, together with its chats on sources, detectors, inquiries and cases. AI in the app now lives where the work is: the **Ask** tab beside the Data Product canvas. In **Settings → AI & Models**, the **Assistant** assignment is now called **In-app AI**; your provider assignment stays as it was.
- Shared Datasets and the legacy dataset.published and dataset.blocked webhook events have been removed in favor of Data Products. Upgrade notice: upgrading deletes existing shared dataset records and past data-request delivery history, and webhook subscriptions for the removed dataset events should be updated to the new Data Product events.

### Fixed

- The canvas chat's own messages, placeholders and errors now appear in the workspace language.
- Tables you add to Visual Schema with + no longer land on top of a table or the result that is already on the canvas.
- A table a scan has just found can be queried with SQL at once, instead of appearing in the catalog up to 30 seconds later.
- The chat in the Data Product builder no longer stays silent: its answer now always appears in the chat, instead of the page changing with no reply.
- The Data Product consent reviewer agent can now approve requests for table owners who are not Data Product publishers. Before, it could only flag such requests for the owner to approve by hand.
- An owner's approval of a Data Product now covers the columns of all its ports, so approving a new port no longer asks again about the columns of the others.
- A Data Product now shows the last four characters of a column its table masks that way, such as a phone number. Before, the value was masked twice and came out as `****`.
- Moving a Data Product to another team now moves its ports too, and asks the owners of its tables again: until they agree, the new team reads only the tables it has access to itself.
- Exported ODPS products and ODCS contracts now quote dates and yes/no values, so tools that read YAML 1.1, such as Python's PyYAML, take them as the standard requires instead of rejecting them.
- In ODPS exports, each output port's version is now the release that serves it, matching its pinned SQL address (a breaking 2.0.0 no longer exports as 1.x).
- PostgreSQL scans now find materialized views, with their columns and lineage, so a dbt model built as a materialized view can back an External Data Product.
- A failing SQL quality rule now reads "2 (must be 0)" instead of "2 value (must be 0)", and a Data Product's health banner no longer repeats the rule's name.
- Decimal numbers in query results and previews show their real value, for example 6016.49, instead of quoted digits.
- Over SQL connections, a Data Product can be queried at the address the product page shows, `products.<slug>.<port>`, without quoting: BI tools and psql no longer answer "cross-database references are not implemented".
- In a workspace named like one of its pages, such as "Data Products", the menu entry, links and notifications for that page now open it instead of the Dashboard.

### Security

- Restricted columns can no longer reach a Data Product, not even when its team owns the table: a port that returns one, reads whole rows of a table with restricted columns, or filters, joins or groups on one is refused.

## [0.10.13] - 2026-12-16

### Fixed

- Files without an extension, such as `deploy_key`, `id_rsa` or `Makefile`, are now read and checked for personal data and secrets in every file source (object storage, local folders, Git, Dropbox, Google Drive, Microsoft 365), not only by YARA rules.
- IBANs are now found when a word follows them on the same line, as in text read from scanned PDFs and images, for every country.
- After a source moves to another type, server or database, the tables a full scan no longer finds leave the SQL catalog and no longer change the SQL names of the tables it does find. They stay as assets with their findings until the next full scan retires them.
- A failed scan now always keeps the end of its log with the run, from where the error starts and at least the last 50 lines, so the app and the MCP tool `get_run_logs` show the cause even when object storage is off. Before, such a log was empty.

## [0.10.12] - 2026-12-16

### Security

- Container images now apply the latest Debian security fixes on every build and no longer ship the npm tool bundled with Node, which cleans up dozens of reported vulnerabilities.

## [0.10.10] - 2026-12-15

### Changed

- The built-in documentation at /docs has a new look and its own search, which works without an internet connection, and every page can be copied as Markdown for an AI assistant.

## [0.10.9] - 2026-12-14

### Added

- The dashboard shows the name and description of its workspace, so people who open a link to a public workspace see what it is for.

### Fixed

- When the database restarts during an installation or upgrade, the API, the worker and the SQL connections now wait about a minute for it and then start, instead of failing or staying stuck.
- Azure Blob Storage sources with an account key now also work with a self-hosted or private address, such as Azurite. Before, the connection failed with "Unable to determine account name".
- The card of a data request now shows the name of the person working on it. Before, it showed an internal ID.
- GitHub and GitLab tokens are now found whole. Before, a finding held only the prefix (such as ghp), so every leaked GitHub token looked like the same value, and GitLab CI tokens were not reported.
- The "Identifiers removed" mask for free text now also removes US social security numbers and phone numbers as written in North America, such as (312) 555-0199.
- AI assistants now read decimal amounts and dates correctly over MCP. Before, query_data returned a decimal without its decimal point (12.34 as 1234) and a date as a count of milliseconds. Decimals inside a nested column are also correct over SQL connections.
- Case cards no longer show formatting marks such as ** in the description. Visitors of a paused public workspace no longer get a link to its settings, which they cannot open.
- Shared datasets no longer hide a count that is calculated in a subquery. A column such as "open orders", counted per customer and then joined, was hidden from every reader when a source table had a restricted column. To get such a column back in an existing dataset, make any change to its SQL and save it.
- SQL queries, exports and shared datasets can now use bool_or, bool_and, var_pop, strpos, instr, position, lpad, rpad, make_date, make_timestamp, weekofyear, sha1, json_object and json_array. They were meant to be available, but every query with one of them was refused.
- A waiting scan now starts within five minutes when a slot is free. Before, a scan queued during a short database overload could wait until another scan finished or the server restarted.
- Workspace cards in the directory now show the full name and up to four lines of the description. Before, a long name was cut after a few letters when the workspace was paused or public.

## [0.10.7] - 2026-12-13

### Added

- Helm deployments now support `iam.existingSecret` for GitOps tools such as Argo CD, `imagePullSecrets` on the identity server and embedded PostgreSQL pods for private registries, and optional PodDisruptionBudgets and autoscaling for the SQL gateway and identity server.
- Each container image now carries a signed list of everything inside it (an SBOM), which you can check with the GitHub CLI; see Deployment → Verify a release.

### Fixed

- The case board now opens when Classifyre is reached over plain http on a host other than localhost, such as a machine name on your network. Adding a glossary concept to a case and editing rules in a pipeline detector work there again too.
- Copy buttons now work when Classifyre is opened over plain http on a host other than localhost, including inside dialogs, where some of them said "Copied" without copying anything.
- `helm test` no longer fails when you run it right after installing: it now waits up to four minutes for sign-in to be set up.

### Security

- Container images now keep application code read-only at runtime while remaining compatible with OpenShift arbitrary user IDs, and Helm network policies now cover the SQL gateway, worker, and embedded PostgreSQL while restricting identity server access to service pods.

## [0.10.6] - 2026-12-12

### Added

- The documentation has a guide of its own for installing Classifyre on OpenShift, and explains how to connect each SQL tool through an OpenShift Route.

### Fixed

- Connection details for SQL connections now work as shown behind an OpenShift Route: on port 443 every string tells the tool to start with TLS (`sslnegotiation=direct`), and the dialog says which tool versions can do it. Operators can set this themselves with the Helm value `sqlGateway.directTls`.
- SQL connection strings copied from the app now say which certificate authority to trust in every format, so `psql`, JDBC, ODBC and URI connections no longer fail with "root certificate file does not exist".

## [0.10.5] - 2026-12-12

### Added

- Classifyre runs on OpenShift under its default security policy, without cluster-admin rights. Set `openshift.enabled: true`, or start from the chart's `values-openshift.example.yaml`.
- `helm test` checks that the web app, the API and the sign-in server of an installation answer.

### Changed

- The Helm chart now refuses to install on Kubernetes versions older than 1.28, the oldest version it supports.

### Fixed

- The Helm chart names the registry of every image, so it installs on clusters that do not assume Docker Hub, such as MicroShift.
- Network policies (`networkPolicy.enabled`) no longer cut the API off from the Kubernetes API on clusters where it listens on port 6443, and they work on OpenShift. The production example now selects the ingress controller correctly; a wrong `networkPolicy.ingressNamespaceSelector` is refused with a message.
- The sign-in server and the built-in PostgreSQL now meet the Kubernetes "restricted" pod security standard, so Classifyre installs on clusters that enforce it.
- The SQL gateway no longer restarts once each time it starts on Kubernetes.
- The install commands in the READMEs and on Docker Hub work again. The Helm chart now generates the password of the built-in PostgreSQL on the first install and keeps it on upgrades, so a trial only needs the address you open Classifyre at. The example for an external database now includes the separate database that sign-in needs.
- Publishing a dataset from a data request keeps the domain, name and other details you typed. Before, a refresh in the background could reset the form, and the dataset was published under the suggested name.

### Security

- The container images and the Helm chart are now signed with Cosign, and each release lists the contents of its images (SBOM). The documentation shows how to check a signature before you install.

## [0.10.4] - 2026-12-12

### Changed

- The Helm chart and the all-in-one image now run the identity server on Keycloak 26.8.2, and the SQL gateway's catalog sidecar runs PostgreSQL 18.7 instead of whichever 18.x image a node last pulled. If your values override `iam.image.tag` or `sqlGateway.catalog.image.tag`, raise those overrides to match.
- The background job queue is upgraded. The first start after this upgrade converts each workspace's job tables to the new format, which takes a few seconds per workspace; going back to an earlier release afterwards is not supported.

## [0.10.3] - 2026-12-11

### Added

- Automated Agents and MCP clients can now search existing Shared Datasets before creating duplicates, inspect audience access, comment on or link existing datasets for incoming Data Requests, and trace affected downstream Shared Datasets when data quality checks fail.

## [0.10.2] - 2026-12-10

### Changed

- The all-in-one Docker `upgrade` command now updates in place by default without copying the database directory first, avoiding long downtime and extra disk usage on large instances. Pass `--backup` to keep the previous automatic pre-upgrade database copy and rollback behavior on smaller instances (`--no-backup` remains accepted for compatibility), and back up externally or snapshot the volume before upgrading large installations.

## [0.10.1] - 2026-12-10

### Added

- Source connection tests now stream live progress logs in the test dialog, support hard-stopping in-flight tests with a Cancel button that unlocks the action bar immediately, and no longer create duplicate sources when retried during source creation.

### Changed

- Database connectors (PostgreSQL, MySQL, MSSQL, Hive, Snowflake, and Redshift) now scan all accessible databases by default when no single database is specified and no longer pre-fill hardcoded localhost or default database names during source setup.

## [0.10.0] - 2026-12-10

### Changed

- Replaced the legacy Harness AI / Autopilot pipeline with simplified, event-driven Automated Agents under Settings → Agents that act strictly on their creator's live permissions, support starter templates, governance quick-attach, human-in-the-loop dashboard reviews, and unified Activity logging.

## [0.9.25] - 2026-12-10

### Fixed

- Long webhook names in the tenant webhooks table now truncate cleanly instead of overlapping the Workspaces column.

## [0.9.24] - 2026-12-09

### Added

- New Delta Sharing source: paste the endpoint and bearer token from a profile file a partner sent you, and Classifyre lists the shared tables, scans them for personal data and secrets, and lets you query them with SQL under your own masks, row filters, shared datasets and SQL connections. Works with Databricks, OpenSharing and other Delta Sharing servers. When the server says where a shared table is stored, the table is linked in lineage to that Delta table in your bucket scan. By default the source refuses plain-HTTP servers and file links, links to private or internal addresses, and redirects.
- The MCP connection now speaks the `2026-07-28` revision of the Model Context Protocol, so clients that use the new protocol connect directly, while older clients keep working at the same address.
- One MCP connection now covers your whole tenant. Open the account menu, choose **MCP connections**, and create a single token for each AI client. The token reaches every workspace you can see, including workspaces created later, unless you limit it to the workspaces you choose. Every tool is available, and what the assistant may do in each workspace follows your own roles and access there. If you don't name a workspace in your question, the assistant uses the only one available or asks which one you mean.
- Webhooks send what happens in your workspaces to your SIEM, ticket system or automation tool. Each webhook belongs to the tenant, covers the workspaces you choose, and takes the events you tick: source and scan changes, findings, cases, inquiries, Autopilot runs, governance, data and access requests, grants and data reads. Deliveries are signed per Standard Webhooks, retried for about a day and a half, and logged try by try, and you can send a test, resend a delivery or replay everything that failed after an outage. Only people with the new right to send a workspace's events (Workspace admin by default) can create webhooks, only for events they can see themselves, and every change is recorded in the tenant activity. You set a webhook up on its own page, step by step, and it can point at an http or https address.
- Webhooks can now post to Slack, Microsoft Teams, Telegram and Discord as well as to a URL of yours. Each event arrives as a readable message with a coloured title, what happened, the workspace and its key facts, and a link back into Classifyre. Pick the app when you create the webhook, then give its webhook URL or bot token and, where the app allows, the channel, chat, topic or thread. Slack works with an incoming webhook or with a Slack app's bot token, Teams with a Workflows webhook. Messages can be in English or German. Tokens and webhook URLs are stored encrypted and never shown again, only their last characters.

### Changed

- The workspace activity now shows how each change was made right next to who made it, so changes from an AI agent over MCP stand out from those made in the web app or through the API.
- After upgrading, reconnect your MCP clients. Workspace MCP tokens (`inmcp_…`) and per-workspace addresses (`https://<your-host>/<workspace>/mcp`) stop working. Create a new token under **MCP connections** in the account menu and point each client at `https://<your-host>/mcp/`. Tokens no longer select tool groups, and the **MCP Server** tab in workspace settings is now **MCP Connections**: it lists who connects to that workspace and what they may do there, next to the switch that allows MCP in it.

### Fixed

- Shared datasets now keep the mask an input's steward chose: an e-mail set to a deterministic hash reaches the dataset as the same hash, instead of being redacted or hashed a second time, so partners can join on it again.
- Iceberg REST Catalog and DuckLake scans with a table limit no longer mark the tables beyond the limit as removed.

### Security

- People who manage a tenant's access can still revoke or delete anyone's MCP token, but can no longer rename, restore or widen it. Creating, changing and deleting MCP tokens now shows up in the tenant's activity, and a deleted token keeps its name in the activity it left. An MCP token's name is no longer shown outside its own tenant.

## [0.9.22] - 2026-12-07

### Added

- The asset list can be filtered by schema (or namespace), listing the schemas of the chosen source with how many assets each holds.
- Discover Assets opens on a map of every asset the list under it matches, however many there are: sources, schemas and name groups are cards sized by what they hold, opened in place by double-clicking or zooming in; lineage runs left to right as ribbons summed between whatever is shown, wider for more links and routed around the groups in between; assets in a flow show their names on chips that lines never cross, and what has no flow fills a mosaic grouped by the words its names share; and any asset opens up close with its column lineage. The list under the map has every column and filter of Raw assets, and its search and filters narrow the map too, a switch keeps only assets with lineage, and the opened groups stay in the link.

### Changed

- Assets is now called Discover Assets in the sidebar and opens on its Explore tab, the map; the old "Start from" lists (most lineage, most critical, duplicates, drawn links) are gone: the map, the list's own filters and duplicate review cover them.
- Explore opens an asset as a card: a table with its columns even without column lineage (its keys and first columns), and a file, page or report as a card with its name, so a double-click on the Discover Assets map lands on something readable. Everything else on the canvases, including case boards and the lineage and similar-findings graphs, is now drawn in squares instead of circles, with findings' severity running along a square's border.
- Cards, menus, tooltips and pictures across the app and the documentation no longer cast a hard offset shadow; selection is shown by the border instead.

## [0.9.21] - 2026-12-07

### Fixed

- Queries over a Delta table in an S3-compatible bucket no longer fail with "Cannot read a CA certificate bundle": the query's locked-down engine may now read the system's public CA certificates, so it can verify the bucket's HTTPS certificate.
- Latest sampling on database tables now finds the table's own recency column, such as `opened_at`, `event_time` or Salesforce-style `LastModifiedDate`, instead of quietly reading random rows when the column was not called `updated_at` or `created_at`. Newly added rows, and anything sensitive in them, are scanned first again.
- A Salesforce report that Salesforce itself refuses to run, such as one saved without any columns, no longer fails the scan with a warning: it is read as an empty report and the reason is logged.

## [0.9.20] - 2026-12-06

### Changed

- Column lineage is now drawn on the Explore canvas, on an asset's and a source's Connections tab and on the Assets page: tables show their columns, lineage runs from column to column, and clicking a column highlights its whole path upstream and downstream, with an option to show only that path. A Columns switch in the top bar turns this on, to only, or off, and Visual Schema can draw the same column lineage between the tables on its canvas. The column lineage panel below the canvas is gone. When the tables shown feed one another, they are laid out in columns in the order the data flows, so lineage lines no longer run through other tables.

## [0.9.19] - 2026-12-05

### Added

- A source's governance now lists the tables whose SQL access rule differs from the source's, each linked to its asset page, and a table's governance shows when it overrides its source.

## [0.9.18] - 2026-12-04

### Fixed

- pgAdmin can browse a workspace over a SQL connection: opening the database in its object tree, or a Query Tool on it, no longer fails with "password authentication failed".

## [0.9.17] - 2026-12-03

### Added

- You can now open or close SQL connections directly from any source or table Data tab and from Connect a tool, and individual tables can override their source's SQL connection setting without losing that override when the source setting changes.

### Changed

- The Data tab is now always visible on sources and assets with inline actions to run a scan, grant or request access, or open SQL connections, and the Governance tab has a cleaner flat layout with integrated coverage progress, side-by-side SQL connections and access requests, and an inline Activity table at the bottom.

## [0.9.16] - 2026-12-03

### Added

- Clicking Save & Scan on a source that already has a scan running now shows an inline alert letting you either save your changes without starting a new scan or stop the running scan and start a fresh one.
- You can now filter workspaces by name, slug, description, or category using the search bar on the workspace directory and category pages.

### Changed

- When creating a new source, the back button now returns to the previous step (templates or source types) instead of always leaving to the sources list.

### Fixed

- Recently opened workspaces and open workspace tabs are now kept per signed-in user so they persist across sign-out and sign-in, while workspaces you can no longer access are automatically removed from both.
- Saving or testing a source configuration no longer triggers browser prompts to save connection credentials as site logins.

## [0.9.15] - 2026-12-03

### Fixed

- SQL queries on SQL Server and other sources that rely on bundled DuckDB community extensions or ODBC drivers now work out of the box in the all-in-one Docker image and Helm deployments.

## [0.9.14] - 2026-12-02

### Changed

- Newly created built-in sources now default to the Latest sampling strategy instead of Automatic.
- Newly created sources now start with an enabled randomized nightly schedule (00:00–01:59) across the web UI, REST API, and MCP unless scheduling is explicitly disabled; workspaces with scheduled sources stay active instead of entering idle cold mode until their schedules are switched off.
- Scans of a source with no active detectors (and no augmentation) now stop after discovery: assets are listed with their metadata and marked Skipped, without downloading content, expanding attachments or archives, or extracting text, so inventory-only scans finish much faster.
- Existing sources configured with Automatic sampling are automatically migrated to Latest.
- Existing sources using Automatic scheduling are migrated to a randomized nightly schedule between 00:00 and 01:59 in each source's configured timezone (defaulting to UTC).
- SQL queries on Snowflake, BigQuery, and Redshift are now enabled by default without requiring opt-in preview configuration; existing query cost controls (`bigqueryMaxBytesBilled` and `snowflakeMaxEstimatedBytes`) remain unchanged.

### Removed

- The Automatic sampling strategy has been removed; Random, Latest, and All remain available.
- Automatic (adaptive) scheduling has been removed in favor of fixed cron schedules.
- The `api.cliJobs.query.previewSources` Helm value and `CLASSIFYRE_QUERY_PREVIEW_SOURCES` environment variable have been removed now that cloud warehouse SQL queries are enabled by default.

## [0.9.13] - 2026-12-01

### Added

- You can now stay signed in for up to 7 weeks (14 days idle) with **Remember me** enabled and pre-checked on sign-in, while access tokens stay 5 minutes and refresh tokens rotate on every use so replayed tokens end the session. Operators can tune these lifetimes via Helm (`iam.session.*`) or manage them directly in the Keycloak admin console (`iam.session.managed: false`).
- After a SQL query, hovering over its live tables now also shows how many bytes the source read and billed, when the source reports them.
- AI agents that run SQL over MCP now see what reading each live table cost: requests, rows, the filters sent to the source, and the bytes read and billed when the source reports them.
- You can now query Microsoft SQL Server sources with SQL, including over SQL connections and through AI agents, with the same masks and row filters as other sources. Queries check the server's certificate, which scans do not: if SQL Server's certificate is not trusted by the query workers, install one that is, or turn on **Trust server certificate** for the source.
- You can try SQL queries on Snowflake, BigQuery and Redshift as a preview, with the same masks and row filters as other sources. The previews are off by default and have not been tested on real accounts yet: an operator turns each one on with `api.cliJobs.query.previewSources`, and should use test data and set a spending limit in the warehouse first. Each BigQuery query can be billed for at most 10 GiB unless an operator changes `bigqueryMaxBytesBilled`, and `snowflakeMaxEstimatedBytes` can refuse Snowflake reads that Snowflake estimates to be too large.

### Changed

- Scans of enumerable sources (object storage, local folders, BI tools, SaaS workspaces, and custom notebooks) now discover all top-level assets up front so every table and file is immediately available for Data Query and search, while configured sampling strategies control which assets are processed and mark unsampled assets as `Skipped` on the run. Newly discovered `Skipped` files and tables are queryable immediately by `data-reader` users before their first content scan; findings-driven column masks apply once an asset has been scanned (steward and explicit column policies still apply immediately).

### Removed

- The WordPress, Slack, Notion, Email (IMAP), YouTube and Reddit connectors are removed, and the "Web & UGC" and "Social Media" groups in the source catalog go with them. On upgrade, every source of these types is deleted together with its scans, assets and findings, and the matching case evidence. Export anything you need before upgrading.

## [0.9.12] - 2026-12-01

### Added

- AI, decision, text classification and Tag detectors can now have a column sensitivity too. A finding about a whole table protects all its columns, or only the ones you list. Image detectors have no such setting.

### Changed

- Code detector findings that name no column and GLiNER2 detectors with categories only now protect whole tables according to their column sensitivity, so **if one of these already has a level, it can mask or hide more columns after you upgrade**.

### Fixed

- Visual Schema now joins Salesforce and Dynamics 365 tables on the fields that link them, including when several fields point to the same table, so objects such as Salesforce leads are no longer left unconnected. Scan these sources again to add the links.
- Data requests now show their priority, where the badge was empty.
- Messages about live changes to a case or data request now show the person's name instead of an internal ID, and no longer appear for your own changes.
- In Visual Schema, the button that reopens the table list no longer covers Undo.

### Security

- Visitors of a public workspace, and people without a role in it, no longer get the email addresses of owners and stewards; they still see their names.

## [0.9.11] - 2026-11-30

### Added

- Attio scans now include the notes written on records, which can also be queried with SQL; the token needs the note:read scope.
- You can now give regex, GLiNER2 and code detectors a column sensitivity, so columns holding your company's own sensitive values are labelled, masked or hidden like personal data. It is off by default, and lowering it needs Data reader, unmasked, on the workspace.
- HubSpot scans now cover every built-in CRM object the key can read, including activities such as calls, notes and tasks, all their properties with sensitive ones, and all lists.
- PostgreSQL sources can now store a CA certificate, so scans and SQL queries can verify servers with `verify-ca` or `verify-full` when a private certificate authority signed their certificate, as CloudNativePG does by default. Without one, `verify-full` trusts public certificate authorities, and `verify-ca` says what is missing instead of naming a file.

### Changed

- Attio sources no longer ask for an API address, TLS verification or a timeout, and CRM sources now wait up to 120 seconds for an answer by default.
- Dynamics 365 sources now sign in only with an Entra ID app registration (tenant ID, client ID, client secret); the access token option and the token URL, API version, TLS and timeout settings were removed.
- HubSpot sources now sign in with a service key or a personal access key; OAuth refresh token sign-in and the API address and portal ID settings were removed, so a source that used a refresh token needs a key.
- Salesforce sources now sign in only with a client ID and client secret (OAuth 2.0 Client Credentials); sources set up with an access token or refresh token must be given the app's Consumer Key and Secret.

### Fixed

- An unknown or revoked Attio token now fails the connection test, where it used to report success, and addresses are scanned whole with city, postcode and country.
- Findings from regex and GLiNER2 detectors in tables now show the row and column they came from.
- Dynamics 365 scans no longer fail on columns that cannot be queried, include multi-select choices, activities and notes, keep working past an hour, and the connection test names a missing application user or security role.
- Sources that need no connection settings (HubSpot, Attio, Notion, Sandbox) can be created again, where the form refused them over a field it did not show.
- Scans with a GLiNER2 detector now need less memory and no longer start more workers than fit their memory limit, which could end a scan of wide tables.
- A HubSpot key without read access now fails the connection test and names the missing scopes, where it used to report success and scan nothing.
- When a SQL query cannot connect to a PostgreSQL source, the error now gives only the reason, for every address of the host that was tried, instead of starting with the connection settings.
- A failed Salesforce connection now shows what Salesforce answered and what to change, including the right address when a browser URL was entered.
- Salesforce scans now find every report and dashboard the integration user can open, up to 200 of each; before, they found only those that user had opened recently, often none.

### Security

- SQL connections, MCP tokens and the app now stop for people who were removed from your company directory, even if they never sign in again: no later than 30 days after their last sign-in through it. Set the limit with `iam.directorySignInMaxAgeHours` (Helm) or `IAM_DIRECTORY_SIGN_IN_MAX_AGE_HOURS` (the all-in-one image). It also applies to people who are still there: owners of dashboards and agents must sign in through the directory at least that often, and anyone not seen for longer is asked to when you upgrade. Accounts created in the identity server are not affected. To end someone's access within a minute, disable their account in the identity server.
- Open pages and SQL connections now close within about three minutes when the person's access ends, so they can no longer get live updates, list tables or read rows that were already loaded. They also close when the person loses a group, and open again with the access that is left. Before, they stayed open until they were closed, disconnected or, for SQL connections, idle for too long.
- When the same personal data or secret appears in several columns of a table, every one of those columns is now classified and masked; before, only one was and the others could be read in clear. Scan your tables again in full to apply this to existing data.

## [0.9.10] - 2026-11-30

### Added

- You can now connect Salesforce, HubSpot, Microsoft Dynamics 365, and Attio directly as CRM sources — including automatic PII and secret classification, typed lineage (reports, dashboards, lists, saved views, and cross-object rollups), foreign-key relationship mapping, and live governed SQL querying across CRM tables.
- When a new release is out, **How to update** in the app shows the command for your installation (Docker or Helm), and the documentation now has step-by-step upgrade guides for both.
- Updating the Docker install is now one command, the same for everyone: `docker run --rm --pull always -v /var/run/docker.sock:/var/run/docker.sock classifyre/all-in-one:latest upgrade`. It keeps your ports, volumes, `-e` settings and other options, copies the database first, and goes back by itself if the new version does not start.

## [0.9.9] - 2026-11-28

### Fixed

- A source that had never been scanned and was set to automatic scanning never started. It now starts, and a scheduled source that missed its first run while the server was down is caught up.
- A new workspace no longer reports one source that is running: the built-in Shared datasets source is left out of source counts, and a source that has never been scanned no longer counts as running. It also no longer takes up a slot of the automatic scan limit or keeps an idle workspace awake.
- Over SQL connections, Parquet decimal, date and list columns and MySQL unsigned integers now arrive with their types instead of as text or as a smaller number type, and time columns no longer fail the query.
- CSV, TSV, JSON, JSON Lines and geospatial files in a bucket or folder can now be queried over SQL connections (Power BI, Excel, DBeaver, `psql`), with their columns and types. Run a scan after upgrading: files are read once more to record their columns.

### Security

- Personal data and secrets in `.json` files were not masked for people who read data masked. JSON files are now scanned row by row like other tables (the source's sampling strategy picks the rows), and a file whose sensitive values cannot be matched to a column is closed to masked readers. Run a scan after upgrading.

## [0.9.8] - 2026-11-28

### Fixed

- Upgrading the all-in-one Docker image no longer leaves it stuck on the setup screen: the default first sign-in is `classifyre` / `classifyre` (a temporary password) again. Volumes first created with 0.9.6 need `-e CLASSIFYRE_ADMIN_USER=admin -e CLASSIFYRE_ADMIN_PASSWORD=admin`.

## [0.9.7] - 2026-11-28

### Added

- You can now explore database tables and foreign-key relationships interactively on the Visual Schema canvas in Data Query, source data tabs, and Data Requests, with live SQL generation, auto-layout, and PNG, SVG, JSON, and DBML export. All column masking, hidden or restricted column policies, row-level filters, and access grants are enforced across the visual catalog, link discovery, and exports.

## [0.9.5] - 2026-11-27

### Changed

- TLS and certificate usage on the SQL gateway is now optional (`sqlGateway.tls.enabled` in Helm, `SQL_GATEWAY_TLS_ENABLED` in the environment). It stays enabled by default in Helm and general deployments, while the all-in-one Docker image now disables SQL gateway TLS by default so BI tools and ODBC clients can connect without downloading a certificate.

## [0.9.4] - 2026-11-26

### Added

- You can now request a governed shared dataset from a data team under Cases using a visual join canvas. Place catalog tables, draw column-to-column joins, choose columns and filters while SQL generates live, and route the request to a data-team group for review and delivery as a versioned shared dataset — with change requests, self-serve publishing when you already hold publish rights, governance notifications, and MCP tools for AI assistants.

### Changed

- Investigations now live under Cases alongside Data Requests, with a unified picker when starting new work. Existing bookmarks and notification links under /investigations/ redirect automatically to /cases/.

## [0.9.3] - 2026-11-24

### Added

- A new Data consumer role lets you give someone outside the team (an agency, an auditor, a partner department) exactly the tables or shared datasets you grant them, without showing them findings, assets, sources or activity; the app opens on the SQL page for them and only offers what they can use.
- When row filtering is on, a table's Rows step now lists the groups that may query it but would see no rows (admins included), and readers without a rule are told to ask the table's owner or a steward.
- Columns can now be restricted: hidden even from people allowed to read the table unmasked, so only the table's owners and stewards see a national ID or passport number in a table a team otherwise reads in clear.
- A new mask, "identifiers removed", keeps free-text columns such as ticket bodies and notes readable while replacing e-mail addresses, IBANs, card and phone numbers, ID numbers, passwords and access keys in every row, instead of hiding the whole column.

### Changed

- Hashed columns now ignore upper and lower case and surrounding spaces, so the same e-mail address spelt differently in two systems gets the same hash and joins; hash values shown before this release change once.

### Fixed

- BI dashboards that load several charts at once (Metabase, for example) no longer fail with "the SQL gateway is busy" while their sessions are starting.
- Columns named in camelCase, as in Salesforce and HubSpot exports (FirstName, MobilePhone), now get the same detection as their snake_case equivalents, so names are found in them and phone numbers are no longer classified as card or national ID numbers.
- Sharing a dataset now stops with a clear message when its owning group would read no rows of one of its tables because of a row filter, instead of sharing a dataset that silently leaves that table's rows out.
- Columns holding European national ID numbers (Austrian social insurance, German tax ID, PESEL and others) are now classified as sensitive, like US social security numbers, instead of as ordinary personal data.
- Tables of ODBC sources can be queried with SQL again, from the SQL page, exports and SQL connections; every such query had failed since the query engine was hardened.
- Personal data found in database and lakehouse tables is now tied to its column on tables of any size, so those columns are classified and masked by default; before, tables with more than a couple of columns were often left unmasked, and phone numbers and national IDs in small tables went undetected. Re-scan a source to classify the tables it already has.

### Security

- What a finding matched (the e-mail address, IBAN, card number or key itself, and the text around it) is now shown only to people who may read it: investigators, curators, source managers and admins, and anyone who reads that table in clear. Viewers see a finding's type, place and priority with the value hidden, on every page, in exports and to AI agents, and searching findings by their value needs the same right.

## [0.9.2] - 2026-11-23

### Changed

- Every all-in-one Docker command now also publishes the SQL connections port, `-p 5433:5433` (not 5432, which the container's own PostgreSQL holds), and the app shows that port to Power BI, Excel and `psql`. If you already published it as `-p 5432:5433`, add `-e SQL_GATEWAY_PUBLIC_PORT=5432` so the app keeps showing 5432. Turn SQL connections off with `-e SQL_GATEWAY_ENABLED=false`.
- SQL connections are now switched on by default in the Helm chart and stay on in the all-in-one Docker image. On Kubernetes the gateway runs as soon as you install, but tools cannot reach it until you set `sqlGateway.publicHost` and expose its port; set `sqlGateway.enabled: false` to run without it. The gateway pod asks for 250m CPU and 1 GiB by default, so lower `sqlGateway.resources.requests` on a small node.

### Fixed

- The "Connect a tool" button no longer flashes on and disappears on the SQL page and the Data tabs. Where SQL connections are on but have no public address yet, it stays, and the dialog, Settings → SQL connections and a table's Governance tab now say what is missing and link the setup guide for every kind of ingress.

## [0.9.1] - 2026-11-22

### Added

- Custom sources can now be queried with SQL: a notebook that defines `tables()` and `scan(table, request)` gets its tables in the SQL catalog, read live from its API on each query, with row filters and audit applied as for every other table. Columns the notebook declares as personal or secret (`Table(classify=...)`) are masked or hidden by default, `ScanRefusedError` tells people which condition a table needs, and such queries always run as a Job of their own, never in the shared query worker.
- Meilisearch indexes and Neo4j node labels and relationship types can now be queried with SQL and joined with any other table: they are read live through the source's own API, filters are sent to the source where it can apply them, and the SQL page shows how many requests and rows each live table took.

### Changed

- Scan Meilisearch and Neo4j sources again after upgrading: scans now record an index's or label's columns, and list each Neo4j relationship type as an asset of its own, which SQL needs before it can read them.
- SQL connections now refuse writes and definitions (INSERT, UPDATE, DELETE, MERGE, CREATE, COPY, DO blocks and the like) with a read-only error before they run: a SQL connection only reads, and such statements could only ever answer with empty results there.
- SQL queries (the SQL page, exports, MCP and SQL connections from BI tools) answer in about a second instead of five to ten: a warm query worker runs each query in its own process instead of starting a Kubernetes Job for it, and a query it has no room for still runs as a Job. The Helm chart deploys it by default (`queryWorker`), sizes its slots from the pod's memory and scales it on CPU. Queries of different workspaces share it safely: each query sees only its own sources' credentials and files, the worker runs on a read-only file system behind its own network policy, one query that runs out of memory fails alone, and each workspace has its own share (`queryWorker.maxActivePerWorkspace`, `queryWorker.maxOverflowJobsPerWorkspace`). One person may now run up to 100 queries at once instead of 3 (`queryWorker.maxActivePerPerson`); without the worker the limit is 20. Queries over ODBC sources still run as Jobs.

### Fixed

- A link to a tab that appears only once your permissions have loaded, such as Settings → Access, now opens that tab instead of sometimes falling back to the first one.
- Date and timestamp conditions sent to a live source now show on the SQL page as SQL writes them (`day >= DATE '2026-11-20'`), not as a bare date.
- SQL connections refuse cursor statements over your tables that they cannot serve (scrollable cursors, reading backward, cursors sent as prepared statements) with a clear error, instead of answering them with no rows; cursors now end with their transaction as in PostgreSQL, and one connection can hold at most eight open at once.
- When the SQL gateway is short of memory it now refuses new connections as busy, so tools retry, instead of being restarted and dropping every open connection.
- Metabase's query builder (table previews, filters, groupings and joins) now works over SQL connections; before, it failed with "Referenced table not found".
- Metabase and other BI tools that open several connections at once can now connect through SQL connections; before, every connection after the first was refused with "Another sign-in from here is under way".
- Excel, Power BI and other tools using the PostgreSQL ODBC driver with "Use Declare/Fetch" turned on now get the rows of their queries; before, they received empty results.
- Results read page by page over SQL connections, such as Metabase downloads and DBeaver or Tableau with a fetch size, now arrive in full; before, they could silently stop after the first page.
- SQL connections refuse statements over your tables they cannot answer, such as PREPARE/EXECUTE, CREATE TABLE … AS, COPY … TO and DO blocks, instead of answering them with no rows; behind a load balancer, the limit on connections signing in now applies to each client rather than to everyone behind the same proxy.

## [0.9.0] - 2026-11-19

### Added

- Activity now shows what a governance change changed, from the old value to the new one: who was named owner or steward and who held the role before, the status before and after certification, edited descriptions, columns, glossary terms and quality checks. Governance changes have readable names in the list. The ownership card no longer keeps its own history; Activity holds it.
- Assets and sources can have an owner, stewards and a custodian, picked from your organization's people and groups. An asset with an owner is governed. Its new Overview tab shows its owners, description, legal basis, glossary terms and a checklist of what is still missing, and its owner or steward can certify it. Owners and stewards can edit their own assets without a workspace role. The asset list can be filtered by governance status, by "Owned by me" and by "Stewarded by me".
- Columns that hold personal data are now masked for people who may query a table but should not see the real values. By default a column follows its classification on the Governance tab — personal and sensitive data masked, secrets hidden — and the table's owner or a steward can set any column to clear, masked (redacted, last four shown, hashed so it still joins, or empty) or hidden. Masks apply everywhere the table is read: the SQL page, Data tabs, exports and SQL connections, filters and joins included. A new role, Data reader, unmasked, given like Data reader on a table, a source or the workspace, reads them in clear, as do the table's owner and stewards.
- People who cannot query a table or source can now ask for it from its Data tab: they pick a group of theirs, how long they need it and say why. The table's owner (or, with no owner, its stewards; with neither, the workspace's admins) is notified and approves or declines on the Governance tab; approval gives that group an expiring Data reader grant on exactly that table or source. Someone who reads a table masked can ask to read it in clear the same way. Admins see every waiting request in Settings → Access.
- A table's Overview now lists its columns. For each one, a steward can add a business name, a description, a glossary term and a critical-data-element flag. Each column also gets a classification (personal, sensitive, secret and so on), worked out from the findings in that column; a steward confirms it or sets their own. The Overview also shows who read or exported the table in the last 30 days. Two new MCP tools read an asset's governance and set its owner.
- People now hear about the data they answer for. Someone named owner, steward or custodian of an asset or source gets a notification, as does a group named as steward or custodian. An asset's owner and stewards are notified when one of its quality rules starts failing, and when someone else certifies, deprecates or retires it. Only people with the asset-governance permission (admins and curators) can name or remove owners, stewards and custodians; owners and stewards keep everything else on their assets.
- AI agents connected over MCP can now read tables for you: the new Data tool group lists the tables you may query and runs a SELECT (`query_data`), through your own access, masked columns, row filters and limits, with every table read recorded in Activity as yours.
- A new **ODBC** source scans any database that has an ODBC driver (SQL Server, Oracle, DB2, Teradata, a data source on a mainframe): tables, views, columns, keys and a sample of real rows. You pick the driver, host, port and database (or a DSN, or a full connection string), and SQL can query those tables too, through DuckDB's ODBC extension. The Classifyre image ships the unixODBC driver manager and the PostgreSQL driver; other drivers are added to the image the scans run in.
- Assets can have data quality rules, in a new Quality step of the Governance tab. A rule counts open findings ("no personal data in the notes column") or checks what the scan recorded (the table is not empty, it was scanned in the last 24 hours). Rules are checked after every scan and on request, and every result is kept. While a rule fails, it keeps a Quality finding open with its severity; the finding resolves by itself once the rule passes again. Each asset gets a quality score weighted by severity.
- Quality rules can now check a whole table: empty, missing, invalid or duplicate values in a column (as a number of rows or a percentage), the row count, or any SQL query that returns one number. These rules run after each scan or on an hourly, daily or weekly schedule, through the same SQL engine as the SQL page. An asset's description, team, columns and quality rules can be downloaded as an Open Data Contract Standard (ODCS) contract in YAML or JSON, and a contract can be applied to fill them in, with a report of anything that was skipped.
- A table's owner or steward can now show each reader only some of its rows: on the Governance tab, step Rows, turn filtering on and give groups (or everyone) rules such as "region is one of Tirol, Salzburg". Readers without a rule see no rows; the owner and stewards see them all. Filters apply wherever the table is read — the SQL page, Data tabs, exports, SQL connections and AI agents — and only the owner or a steward can make them show more.
- Settings → General now has Scan limits for each workspace: scans running at once, automatic scans at once, and runs kept per source. Values saved there replace the Helm chart and all-in-one image settings for that workspace, apart from the installation-wide ceiling on scans running at once; leaving a field empty follows the chart or image again.
- Queries can now be shared as **shared datasets**: on the SQL page, *Share as dataset* turns a query over one or more tables into a governed dataset (`shared.<domain>.<name>`) that other groups read — on the SQL page, Data tabs, exports, SQL connections and AI agents — without any access to the tables behind it. The tables are read with the access of the dataset's owning group, checked on every read; their masks, row filters and column classification carry into the dataset and can be made stricter, never looser. Owners of those tables are told when their table is shared and can block a dataset. Each dataset has its own owner, Promoted and Certified badges, versions, column lineage, quality checks, access requests and activity, and all of them are listed under *Assets → Shared assets*. Sharing needs the new *Dataset publisher* role, or owning or stewarding every table a dataset reads. Over SQL connections a dataset reads only tables that are themselves open to SQL connections, and such a table cannot be closed while a draft or active dataset open to connections reads it: deprecate or retire the dataset first.
- BI tools and drivers can now read your tables directly: Power BI, Excel, Tableau, DBeaver, psql and any JDBC or ODBC client connect over the PostgreSQL protocol with a SQL connection made in Settings. Each connection belongs to one person and reads only what that person may query; every table read is recorded with the connection and shows in the table's Activity and Usage. A table's owner can give someone a connection for it, see which connections read it, and close it to one connection without affecting the rest; admins can revoke any connection. Connections are always encrypted, expire, and keep no password, only a verifier.
- SQL can now query Databricks (Unity Catalog Delta tables, with the source's own credentials), and JSON and geospatial files (GeoJSON, FlatGeobuf, shapefile tables) in buckets and folders. The SQL docs now list every queryable source and file format, and why the others are not.

### Changed

- The Assets page has tabs over the same asset list, each showing the columns and filters that matter there: Raw assets, Governed assets (with how often they are read and which are read most) and Shared assets (with their usage and status, each dataset labelled in the list, and filters for whether a dataset can be read now and whether it is promoted).
- Data contracts now carry each column's access: an exported contract says whether a column is shown, masked (and how) or hidden, and applying one sets it, except where it would show more than you may read yourself. Struct and list columns keep their shape when masked, with every field and element masked on its own, so a hashed field still joins. SQL queries start about a second sooner.
- Explore moved into the Assets page as its Explore tab. The map starts from the workspace's most connected assets, and the asset list under it can start from the assets with the most lineage, the most critical findings, duplicates, or links people drew. Press the compass on a row to draw it on the map, or tick several to explore them together or add them beside what the map already shows. Saved views open from the map's top bar, and old Explore links open the new tab.
- The findings and asset lists export from the same Export button as query results; they export as CSV.
- Summary cards that act as filters or tabs look the same on every page: the chosen one turns dark, with its icon in the accent colour.
- In the sidebar, Findings moved under Casework, between Investigations and Duplicate review.
- A glossary term's steward is now a person or group from your organization rather than free text. On upgrade, a steward name that matches exactly one person who has signed in is linked to that person. Any other steward text is moved into the term's notes.
- Overview is now the Dashboard, the page you land on in a workspace. It is about the data you answer for rather than findings and scans: how many assets are governed, by lifecycle, how their quality holds, who asks for access and reads them, and what waits on you. It shows your own assets or all of them, over 7, 30 or 90 days, for one source or all, and each count of assets opens exactly those assets. Findings and scans keep their summaries on their own pages, and old Overview links open the Dashboard.
- Governance now has its own tab on asset and source pages: one step at a time (ownership, description, meaning, columns, certification), with a stepper that ticks off each step as it is done. The Overview tab keeps only a short summary of owners and status. Adding glossary terms to an asset is simpler: suggested terms are added with one click, picking a search result adds it at once, and a missing term can be created on the spot. Each role now says what it allows. An asset's owner can query the tables they own without a separate grant (but not export them).
- Governed assets are no longer deleted for good. Purging a source's assets keeps the ones that have an owner, or whose source has one, and says how many it kept; deleting a source is refused while it or any of its assets has an owner. Remove the owner on the Governance tab first to delete such an asset after all.
- Adding a quality check now works like adding a source: choose what to check (column values, a SQL query, findings, or what the last scan recorded), start from a template, then fill one form that picks columns from the table and shows today's counts. A test run measures the check on the data as it is now before you save it, and shows the value, whether it passes and the query that ran. A short guide explains when checks run and what happens when one fails. Quality now shows on the assets list (with a filter for failing checks), in the asset header and on the source's Governance tab, which no longer uses steps. The Governance tab uses the full page width, with an icon for each role and a clearer certification view.
- The SQL page is now called Query data, in the sidebar and as the page's title, with what it does under the title. Connect a tool sits at the top right of the page.
- The search box of the findings and asset lists picks how it matches, semantic or exact, inside the box.
- Sandbox and Mounted Folder now sit under Other in the source catalog instead of Warehouse & Lakehouse.
- The SQL over tables limits moved from the Export & Import tab to Settings → General.

### Removed

- The live feeds for Excel Power Query, Google Sheets and BI tools are gone; findings, assets and scan assets can still be downloaded as CSV with the Download CSV button.
- The Telegram and Slack chat bots are gone, along with Settings → Chat Bots: bots stop answering, and their saved tokens, conversation history and the usage recorded for chat replies are deleted when you upgrade. The in-app Assistant and the MCP server are not affected; to reach Classifyre from your own tools, use the MCP server.
- SQLite is no longer a source of its own, and existing SQLite sources are removed along with their assets and findings. SQLite files in a bucket, a mounted folder or an upload are still read, table by table.
- Exporting and importing workspaces is gone: the Export & Import tab in Settings, creating a workspace from an archive, and the transfer endpoints and settings behind them no longer exist.

### Fixed

- A first start on an empty database no longer leaves the worker stuck: when the API and the worker both created the database at the same moment, the one that lost the race failed and never became ready.
- Live updates such as scan progress, notifications and the case board now connect through the web app's own address, so they keep working when the app is opened from another device or hostname.
- SQL queries now work on MySQL sources set to verify the server's certificate (Verify CA, Verify identity): the query checks it against the source's CA like a scan does. MySQL passwords with spaces, quotes or backslashes also connect correctly.

## [0.8.0] - 2026-11-11

### Added

- Activity now names what changed (the source, table or group at the time of the change), can be searched, sorted and paged, and reading table rows with SQL is recorded per table. Access given on a single table or source is now listed under that table's or source's name instead of "One table" or "One source".
- A table's Data tab, a source's Data tab and the SQL page now show Access and Activity for exactly that scope: who can query it, and which reads, exports and access changes touched it. Give access on a table's tab always opens just that table, and on the SQL page the whole workspace.
- You can export the whole result of a SQL query as an Excel, CSV or Parquet file, up to a million rows by default, if you may export data from the workspace.
- You can now query the rows of database, lakehouse and bucket tables with standard SQL, from a table's new Data tab or the new SQL page, and join tables across sources. Workspace admins can query straight away, and the new Data reader role gives a group access to a whole workspace, one source or a single table.
- You can now make a workspace public, read-only for everyone in its tenant and for signed-out visitors of the first tenant, with the new workspace.publish capability. This replaces the public tenant and demo mode, which are gone.
- Sources with tables now have a Data tab: query the source's tables with its table list beside the editor, give a group the Data reader role on the whole source in one step, and see who read its tables and who was given access in its Activity.

### Changed

- Chat bots now only read: a chat message has no signed-in person behind it, so the bot setting that allowed changes is gone.
- The all-in-one Docker image now asks you to sign in: open it and sign in as `classifyre` with the password `classifyre`, then change the password under Your account. Set `CLASSIFYRE_URL` when you open it at another address or port than `http://localhost:3000`.
- Giving access now uses one dialog everywhere — Settings → Access and the Data tabs of sources and tables — with the same fields: group, role, what it applies to and an optional end date. From Settings, the Data reader role (which opens SQL) can now be given on one source or one table, and access given on a Data tab can end on a date.
- Notifications now go to groups: by default to the group that owns the workspace, or to the groups chosen for each kind under Settings → Access → Who gets notifications. Marking a notification read, important or dismissed now applies to you only, and visitors of a public workspace see none.
- Visitors of a public workspace now see the SQL page with an example query and a Sign in button, so they know what signing in opens; nothing can be run, saved or exported without signing in. A source's page no longer shows who changed it last in its header.
- Sign-in is now always on: every installation runs the identity server, and every change is recorded under the name of the person who signed in. Workspaces of an installation that ran without sign-in are copied into a tenant once with `node dist/src/admin.js workspaces copy --to-tenant default --all`; MCP tokens made without sign-in no longer exist, so create new ones after signing in.
- The SQL page now works like a small IDE: Run, Format and Save sit in one toolbar above the editor, and your tables, recent queries and saved queries are in tabs beside it. Names complete as you type with access marks, a table or column from the list lands where the cursor stands, reopening a past query brings back just its SQL, and results can be searched, sorted and paged.
- A workspace's name, address, description, categories, links and picture are now edited under Settings → General inside the workspace; the gear on a workspace card opens it there.

### Removed

- The Helm value `iam.enabled` is gone, and a release that still sets it fails with a message: remove it from your values and make sure `ingress.host` or `iam.appUrl` is set. The Platform page no longer imports workspaces made without sign-in; operators use the `workspaces copy --to-tenant` command instead.

### Fixed

- Tables you cannot query now say why, whether the table cannot be read or you need the Data reader role, and each finished query records exactly the tables it read.

### Security

- A custom detector's patterns, prompts and code, and the list of AI providers, are now shown only to people who can change detectors or see the settings; visitors of a public workspace no longer see them, and a public workspace no longer sends visitors to the sign-in page on its own.
- Visitors of a public workspace, and members reading one without a role in it, no longer see its activity, its settings or how its sources are configured, and cannot use SQL; the API refuses them these too. People without the right to change sources now see a source's name, type and scans but not its configuration or notebook code.

## [0.7.4] - 2026-11-09

### Added

- With sign-in on, workspace admins manage who has access under **Settings → Access**, tenant admins manage access across the tenant on the **Tenant access** page, and new workspaces are created for an owning group you belong to. **Why can I…?** shows which grant gives you a permission, and MCP tokens show whose access they carry.
- The Helm chart now installs an identity server for sign-in (`iam`, on by default), with its own database, a first tenant and a first admin. It is reached through the web app at `/iam`, so there is no separate address to configure. Installs without `ingress.host` must set `iam.appUrl`, or turn sign-in off with `iam.enabled: false`; a sitemap is only allowed with sign-in off.
- Sign-in now looks like Classifyre: the sign-in page sits on the same animated board of evidence pins as our landing page, and the identity console and everyone's account page carry the Classifyre logo, type and colours. Operators open the identity console straight from Classifyre (**Identity console** in the account menu, and on the Platform and Tenant access pages) to add people, groups and tenants, without a port-forward; the identity server's own master realm stays closed. The workspace list now only offers the actions each person may take, the account menu shows your name everywhere, and the Access & Sign-in docs walk through the first sign-in, organizing a company with groups, and every role and right, with screenshots.
- Operators now see every tenant on a new **Platform** page: its admins, workspaces, database and any problem. They suspend and resume tenants, copy in workspaces made without sign-in, and remove the data of a tenant whose organization was deleted. Tenants, their people and groups are created in the identity server, which Classifyre only reads. Operators hold the `classifyre-operator` role, which the Helm chart gives its first admin (`iam.bootstrap.admin.operator`); they see tenants, not what is inside them. People of a suspended tenant see a page saying so.
- An installation with sign-in can now make one tenant public (`iam.public.enabled`, `iam.public.tenant` in the Helm chart). People who have not signed in browse its workspaces read-only, with **Sign in** at the top; once signed in, everyone sees only their own tenant, never the public one mixed in. Visitors cannot change anything, see who has access, or create MCP tokens, and the sitemap, now allowed with a public tenant, lists only it. It is off by default; the all-in-one Docker image still has no sign-in at all.
- The sign-in page now speaks English and German, like Classifyre: it opens in the language you were using, or your browser's, and has a language switch. Your choice there is kept on your account for the sign-in pages and emails such as a password reset.
- With sign-in on, every tenant now has a PostgreSQL database of its own, with its own login, next to a control database that holds the tenants, their access and the list of their workspaces. A tenant can be backed up, restored and deleted on its own, and a tenant whose upgrade fails is unavailable on its own while the others keep working; the Platform page shows each tenant's database and any upgrade error. The chart's database user needs `CREATEDB` and `CREATEROLE` (`iam.controlDatabase` names the control database). Installs that turned sign-in on before this move their tenants once with `node dist/src/admin.js tenants split`.
- With sign-in on (Helm `iam.enabled`), people sign in to the web app, see only the workspaces their groups give them, and find their name, tenant and **Sign out** in the account menu. People and groups are managed in the identity server, or a company directory connected to it; Classifyre only reads them and decides what they may do. Sessions renew themselves; tokens stay in server-only cookies. A signed-in instance is never offered to search engines.
- Every change in a workspace is now recorded with who made it: sources, inquiries, detectors, findings, glossary terms and cases show who created them and who changed them last, **History** lists every change to an item, and **Settings → Activity** shows the whole workspace. Changes made by agents through MCP are attributed to the token they used, and only the names of changed fields are kept, never their values.
- **Your account** in the account menu opens your own account page, in Classifyre's look: change your name, email, password and two-factor sign-in, see where you are signed in, and pick the language of the sign-in pages.

### Changed

- Items created by the autopilot are now attributed to `agent:autopilot` instead of `ai-autopilot`; existing items are converted when you upgrade. Scripts that filter on the old value need updating.
- With sign-in on, the identity server is reached through the web app at `/iam`, like every other external path; there is no separate ingress, port, or public URL for it anymore. The old `iam.publicUrl` value is gone — the address is always `<iam.appUrl>/iam`, so existing installs only need it removed from their values if they set it.
- Turning sign-in off no longer opens every tenant's workspaces to anyone: without sign-in Classifyre uses only the database of workspaces made without it, and tenants' workspaces are in their own databases, out of its reach. Turning sign-in on no longer moves existing workspaces into the first tenant either; an operator copies them in with `node dist/src/admin.js workspaces copy` in an API pod or **Bring in workspaces** on the Platform page, and can copy a workspace out of a tenant the same way. Each copy is in the tenant's activity.

### Removed

- Access is now always given to groups: the API no longer accepts a grant to one person, and grants made to one person before are removed on upgrade. Put the person in a group in the identity server and give that group access instead.

### Security

- Sign-in is harder to misuse: the identity server's own master realm can no longer be reached through crafted addresses, operators' rights in the identity console are limited to people, organizations and directories, signing out can no longer be triggered from another website, and people of a deleted tenant, or of one whose organization was replaced, now see a page that says so.

## [0.7.3] - 2026-11-03

### Added

- A custom source's notebook can now read the whole workspace — sources, assets with their metadata and findings, findings by detector, and detectors — and tag, link and give glossary meaning to assets of other sources from a new `augment_sources()` step. Every read is paged by cursor, every write records which source made it, and a later complete run retires what that source stopped asserting. The same is available to agents through new MCP tools, with two starter templates and a new guide.
- You can now scan lakehouse tables through an Iceberg REST catalog (Polaris, Snowflake Open Catalog, Unity Catalog, Nessie, Gravitino, Lakekeeper, AWS Glue, Amazon S3 Tables and BigLake metastore), a DuckLake, Trino or Starburst, Amazon Athena, Google BigQuery and Amazon Redshift.
- Scans now read Avro, ORC, Vortex and JSON Lines files row by row, open SQLite, DuckDB and GeoPackage files and scan every table inside them, and read GeoJSON and FlatGeobuf features with their coordinates as text, as well as Shapefile attribute tables.
- Table assets from Snowflake, Databricks, Hive, Dremio and the new lakehouse sources now show the table's storage format, such as Iceberg, Delta or native.

### Changed

- S3-compatible, Azure Blob Storage, Google Cloud Storage and local-folder scans now read the Delta Lake, Apache Iceberg, Apache Hudi, Apache Paimon and Lance tables they find as single table assets, with deleted rows left out, renamed columns read as one column, and each table read at its current version.
- `ctx.query_assets()` in a custom source no longer stops after 100 queries per run, can read every source when none is named, and returns each asset's id, URN and source. Every read still pages by cursor.

### Removed

- The Delta Lake and Apache Iceberg source types are gone, because bucket scans and the new Iceberg REST Catalog source read those tables; upgrading deletes any existing sources of these two types along with their assets and findings, so recreate them as a bucket or Iceberg REST Catalog source.

### Fixed

- With Automatic sampling, cloud-storage and folder scans now keep coming back to a table file larger than one slice until all of its rows are read; before, only the first slice of each file was ever scanned.
- Azure Blob Storage scans list a container's blobs reliably again with current versions of the Azure SDK.
- TSV files, `;`-separated CSV exports and CSVs with a title line above the header are now split into their real columns instead of being read as a single column, and spreadsheets with a title row above the header keep every column.
- Cross-system lineage now survives a connection change. Moving a source to another host or port left its existing assets under the old name, so lineage from another source never reached them; the next scan now renames them, and waiting arrows bind.
- E-mail addresses in a table column named "contact" are now found; the column was treated as holding only people's names.

## [0.7.2] - 2026-10-30

### Added

- Lineage now crosses from Databricks into the database behind a foreign catalog. A table built through Lakehouse Federation is traced to the real PostgreSQL, MySQL, SQL Server, Oracle or Snowflake table, column detail included, and the path carries on through that database's own views once its source is scanned. The scanning identity needs `BROWSE` on the foreign catalog and `USE CONNECTION` on the connection. Re-scan the Databricks source to pick this up.

### Fixed

- Sources on automatic sampling and automatic scheduling no longer re-scan every few minutes after they have read everything. Databases without a usable key, Neo4j labels, MongoDB and search-engine indexes are read page by page and start over at the end, and that restart was mistaken for new ground, so a finished source stayed at the one-minute catch-up pace for good. Once every table, label or index has been read once, the source now moves to the steady schedule (15 minutes, doubling while nothing new appears). If its content still differs on every scan, for example a table with a "loaded at" column, it backs off to at most every 6 hours instead of looping.
- The column lineage panel now shows functions in the order the value passes through them. `SUM(CASE …)` used to read `amount → SUM → CASE → income`; it now reads `amount → CASE → SUM → income`. The panel also follows a column up to five steps back instead of three, so a trace that crosses into another system reaches that system's own views. Column lineage from Databricks no longer says a column was copied as-is just because the names match: Unity Catalog does not report what happened in between, so those rows now read **Mapped**.
- A scan that retires a lot at once now finishes. When a source's scope changed, resolving the findings of its old assets one by one outlasted the time limit on finishing the run, so the run rolled back and retried forever. They are now resolved in batches.
- Lineage arrows now stand alone. Each one used to have a dotted "references" line drawn backwards over it, and foreign keys were doubled the same way. Arrows on the Connections tab and in Explore also read in plain words (*derived*, *view of*) instead of the internal name. Existing links clear up on the source's next scan. A link a person drew now says **Manual** under how it was known; it used to read as if a platform's catalog had reported it.

## [0.7.1] - 2026-10-29

### Fixed

- The Connections tab of a source with ten assets or fewer now shows the links between them. Before, it said "Nothing links these yet" and drew none, because every asset counted as a starting point and none as a neighbour.
- Databricks tables and views now show their column types (for example `decimal(21,2)`); before, every column came back with an empty type. When Unity Catalog saw a notebook produce a table, the lineage edge now names that notebook, so you can see which notebook wrote it. Turn on notebooks in the source's extraction options and re-scan to get both.
- MySQL and Hive views now connect to the tables and views they read from. Before, every view edge pointed at a name no scanned asset had, so the connection showed as an unresolved node and the real table or view never got its downstream. Views that read across databases and views built on other views are covered. Re-scan MySQL and Hive sources to repair existing edges.
- Tables, node labels and other catalog objects that disappear from a source are now marked as deleted, and their open findings are resolved, whichever sampling strategy the source uses. Before, only a source set to read everything ever retired anything, so dropped tables, a changed database and renamed labels stayed listed as "unchanged" forever. This applies to the SQL sources, Databricks and Neo4j; a scan that could not list part of the source retires nothing, and after you change a source's scope the old assets are retired by the second scan. Their findings from sampled rows are left as they were.

## [0.7.0] - 2026-10-28

### Fixed

- Column lineage for Postgres views is more complete and no longer wrong in four cases: views over a single table now record the columns they filter, group or sort on; views that rename a column and use it again, or use quoted mixed-case names, now get column detail instead of table-level only; views over two same-named tables in different schemas keep each table's columns apart; and columns fed through a `LATERAL` subquery are traced to the table they come from. Re-scan existing sources to refresh their column lineage.
