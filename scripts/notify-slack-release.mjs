#!/usr/bin/env node
// Formats a CHANGELOG.md release section as Slack Block Kit JSON and posts it
// to an Incoming Webhook (SLACK_WEBHOOK_URL).
// Usage:
//   SLACK_WEBHOOK_URL=... node scripts/notify-slack-release.mjs <version>
//     [--repo <owner/repo>] [--notes-file <path>] [--changelog <path>] [--dry-run]

import fs from "node:fs";

const FALLBACK_NOTE = "_No user-facing changes in this release._";
const MAX_SECTION_CHARS = 2800;

function parseArgs(argv) {
  const opts = {
    version: null,
    repo: process.env.GITHUB_REPOSITORY || "classifyre/classifyre",
    notesFile: null,
    changelog: "CHANGELOG.md",
    dryRun: false,
  };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--repo") opts.repo = argv[++i];
    else if (arg === "--notes-file") opts.notesFile = argv[++i];
    else if (arg === "--changelog") opts.changelog = argv[++i];
    else if (arg.startsWith("--")) {
      console.error(`Unknown flag: ${arg}`);
      process.exit(2);
    } else positional.push(arg);
  }
  opts.version = positional[0] ?? null;
  return opts;
}

function extractSection(changelog, version) {
  if (!fs.existsSync(changelog)) return null;
  const text = fs.readFileSync(changelog, "utf8").replace(/\r\n/g, "\n");
  const start = text.indexOf(`## [${version}]`);
  if (start === -1) return null;
  const rest = text.slice(start);
  const next = rest.slice(1).search(/^## \[/m);
  return (next === -1 ? rest : rest.slice(0, next + 1)).trimEnd();
}

function markdownToSlackMrkdwn(markdown) {
  // Drop the top-level "## [version] - date" heading; the header block carries it.
  const withoutTopHeading = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^## \[[^\]]+\][^\n]*\n*/, "")
    .trim();

  if (!withoutTopHeading) return FALLBACK_NOTE;

  // Escape Slack mrkdwn special characters first, then convert Markdown syntax.
  let text = withoutTopHeading
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Markdown links [label](url) -> Slack <url|label>
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, "<$2|$1>");

  // Bold **text** -> *text*
  text = text.replace(/\*\*([^*]+)\*\*/g, "*$1*");

  // Subheadings "### Added" -> "*Added*"
  text = text.replace(/^###\s+(.+)$/gm, "*$1*");

  // Bullets "- item" -> "• item"
  text = text.replace(/^- /gm, "• ");

  // Collapse excess blank lines
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  if (text.length > MAX_SECTION_CHARS) {
    const cut = text.lastIndexOf("\n", MAX_SECTION_CHARS);
    const sliceAt = cut > 0 ? cut : MAX_SECTION_CHARS;
    text = `${text.slice(0, sliceAt).trimEnd()}\n\n… _See the full release notes on GitHub._`;
  }

  return text;
}

function buildPayload({ version, repo, notes }) {
  const tag = `v${version}`;
  const releaseUrl = `https://github.com/${repo}/releases/tag/${tag}`;
  const changelogUrl = `https://github.com/${repo}/blob/${tag}/CHANGELOG.md`;
  const mrkdwn = markdownToSlackMrkdwn(notes);

  return {
    text: `Classifyre ${tag} released — ${releaseUrl}`,
    unfurl_links: false,
    unfurl_media: false,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `Classifyre ${tag} released`,
          emoji: false,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: mrkdwn,
        },
      },
      {
        type: "divider",
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `<${releaseUrl}|GitHub Release>  •  <${changelogUrl}|Full Changelog>`,
          },
        ],
      },
    ],
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.version || !/^\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(opts.version)) {
    console.error(
      "Usage: node scripts/notify-slack-release.mjs <major.minor.patch[-prerelease]> [--repo <owner/repo>] [--notes-file <path>] [--changelog <path>] [--dry-run]",
    );
    process.exit(2);
  }

  let notes;
  if (opts.notesFile) {
    notes = fs.readFileSync(opts.notesFile, "utf8");
  } else {
    notes = extractSection(opts.changelog, opts.version) ?? FALLBACK_NOTE;
  }

  const payload = buildPayload({
    version: opts.version,
    repo: opts.repo,
    notes,
  });

  if (opts.dryRun) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    return;
  }

  const webhookUrl = process.env.SLACK_WEBHOOK_URL?.trim();
  if (!webhookUrl) {
    console.error("SLACK_WEBHOOK_URL is not set");
    process.exit(1);
  }
  if (!webhookUrl.startsWith("https://hooks.slack.com/")) {
    console.error("SLACK_WEBHOOK_URL must start with https://hooks.slack.com/");
    process.exit(1);
  }

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await res.text();
  if (!res.ok) {
    console.error(`Slack webhook failed (HTTP ${res.status}): ${body}`);
    process.exit(1);
  }

  console.log(`Posted Classifyre v${opts.version} release announcement to Slack.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
