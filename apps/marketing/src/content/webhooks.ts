import { localized } from "@site/src/content/localized";

import de from "@site/src/content/texts/de/webhooks.json";
import es from "@site/src/content/texts/es/webhooks.json";
import it from "@site/src/content/texts/it/webhooks.json";
import fr from "@site/src/content/texts/fr/webhooks.json";
import sv from "@site/src/content/texts/sv/webhooks.json";
import pl from "@site/src/content/texts/pl/webhooks.json";

/**
 * The page about webhooks. The story happened on the workspace
 * `data-product-examples` on 30 December 2026: 60 invoices without a due date,
 * 13 Data Products unhealthy and healthy again within half a minute. The words on
 * the cards are the ones of the chat messages (`webhookChat` in the API).
 */
export const en = {
  meta: {
    title: "Webhooks for Data Governance: Slack, Teams, SIEM, Tickets",
    description:
      "Signed webhooks for scans, incidents, access and data reads. To Slack, Teams, Telegram, Discord or your own tools, tried again for more than a day. Open source, with a comparison.",
    keywords: [
      "data governance webhooks",
      "data quality alerts Slack",
      "data incident webhook",
      "Standard Webhooks",
      "data catalog webhooks",
      "Microsoft Teams data alerts",
      "SIEM data access log",
      "webhook signature verification",
      "webhook retry",
      "open source data governance",
    ],
    breadcrumb: "Webhooks",
    ogTitle: "Something happens.\nYour tools know.",
  },
  hero: {
    h1: "Webhooks: something happens, your tools know.",
    short:
      "A scan fails, an incident opens, somebody gets access. Classifyre sends a message at that moment: to Slack or Teams, to your ticket system, to your security log. And when one of them is down, it tries again.",
    docs: "Set one up",
    longer:
      "A webhook is an address that a program calls when something has happened. You don't have to look, and no script has to ask every five minutes. In Classifyre you choose where the message goes, from which workspaces, and which events are worth it. Every message to your own tools is signed, so they know it's really from Classifyre. Everything on this page is part of the open-source version.",
    label: "Follow one message",
    sceneLabel:
      "A steel tube post. A card that says incident opened drops into a capsule. Two steel jaws put a green seal around it. Four capsules shoot up glass tubes to four stations: Slack, tickets, security log and automation. The security log is closed, so its capsule falls back and waits under a clock: five seconds, five minutes, thirty minutes, two hours. Then the shutter opens and the capsule arrives.",
    card: {
      title: "Incident opened",
      subject: "Data Product is not healthy",
    },
    seal: "Signed",
    stations: ["Slack", "Tickets", "Security log", "Automation"],
    shut: "Closed",
    waits: ["5 sec", "5 min", "30 min", "2 hours"],
    states: [
      {
        name: "It happens",
        say: "Sixty invoices arrive without a due date. Thirteen Data Products read that table, so Classifyre opens one incident. That's one event, and it goes into a capsule.",
      },
      {
        name: "Signed",
        say: "Every message to your own tools gets a number, the time and a signature. The receiver can check who sent it, and that nobody changed a letter on the way.",
      },
      {
        name: "Sent",
        say: "It goes to everybody who asked for this kind of event, usually within seconds. Each webhook has its own queue, so a slow one never holds up the others.",
      },
      {
        name: "One is closed",
        say: "The security log is down for maintenance. The message waits and knocks again: after 5 seconds, 5 minutes, half an hour, two hours. Up to eight times, over about 28 hours.",
      },
      {
        name: "Delivered",
        say: "The log is back, and the message arrives with the same number as on the first try. Was it down for longer? Then one click sends everything it missed.",
      },
    ],
  },
  flood: {
    title: "One mistake. How many messages?",
    lede: "This happened on our own workspace. One import lost the due dates of sixty invoices, and the thirteen Data Products that read them became unhealthy at once.",
    label: "Choose what the channel hears",
    sceneLabel:
      "A steel tray under a sign that says Slack, with a counter. Twenty-six small capsules fall into it, thirteen with a red band and thirteen with a green one. The floor opens and they drop out. Then one large capsule lands with a card: incident opened. A second one follows: incident resolved, all 13 are healthy. The counter says two.",
    channel: "Slack",
    opened: {
      title: "Incident opened",
      subject: "Data Product is not healthy",
    },
    resolved: { title: "Incident resolved", subject: "All 13 are healthy" },
    states: [
      {
        name: "Every change",
        say: "Send every change of health, and the channel gets 26 messages: thirteen products become unhealthy, thirteen become healthy again. After a week like that, nobody reads the channel.",
      },
      {
        name: "Only incidents",
        say: "Send incidents instead, and it's one message. It says what is wrong and how urgent it is, and its link shows everything that is affected.",
      },
      {
        name: "Resolved",
        say: "Somebody fixes the import, the checks pass, and the incident closes itself. The second message says so, and it names all thirteen. Now everybody can go home.",
      },
    ],
    docs: "How automatic incidents work",
  },
  events: {
    title: "What you can hear about.",
    lede: "More than 60 kinds of events in 12 groups. Take a whole group, or only the one you need.",
    items: [
      {
        term: "Incidents",
        body: "Opened, escalated, resolved, reopened. With everything that is affected.",
      },
      {
        term: "Scans and workflows",
        body: "Failed, and working again. Also when a scan suddenly finds many more names or passwords than usual.",
      },
      {
        term: "Data Products",
        body: "Proposed, approved, published, unhealthy, retired. The teams that build on them hear it early.",
      },
      {
        term: "Access",
        body: "Who asked, who agreed, who got which right, and who lost it again.",
      },
      {
        term: "Reads",
        body: "Every query and every export: who read which tables, and how many rows came back. Made for the security log.",
      },
      {
        term: "AI agents",
        body: "What an agent finished, where it failed, and what it wants you to decide.",
      },
    ],
    link: "Every event, with an example",
  },
  verify: {
    title: "Anybody can knock.",
    lede: "An address on the internet gets mail from strangers. So your side checks the seal before it opens anything. The rules are an open standard, Standard Webhooks, with ready-made code for Python, Node, Go and others.",
    label: "Choose a message",
    sceneLabel:
      "A steel gate over a conveyor belt with the sign: checks the signature. A capsule with a green seal rolls up, a light reads it, the gate says genuine and lets it through. The next one looks the same, but its content was changed: the gate shows red and an arm pushes it off the belt. The third is an old copy, and it's pushed off too.",
    gate: "Checks the signature",
    verdicts: ["Genuine", "Changed", "Too old"],
    states: [
      {
        name: "Genuine",
        say: "The signature fits the number, the time and the text. Your program opens it and gets to work.",
      },
      {
        name: "Changed",
        say: "It looks the same from outside. But somebody changed the text on the way, so the signature no longer fits. Off the belt.",
      },
      {
        name: "Sent again by a stranger",
        say: "Somebody recorded a real message and sends it once more, an hour later. The signature is right, but the time is signed too, and five minutes is the limit.",
      },
    ],
    docs: "Check a signature, with code",
  },
  safe: {
    title: "What leaves the house.",
    lede: "A message to the outside is also a way out. So these rules can't be switched off.",
    items: [
      {
        title: "No data in the message",
        body: "It holds names, counts and a link. Never a value a detector found, never a password, never a row of your tables. Who follows the link has to sign in.",
      },
      {
        title: "Nobody sends what they can't see",
        body: "To send an event, you need the right to see it, in every workspace the webhook covers. Creating webhooks is a right of its own.",
      },
      {
        title: "It names the person",
        body: "“Ines Kovac approved the request”, and for an agent, which agent. That helps, but it is a name, so think of who reads the channel.",
      },
      {
        title: "Your network stays closed",
        body: "Webhooks reach public addresses only, until an operator allows your own network. Addresses where cloud servers keep their secrets are always refused.",
      },
      {
        title: "No AI agent can open one",
        body: "Webhooks can't be created over MCP. A new way out of the house is made by a person.",
      },
    ],
    link: "Security and operations",
  },
  comparison: {
    title: "How others do it.",
    lede: "Nearly every platform can write to Slack. The differences show when something goes wrong: can you check who sent it, and what happens while your side is down?",
    columns: [
      "Platform",
      "Open source",
      "What it sends",
      "Slack and Teams",
      "Signed for your tools",
      "When your side is down",
    ],
    rows: [
      {
        vendor: "Classifyre",
        cells: [
          { level: "full" as const, label: "Apache-2.0, all of it" },
          { level: "full" as const, label: "Over 60 events, reads too" },
          { level: "full" as const, label: "Also Telegram and Discord" },
          { level: "full" as const, label: "Standard Webhooks" },
          { level: "full" as const, label: "8 tries in 28 hours, then replay" },
        ],
      },
      {
        vendor: "OpenMetadata",
        cells: [
          { level: "partial" as const, label: "Core open, cloud paid" },
          {
            level: "full" as const,
            label: "Catalog changes, tests, pipelines",
          },
          { level: "full" as const, label: "Also Google Chat" },
          { level: "full" as const, label: "HMAC, or OAuth" },
          { level: "partial" as const, label: "Lists what failed, for 7 days" },
        ],
      },
      {
        vendor: "DataHub",
        cells: [
          { level: "partial" as const, label: "Core open, cloud paid" },
          { level: "partial" as const, label: "A stream that your code reads" },
          { level: "full" as const, label: "In the cloud, or with your code" },
          { level: "missing" as const, label: "Nothing documented" },
          { level: "partial" as const, label: "Tries again if you set it up" },
        ],
      },
      {
        vendor: "Atlan",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "full" as const, label: "Assets, tags, workflows" },
          { level: "full" as const, label: "Both" },
          { level: "partial" as const, label: "Sends a secret, no signature" },
          { level: "missing" as const, label: "Nothing documented" },
        ],
      },
      {
        vendor: "Collibra",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "What your workflows send" },
          { level: "full" as const, label: "Both" },
          { level: "missing" as const, label: "Nothing documented" },
          {
            level: "partial" as const,
            label: "Chat waits when it is throttled",
          },
        ],
      },
      {
        vendor: "Immuta",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "full" as const, label: "Users, policies, requests" },
          { level: "full" as const, label: "Both" },
          { level: "full" as const, label: "HMAC" },
          { level: "partial" as const, label: "History, sent again by hand" },
        ],
      },
      {
        vendor: "Monte Carlo",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "Alerts and their changes" },
          { level: "full" as const, label: "Also PagerDuty" },
          { level: "full" as const, label: "HMAC, if you set a secret" },
          { level: "missing" as const, label: "Nothing documented" },
        ],
      },
      {
        vendor: "Databricks",
        cells: [
          { level: "partial" as const, label: "Parts of Unity Catalog" },
          { level: "partial" as const, label: "Jobs, SQL alerts, requests" },
          { level: "full" as const, label: "Also PagerDuty" },
          { level: "partial" as const, label: "Password or OAuth" },
          { level: "missing" as const, label: "Nothing documented" },
        ],
      },
      {
        vendor: "Snowflake",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "What your SQL sends" },
          { level: "full" as const, label: "Also PagerDuty and Jira" },
          { level: "missing" as const, label: "Only sends to those services" },
          { level: "missing" as const, label: "Nothing documented" },
        ],
      },
      {
        vendor: "Microsoft Purview",
        cells: [
          { level: "missing" as const, label: "Closed" },
          { level: "partial" as const, label: "Audit log to Event Hubs" },
          { level: "missing" as const, label: "Nothing documented" },
          { level: "missing" as const, label: "Nothing documented" },
          { level: "partial" as const, label: "Event Hubs keeps 1 to 7 days" },
        ],
      },
    ],
    footnote:
      "From the public documentation of the vendors, December 2026. “Nothing documented” means that we found nothing there, so ask the vendor. Names and marks belong to their owners.",
    link: "How the platforms compare for Data Products",
  },
  limits: {
    title: "What it does not do.",
    lede: "Better you read it here than find out at three in the morning.",
    items: [
      {
        title: "A message can come twice",
        body: "We killed the sender in the middle of its work. The message came again a minute later, with the same number. Nothing is lost, but your program has to look at the number.",
      },
      {
        title: "The order can change",
        body: "If one message has to wait, a later one can overtake it. Each one carries the time it happened, so sort by that.",
      },
      {
        title: "No summary once a day",
        body: "Every event is a message of its own, at the moment it happens. If a channel gets too loud, choose fewer events.",
      },
      {
        title: "Chat messages are not signed",
        body: "Slack, Teams, Telegram and Discord don't check signatures. There the secret address is the protection, and Classifyre never shows it again once it is saved.",
      },
    ],
  },
  start: {
    title: "Start with one channel.",
    steps: [
      {
        title: "Choose where it goes",
        body: "Slack, Teams, Telegram, Discord, or an address of your own.",
      },
      {
        title: "Take only the incidents",
        body: "You can always add more. A quiet channel gets read.",
      },
      {
        title: "Send a test",
        body: "Then switch your receiver off for ten minutes, and watch the message come anyway.",
      },
    ],
    docs: "Set up a webhook",
    chat: "Chat apps",
    incidents: "Incidents",
  },
  faq: {
    title: "Questions people ask first.",
    items: [
      {
        q: "What is a webhook in simple words?",
        a: "An address that a program calls when something has happened. Instead of asking “is there anything new?” every few minutes, your tool gets a message at the moment it matters.",
      },
      {
        q: "Can Classifyre send alerts to Slack and Microsoft Teams?",
        a: "Yes, and to Telegram and Discord. The messages are formatted, name what is affected and who did it, and link back to Classifyre. You choose their language for each webhook, out of seven.",
      },
      {
        q: "What happens when our system is down?",
        a: "Classifyre tries up to eight times over about 28 hours, with longer and longer waits. After that you can send everything it missed with one click. While you do maintenance, you can also pause a webhook: its messages wait until you resume it.",
      },
      {
        q: "How do we know that a message really comes from Classifyre?",
        a: "Messages to your own tools are signed with the open standard Standard Webhooks, using HMAC-SHA256 over the number, the time and the content. There are libraries for many languages, and the documentation shows the code. You can change the secret without losing a message.",
      },
      {
        q: "Does a webhook contain personal data from our tables?",
        a: "It never contains values, rows or passwords from your data. It does contain names of things in your workspace and the name of the person who did something, so choose the receivers with that in mind.",
      },
      {
        q: "Can we send the log of who read which data to our SIEM?",
        a: "Yes. The read event says who read which tables, and how many rows came back. It works with any SIEM that accepts HTTPS requests.",
      },
      {
        q: "Does it work with tools inside our own network?",
        a: "Yes, when an operator allows it with one setting. By default webhooks reach public addresses only, so that nobody can use them to look around inside your network.",
      },
      {
        q: "Are webhooks part of the open-source version?",
        a: "Yes. All events, all destinations, signatures, the delivery log and replay are part of Classifyre under Apache-2.0. There is no paid edition.",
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

export type WebhooksCopy = Omit<Widen<typeof en>, "comparison"> & {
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

export const getWebhooksCopy = localized<WebhooksCopy>(en, {
  de,
  es,
  it,
  fr,
  sv,
  pl,
});
