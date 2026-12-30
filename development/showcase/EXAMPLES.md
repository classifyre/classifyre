# Data Product Examples

The workspace `data-product-examples`: 48 Data Products of one outdoor retailer, from a
one-table `SELECT` to a model trained on Spark. Each name says what it is, each description
says what one row is, **why it is built like this** and which one to open next. It stands
beside the older workspace `data-products`, which tells one story (consent, versions, health)
instead of teaching the techniques.

- Definition of every product: [`setup/examples_products.py`](setup/examples_products.py)
- Notebooks of the workflows: [`setup/workflows/`](setup/workflows)
- Workspace, rights, steps and checks: [`setup/examples.py`](setup/examples.py)
- The data: [`seed/examples.py`](seed/examples.py), the dbt project [`seed/dbt/bergfeld_finance`](seed/dbt/bergfeld_finance)

## Look at it

Open `/data-product-examples/data-products?built=live_sql&sort=name` and read from SQL 01 on.
Without signing in you see everything except rows. To query, sign in as one of these people
(the setup's shared password, see `README.md`):

| Person         | What they show                                                                             |
| -------------- | ------------------------------------------------------------------------------------------ |
| `ana.petrovic` | an analyst: reads the products, no raw table                                               |
| `lea.winkler`  | runs a shop in Austria: SQL 16 shows her Austria only, and she was given the energy meters |
| `oliver.grant` | UK sales: the same table, UK rows only                                                     |
| `pavel.dvorak` | an outside consultant: asked for customer rows, was refused, reads why                     |
| `ruth.keller`  | the auditor: her request for the monthly close still waits for an answer                   |
| `iris.falkner` | the data scientist who writes the Python workflows                                         |
| `markus.ebner` | owns finance and answers requests for its tables                                           |

Eleven sources feed it: three PostgreSQL databases (one with dbt views, tables, an incremental
table and a materialized view), three Iceberg namespaces, two S3 buckets with Delta, Parquet,
Avro, JSON lines and CSV, DuckLake, Azure Blob, and a weather web service read by a few lines of Python.

## The products

### SQL, calculated on every read

| Data Product                                                         | Tables | Versions | Owner         |
| -------------------------------------------------------------------- | ------ | -------- | ------------- |
| SQL 01 · Simple Select: Supplier Invoices                            | 1      | 3        | markus.ebner  |
| SQL 02 · Filter and Calculate: Overdue Invoices                      | 1      | 2        | markus.ebner  |
| SQL 03 · Inner Join: Invoices with Supplier, Cost Center and Account | 1      | 2        | markus.ebner  |
| SQL 04 · Left Join: Article Ratings, Unrated Articles Included       | 1      | 2        | felix.auer    |
| SQL 05 · Count and Group By: Orders per Month                        | 1      | 3        | felix.auer    |
| SQL 06 · Subquery: Invoices over Twice the Supplier's Average        | 1      | 1        | markus.ebner  |
| SQL 07 · Common Table Expressions: Budget against Actuals            | 1      | 2        | markus.ebner  |
| SQL 08 · Window Functions: Best Sellers per Category                 | 1      | 2        | felix.auer    |
| SQL 09 · Self Join: Invoices Paid Twice                              | 1      | 1        | markus.ebner  |
| SQL 10 · Union: All Money In and Out                                 | 1      | 1        | markus.ebner  |
| SQL 11 · Pivot: Costs by Quarter                                     | 1      | 1        | markus.ebner  |
| SQL 12 · As-of Join: Orders in Euros at the Rate of the Day          | 1      | 2        | felix.auer    |
| SQL 13 · Nested JSON: What Customers Write in Reviews                | 1      | 1        | felix.auer    |
| SQL 14 · Cohort Analysis: Customer Retention                         | 1      | 1        | clara.hofer   |
| SQL 15 · Recursive Query: Profit and Loss as a Tree                  | 1      | 1        | markus.ebner  |
| SQL 16 · Row Rules: One Dashboard, Every Shop Its Own Rows           | 1      | 1        | felix.auer    |
| SQL 17 · Eight Systems in One Join: The Journey of an Order          | 1      | 1        | jakob.lindner |
| SQL 18 · Product on Products: Finance Cockpit                        | 3      | 1        | markus.ebner  |

### Built outside Classifyre

| Data Product                                                   | Tables | Versions | Owner         |
| -------------------------------------------------------------- | ------ | -------- | ------------- |
| Built outside 01 · Database View: Open Supplier Invoices       | 1      | 1        | jakob.lindner |
| Built outside 02 · dbt View: Invoices in Euros                 | 1      | 1        | jakob.lindner |
| Built outside 03 · dbt Table: Monthly Close                    | 1      | 1        | jakob.lindner |
| Built outside 04 · dbt Incremental Table: Supplier Spend       | 1      | 2        | jakob.lindner |
| Built outside 05 · Materialized View: Costs per Cost Center    | 1      | 1        | jakob.lindner |
| Built outside 06 · Iceberg Table: Demand Plan for Next Quarter | 1      | 1        | jakob.lindner |
| Built outside 07 · Delta Table: Web Shop Visits per Hour       | 1      | 1        | jakob.lindner |
| Built outside 08 · Parquet File: Partner Settlements           | 1      | 1        | jakob.lindner |
| Built outside 09 · DuckLake Table: Loyalty Points              | 1      | 1        | jakob.lindner |
| Built outside 10 · CSV on Azure: Energy Meters of the Shops    | 1      | 2        | petr.novotny  |

### Workflows

| Data Product                                                     | Tables | Versions      | Owner         |
| ---------------------------------------------------------------- | ------ | ------------- | ------------- |
| Workflow 01 · Copy One Table: Cost Centers                       | 1      | one per table | jakob.lindner |
| Workflow 02 · SQL Inside: Revenue per Shop and Month             | 1      | one per table | jakob.lindner |
| Workflow 03 · Data Cleaning: One Supplier, Many Spellings        | 2      | one per table | jakob.lindner |
| Workflow 04 · Two Results from One Run: Margins                  | 2      | one per table | jakob.lindner |
| Workflow 05 · Data from an API: Official Exchange Rates          | 1      | one per table | jakob.lindner |
| Workflow 06 · Regression: Does Rain Sell Jackets?                | 2      | one per table | iris.falkner  |
| Workflow 07 · Forecast: Revenue for the Next Eight Weeks         | 2      | one per table | iris.falkner  |
| Workflow 08 · Machine Learning: Customer Segments                | 2      | one per table | iris.falkner  |
| Workflow 09 · Anomaly Detection: Journal Entries Worth a Look    | 2      | one per table | iris.falkner  |
| Workflow 10 · Network Analysis: Bought Together                  | 2      | one per table | iris.falkner  |
| Workflow 11 · Optimisation: The Cheapest Way to Fill the Shelves | 3      | one per table | iris.falkner  |
| Workflow 12 · Monte Carlo Simulation: Will the Money Last?       | 3      | one per table | iris.falkner  |
| Workflow 13 · Working Days: Which Courier Is Slow?               | 2      | one per table | jakob.lindner |

### Workflows on Spark

| Data Product                                     | Tables | Versions      | Owner         |
| ------------------------------------------------ | ------ | ------------- | ------------- |
| Spark 01 · First Job: Visits per Day             | 1      | one per table | jakob.lindner |
| Spark 02 · Spark SQL: Where Visitors Give Up     | 2      | one per table | jakob.lindner |
| Spark 03 · Spark and scikit-learn: Who Will Buy? | 2      | one per table | iris.falkner  |
| Spark 04 · Join: What Is Left in the Basket?     | 1      | one per table | jakob.lindner |

### Metrics

| Data Product                                           | Tables | Versions                      | Owner        |
| ------------------------------------------------------ | ------ | ----------------------------- | ------------ |
| Metrics 01 · One Table: Sales Numbers                  | 1      | one per change of the metrics | felix.auer   |
| Metrics 02 · Formulas: Budget Used and Days Until Paid | 3      | one per change of the metrics | markus.ebner |
| Metrics 03 · Star Model: The Whole Retail Business     | 7      | one per change of the metrics | felix.auer   |

Two things come from files of other tools, in the format of Apache Ossie (`setup/ossie/`, step
`imports`): the business objects around an SAP business partner, an example of the Ossie project,
and three metrics of a dbt project (units sold, orders, pieces per order), now part of Metrics 03.

## Build it

```bash
./seed.sh examples dataproducts                 # the data, and dbt
setup/iam.sh                                    # people and groups
./run.sh examples.py                            # everything, about half an hour: workflows run one at a time
./run.sh examples.py sql outside                # or single steps
ONLY=sql_05,workflow_07 ./run.sh examples.py sql workflows   # or single products
RERUN=1 ONLY=workflow_07 ./run.sh examples.py workflows      # run a workflow again
./run.sh examples.py results                      # after that: clear names of shops and articles in the new results
./run.sh examples.py check                      # every table, every example query, every refusal
```

Rerunning is safe: products that exist get their texts brought up to date, versions are only
published when they are missing. The Spark products need `development/spark-connect` in the same
cluster (`SPARK_NAMESPACE` says where, `classifyre-dev` if you leave it out). `WEB_URL` sets the address in the workspace's links.

Before a notebook or a query goes into the workspace, try it on your machine, without the stack:

```bash
cd setup && uv run --with "duckdb>=2.0.1,pyarrow,pandas==2.3.3,polars==1.44.2,statsmodels==0.15.0,scikit-learn==1.10.0,networkx==3.7,scipy==1.18.1,rapidfuzz==4.0.1,httpx" \
  python examples_dry.py show workflow_11       # part of a slug; `show` prints the results
```

## Read it from outside

```bash
./run.sh examples.py connections                # logins of Ana and Vera, written to out/
clients/examples_sql.sh                         # psql, and over JDBC what SQL Workbench/J or DBeaver do
uv run --with httpx clients/examples_metabase.py   # Metabase: four questions and a dashboard
```

A login reaches the products it was made for and nothing else, and gives at most 10,000 rows per
query to people who may not export. The header of
[`clients/examples_metabase.py`](clients/examples_metabase.py) says how to start Metabase.

## Break it

[`setup/incidents.py`](setup/incidents.py) makes things go wrong for real, waits for the incident that opens by
itself, checks what [the docs](../../apps/documentation/docs/investigations/automatic.mdx) promise, and repairs it.

```bash
development/showcase/run.sh incidents.py outage       # the weather service stops: source, workflow, Data Product
development/showcase/run.sh incidents.py password     # a new password for the login four sources share
development/showcase/run.sh incidents.py import       # the nightly import loses the due dates of 60 invoices
development/showcase/run.sh incidents.py leak         # an export with personal data appears in accounting
development/showcase/run.sh incidents.py address      # a web service moves, one workflow stops alone
development/showcase/run.sh incidents.py list         # what there is now
```

One at a time, three to six minutes each: failures within an hour may share an incident, on purpose. With
`PAUSE=1` a scenario stops while everything is broken, so you can look at the board; `repair` puts the servers,
passwords and rows back. The workspace scans one source at a time, so `password` takes the longest.

## For the blog update

Not written yet, on purpose. What the workspace has to tell, with the page that shows it:

1. **A name can teach.** "SQL 05 · Count and Group By: Orders per Month" says technique and content.
   The glossary links the products that use the same technique.
2. **Versions with a reason.** SQL 01: a new column (1.1.0) replaces the old version, a renamed column
   (2.0.0) runs beside it. SQL 07: a patch corrects the currency and nobody changes a query. Built outside 10:
   a column nobody should trust is taken out.
3. **Not everything can be certified.** Built outside 03 has no badge, because nothing records where a dbt
   table comes from. Built outside 05, a materialized view with the same data, has one.
4. **Masks travel, and so do mistakes.** The detector took article and shop names for names of people. One
   decision at the source cleared them in every product, workflow and dashboard at once.
5. **An honest "no".** Workflow 06 finds no proof that rain sells jackets. Workflow 07 prints how wrong its
   forecast was, and in three of four countries a plain average was better.
6. **One question, three answers.** SQL 16 is one table: Lea sees Austria, Oliver the UK, Ana all of it.
7. **Any PostgreSQL client.** psql, JDBC and Metabase read the same products with the same masks, and are
   refused the raw tables.
8. **The numbers finance asks for.** Metrics 02 divides spend by budget without joining the two tables.

Pictures worth taking: the list filtered to SQL and sorted by name, the canvas of SQL 17 (eight systems),
the versions of SQL 01, the glossary map, the notebook of Workflow 11, the Metabase dashboard.

The company, its people and all figures are generated. Say "a typical setup", never "a customer".
Before publishing, check every number again on the workspace that is shown.
