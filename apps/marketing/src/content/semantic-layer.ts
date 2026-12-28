import { localized } from "@site/src/content/localized";

import de from "@site/src/content/texts/de/semantic-layer.json";
import es from "@site/src/content/texts/es/semantic-layer.json";
import it from "@site/src/content/texts/it/semantic-layer.json";
import fr from "@site/src/content/texts/fr/semantic-layer.json";
import sv from "@site/src/content/texts/sv/semantic-layer.json";
import pl from "@site/src/content/texts/pl/semantic-layer.json";

/**
 * The page about metrics (the semantic layer) and business objects (the
 * ontology). The numbers were asked on the workspace `data-product-examples`
 * on 28 December 2026: refunds 195,825 €, revenue 3,377,303 €; the join that
 * counts a refund once per article makes 502,069 € of refunds. What arrives
 * in other tools was tried with the converters of the Apache Ossie project.
 */
export const en = {
  meta: {
    title: "Semantic Layer and Ontology, Open Source, on Apache Ossie",
    description:
      "What a semantic layer and an ontology are, and what they are good for: one agreed number for people, reports and AI agents, with everybody's access rights applied. Open source.",
    keywords: [
      "semantic layer",
      "what is a semantic layer",
      "ontology for business data",
      "open source semantic layer",
      "Apache Ossie",
      "Open Semantic Interchange",
      "governed metrics",
      "semantic layer for AI agents",
      "semantic layer comparison",
      "metric definitions",
    ],
    breadcrumb: "Semantic layer",
    ogTitle: "One word.\nOne number.",
  },
  hero: {
    h1: "Semantic layer: one word, one number.",
    short:
      "Two people ask for the refund rate and get two answers. A semantic layer says once what the word means, and everybody gets the same number: people, reports and AI agents.",
    showcase: "Open the live metrics",
    longer:
      "A semantic layer is the place where a company writes down what its numbers mean and how they are calculated. An ontology adds what the numbers are about: customers, orders, shops, and how they belong together. In Classifyre both are part of the open-source platform that also decides who may read which row and column. So an answer is not only the same for everybody. It is also allowed.",
    label: "Choose what happens",
    sceneLabel:
      "Two steel counters answer the same question, the refund rate. One shows 14.9 percent, the other 5.8. A card with the definition comes down between them, and both roll to 5.8 percent. Then a shutter closes one of them, because its reader may not see the amounts. At the end the definition leaves as a file for Snowflake, Databricks and Power BI.",
    question: "Refund rate?",
    askers: ["AI agent", "Report"],
    card: {
      title: "Refund rate",
      formula: "Refunds ÷ revenue",
      rule: "Each refund counts once",
      owner: "Owner: Finance",
    },
    masked: { title: "No number", why: "Amounts are masked for you" },
    file: "Definition",
    states: [
      {
        name: "Two answers",
        say: "Same tables, same question. The agent joined refunds to order lines, so an order with three articles counts its refund three times. Nothing in the tables says that this is wrong.",
      },
      {
        name: "One definition",
        say: "Somebody who knows writes the metric down once: refunds divided by revenue, each refund counted once. From then on everybody who asks gets that calculation.",
      },
      {
        name: "Your rights count",
        say: "Whoever opens this report may not see the amounts. A sum over masked values would look like a number and be wrong, so Classifyre gives none and says why.",
      },
      {
        name: "It can leave",
        say: "The definition is a file in an open format, Apache Ossie. We exported nine metrics: all nine arrived for Snowflake, seven for Databricks, five for Power BI.",
      },
    ],
    arrives: ["9 of 9", "7 of 9", "5 of 9"],
  },
  terms: {
    title: "Four words, without the fog.",
    lede: "They come up in every AI project. This is all they mean.",
    items: [
      {
        term: "Semantic layer",
        body: "The place that says what your data means, precisely enough to calculate with it. It sits between the tables and everybody who asks.",
      },
      {
        term: "Metric",
        body: "One number with its calculation, its unit and its owner. Net revenue is the sum of paid order lines in euros, without cancelled orders.",
      },
      {
        term: "Ontology",
        body: "The things your business is about, and how they belong together. An order belongs to one customer. A customer is told apart by a number.",
      },
      {
        term: "Business object",
        body: "What Classifyre calls one thing in the ontology, such as Customer or Shop. It lives in the glossary and knows which tables hold it.",
      },
    ],
    link: "What is an ontology?",
  },
  ontology: {
    title: "Which Austria do you mean?",
    lede: "Ask for sales in Austria and there are two right answers. Customers who live there bought for 1.4 million euros. Shops there sold for 2.4 million. An ontology knows the difference between a customer and a shop.",
    label: "Choose a step",
    sceneLabel:
      "Three steel discs, Customer, Order and Shop, joined by rods: an order is placed by a customer and sold in a shop. Below them stand the systems that hold them. When Austria is attached to the customer, the answer is 1.4 million euros. When it is attached to the shop, the answer is 2.4 million.",
    objects: {
      customer: "Customer",
      order: "Order",
      shop: "Shop",
      placed: "placed by",
      sold: "sold in",
      place: "Austria",
    },
    amounts: ["1.4 M €", "2.4 M €"],
    states: [
      {
        name: "The things",
        say: "Three business objects and two connections. That is already an ontology, and it is enough to start.",
      },
      {
        name: "Where they are",
        say: "Each object knows which tables hold it. An agent finds the right one by meaning, and does not have to guess from forty column names.",
      },
      {
        name: "Customers in Austria",
        say: "The country hangs on the customer. The way goes from customer to order: 1.4 million euros.",
      },
      {
        name: "Shops in Austria",
        say: "The country hangs on the shop. The way goes from shop to order: 2.4 million euros, because the web shop belongs to Austria too.",
      },
    ],
    docs: "Business objects in the docs",
  },
  rights: {
    title: "The right number, for the right person.",
    lede: "Most semantic layers know how to calculate. Classifyre also knows who is asking.",
    items: [
      {
        title: "Your access applies",
        body: "A metric is calculated from the rows and columns you may read. That holds in the app, over REST, and when an AI agent asks for you.",
      },
      {
        title: "Masked is not zero",
        body: "If an amount is masked for you, you get the reason and a way to ask for access. You never get a number that only looks right.",
      },
      {
        title: "A part says so",
        body: "If you may see one region, the answer says that it is about the rows you may read.",
      },
      {
        title: "Every answer is on record",
        body: "Who asked, when, which version of the metric, and the SQL behind it.",
      },
    ],
    imageAlt:
      "A metric in Classifyre whose amount column is masked for the reader. The page says why there is no number and what the reader can do.",
    caption: "No number, and the reason for it.",
  },
  agents: {
    title: "An AI agent is always sure. Make it right.",
    lede: "A person who does not know asks a colleague. An agent picks a calculation and sounds just as certain when it is wrong.",
    columns: ["", "It writes its own SQL", "It uses your metric"],
    rows: [
      {
        aspect: "Which orders count?",
        cells: ["It decides, and rarely says so", "The definition says so"],
      },
      {
        aspect: "How do the tables join?",
        cells: ["Guessed from column names", "By keys that were checked"],
      },
      {
        aspect: "A masked amount",
        cells: ["May end up in a sum", "No number, but the reason"],
      },
      {
        aspect: "Two people ask",
        cells: ["Maybe two answers", "One calculation, their own rows"],
      },
      {
        aspect: "Who decides what it means?",
        cells: ["The model", "Agents propose, a person publishes"],
      },
    ],
    note: "Works with Claude, ChatGPT, Copilot, Cursor and every other agent that speaks MCP.",
    docs: "Metrics for AI agents",
  },
  ossie: {
    title: "Apache Ossie: your definitions stay yours.",
    lede: "Every BI tool and every warehouse has its own place for metrics. Move to another one, and you write them again. Apache Ossie (incubating) is an open file format for them, formerly called Open Semantic Interchange (OSI). Classifyre reads and writes it.",
    factsTitle: "How well Classifyre fits",
    facts: [
      {
        stat: "3 files",
        label: "All three parts.",
        detail:
          "Metrics, the ontology, and the map that says which column holds what. In and out.",
      },
      {
        stat: "66 of 66",
        label: "The project's own compiler.",
        detail:
          "Classifyre calculates metrics with it, and it passes all of the project's test cases there.",
      },
      {
        stat: "0.3",
        label: "The current draft.",
        detail:
          "Classifyre reads and writes 0.3.0.dev0, and exports 0.1.1 for tools that only know the older one.",
      },
    ],
    stackTitle: "Four open files, one Data Product",
    stack: [
      { name: "ODPS", say: "What is this product, and whose is it?" },
      {
        name: "ODCS",
        say: "Which columns does it have, and how good are they?",
      },
      { name: "Ossie metrics", say: "How are its numbers calculated?" },
      { name: "Ossie ontology", say: "Which things is it about?" },
    ],
    docs: "What is Apache Ossie?",
    files: "Ossie files and API",
    note: "Classifyre is an independent project and not part of Apache Ossie. An exported file is a definition, not a permission: a tool that calculates by itself reads the data with its own rights.",
  },
  comparison: {
    title: "Who defines meaning, and where.",
    lede: "All of these do it well inside their own walls. The question is what happens when your data lives in more than one of them.",
    columns: [
      "Platform",
      "Open source",
      "Calculates metrics",
      "Ontology",
      "Rights on the number",
      "Apache Ossie",
    ],
    rows: [
      {
        vendor: "Classifyre",
        cells: [
          { level: "full" as const, label: "Apache-2.0, all of it" },
          { level: "full" as const, label: "Over 40 kinds of sources" },
          {
            level: "full" as const,
            label: "Business objects and their tables",
          },
          { level: "full" as const, label: "Masks, row rules, or the reason" },
          { level: "full" as const, label: "Reads and writes 0.3" },
        ],
      },
      {
        vendor: "dbt",
        cells: [
          { level: "partial" as const, label: "MetricFlow open, service paid" },
          { level: "full" as const, label: "In your warehouse" },
          { level: "missing" as const, label: "Not part of it" },
          { level: "partial" as const, label: "Those of the warehouse login" },
          { level: "partial" as const, label: "Writes 0.1.1" },
        ],
      },
      {
        vendor: "Cube",
        cells: [
          { level: "partial" as const, label: "Core open, cloud paid" },
          { level: "full" as const, label: "In its own service" },
          { level: "missing" as const, label: "Not part of it" },
          { level: "full" as const, label: "Written in the model" },
          { level: "partial" as const, label: "With a converter" },
        ],
      },
      {
        vendor: "Power BI · Microsoft Fabric",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "full" as const, label: "In Power BI and Fabric" },
          { level: "partial" as const, label: "Fabric IQ, in preview" },
          { level: "full" as const, label: "Row rules in the model" },
          { level: "partial" as const, label: "With a converter" },
        ],
      },
      {
        vendor: "Snowflake",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "full" as const, label: "In Snowflake" },
          { level: "partial" as const, label: "In preview" },
          { level: "full" as const, label: "Snowflake policies" },
          { level: "partial" as const, label: "Reads and writes 0.1.1" },
        ],
      },
      {
        vendor: "Databricks",
        cells: [
          { level: "partial" as const, label: "Parts of Unity Catalog" },
          { level: "full" as const, label: "In Databricks" },
          { level: "full" as const, label: "Unity Ontology" },
          { level: "full" as const, label: "Unity Catalog rights" },
          { level: "partial" as const, label: "With a converter" },
        ],
      },
      {
        vendor: "Palantir Foundry",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "full" as const, label: "In Foundry" },
          { level: "full" as const, label: "Objects, links and actions" },
          { level: "full" as const, label: "Per object and property" },
          { level: "partial" as const, label: "With a converter" },
        ],
      },
      {
        vendor: "Apache Gravitino",
        cells: [
          { level: "full" as const, label: "Apache-2.0" },
          { level: "partial" as const, label: "Keeps the definitions" },
          { level: "full" as const, label: "Ontologies and mappings" },
          { level: "partial" as const, label: "Experimental" },
          { level: "full" as const, label: "Reads and writes" },
        ],
      },
      {
        vendor: "OpenMetadata · DataHub",
        cells: [
          { level: "partial" as const, label: "Open core, paid cloud" },
          { level: "missing" as const, label: "Describe, do not calculate" },
          { level: "partial" as const, label: "Glossary with relations" },
          { level: "missing" as const, label: "Not in the way of a query" },
          { level: "partial" as const, label: "DataHub, with a script" },
        ],
      },
    ],
    footnote:
      "From the public documentation of the vendors, December 2026. This field changes every month: check what matters to you. The converters belong to the Apache Ossie project. Names and marks belong to their owners.",
    link: "How the platforms compare for Data Products",
  },
  limits: {
    title: "What it does not do.",
    lede: "Better you read it here than find out in month three.",
    items: [
      {
        title: "Ossie is a draft",
        body: "The format has no stable release yet, and versions do not read each other. Your definitions are kept in Classifyre's own database, so a change of the format never changes them.",
      },
      {
        title: "Not everything arrives everywhere",
        body: "Metrics that divide one total by another arrived empty in Power BI. Somebody has to write those by hand. From dbt to Classifyre metrics come along, the other way only tables do.",
      },
      {
        title: "No reasoning machine",
        body: "Classifyre does not derive new facts from rules, and it does not speak SPARQL. Business objects are there to agree on words and to find the right table.",
      },
      {
        title: "A metric belongs to one Data Product",
        body: "It can use every table of that product, but it does not reach into another one. Build a product on top of both if you need a number across them.",
      },
    ],
  },
  start: {
    title: "Start with one number.",
    steps: [
      {
        title: "Pick the one people argue about",
        body: "Refund rate, active customers, net revenue. Not all of them. One.",
      },
      {
        title: "Write down what does not count",
        body: "Cancelled orders? Tax? Returns? That is where the two answers come from.",
      },
      {
        title: "Give it an owner, and publish it",
        body: "Classifyre calculates it once before you do. Then everybody can ask for it.",
      },
    ],
    tutorial: "Your first metric, step by step",
    showcase: "Open the live metrics",
    products: "Data Products",
  },
  faq: {
    title: "Questions people ask first.",
    items: [
      {
        q: "What is a semantic layer in simple words?",
        a: "It is the place where a company writes down once what its numbers mean and how they are calculated. Reports, people and AI agents use that definition instead of writing their own, so the same question gets the same answer.",
      },
      {
        q: "What is the difference between a semantic layer and an ontology?",
        a: "The ontology says which things exist and how they belong together: an order belongs to a customer and is sold in a shop. The semantic layer also says how numbers about them are calculated. In Classifyre the ontology is made of business objects, and the calculations are metrics on Data Products.",
      },
      {
        q: "Do we need an ontology before we can define metrics?",
        a: "No. Start with one metric on one Data Product. Business objects help when several tables speak about the same thing, or when an AI agent has to find the right table by itself.",
      },
      {
        q: "Do we have to replace dbt, Power BI or the metrics in our warehouse?",
        a: "No. Keep them. You can bring metrics from dbt to Classifyre as files, and export yours for Snowflake, Databricks and Power BI. What you gain in Classifyre is that access rights and the read log apply to the number, over all connected sources.",
      },
      {
        q: "What is Apache Ossie?",
        a: "Apache Ossie (incubating) is an open file format for metrics and ontologies, developed at the Apache Software Foundation. It started in 2025 as Open Semantic Interchange (OSI). The files are YAML or JSON, and any tool may read and write them. The format is still a draft.",
      },
      {
        q: "Is Classifyre compatible with Apache Ossie?",
        a: "Yes. Classifyre imports and exports all three parts of version 0.3.0.dev0, which are the semantic model, the ontology and the mapping between them. It can export the older 0.1.1 and calculates metrics with the compiler of the Ossie project. Programs can read published definitions over a read-only API, which is in beta.",
      },
      {
        q: "How does a semantic layer help AI agents?",
        a: "An agent without definitions guesses which columns to add up and how to join tables. With a semantic layer it looks up the metric, uses the agreed calculation and names it. In Classifyre it does this over MCP with the rights of the person who asks. It can propose metrics, but only a person can publish them.",
      },
      {
        q: "Is the semantic layer part of the open-source version?",
        a: "Yes. Metrics, business objects, the Ossie import and export, REST and MCP are all part of Classifyre under Apache-2.0. There is no paid edition.",
      },
    ],
  },
} as const;

type Widen<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? readonly Widen<U>[]
    : T extends object
      ? { [K in keyof T]: Widen<T[K]> }
      : T;

type Level = "full" | "partial" | "missing";

export type SemanticLayerCopy = Omit<Widen<typeof en>, "comparison"> & {
  comparison: Omit<Widen<typeof en.comparison>, "rows"> & {
    rows: readonly {
      readonly vendor: string;
      readonly cells: readonly {
        readonly level: Level;
        readonly label: string;
      }[];
    }[];
  };
};

export const getSemanticLayerCopy = localized<SemanticLayerCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});
