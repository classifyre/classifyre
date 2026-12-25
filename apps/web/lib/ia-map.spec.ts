/**
 * `ia/` describes the interface for people and AI agents. This keeps the parts
 * that go stale first equal to the code: pages, the sidebar, settings tabs.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import de from "../i18n/de.json";
import en from "../i18n/en.json";
import { outsideRoutes, workspaceRoutes } from "./workspace-routes.test-util";

const WEB = path.join(__dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(WEB, file), "utf8");

/** The cells of every table row under a `## heading`, without the header. */
function rows(markdown: string, heading: string): string[][] {
  const section = markdown.split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  if (!section) throw new Error(`No section "${heading}"`);
  return section
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .slice(2)
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim().replace(/^`(.*)`$/, "$1")),
    );
}

function label(messages: object, key: string): string {
  return key
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages) as string;
}

const map = read("ia/map.md");

describe("ia/map.md", () => {
  it.each([
    ["Pages in a workspace", workspaceRoutes()],
    ["Pages outside a workspace", outsideRoutes()],
  ])("%s lists every page, and which ones redirect", (heading, routes) => {
    const written = rows(map, heading).map(([route, type]) => ({ route, redirects: type === "redirect" }));
    expect(written.sort((a, b) => a.route!.localeCompare(b.route!))).toEqual(routes);
  });

  it("shows the sidebar as it is", () => {
    const source = read("components/app-sidebar.tsx");
    const start = source.indexOf("const NAV_GROUPS");
    const groups = source.slice(start, source.indexOf("\n];", start)).split(/labelKey: /).slice(1);
    const sidebar = groups.flatMap((group) => {
      const groupKey = /^"([^"]+)"/.exec(group)![1]!;
      return group
        .split(/titleKey: /)
        .slice(1)
        .map((item) => {
          const key = /^"([^"]+)"/.exec(item)![1]!;
          return [
            label(en, groupKey),
            label(en, key),
            label(de, key),
            /href: "([^"]+)"/.exec(item)![1]!,
            /capability: "([^"]+)"/.exec(item)?.[1] ?? "–",
          ];
        });
    });
    expect(rows(map, "Sidebar")).toEqual(sidebar);
  });

  it("lists the settings tabs in order", () => {
    const source = read("app/[locale]/[namespaceSlug]/(dashboard)/settings/page.tsx");
    const tabs = [...source.matchAll(/<TabsTrigger value="([^"]+)"[\s\S]*?t\("([^"]+)"\)/g)].map(
      ([, value, key]) => [value, label(en, key!)],
    );
    expect(rows(map, "Settings tabs").map((row) => row.slice(0, 2))).toEqual(tabs);
  });

  it("uses only the page types patterns.md explains", () => {
    const known = rows(read("ia/patterns.md"), "Page types").map(([type]) => type!.replace(/\*/g, ""));
    for (const heading of ["Pages in a workspace", "Pages outside a workspace"]) {
      for (const [, type] of rows(map, heading)) expect(known).toContain(type);
    }
  });
});

describe("ia/gaps.md", () => {
  const gaps = read("ia/gaps.md");
  const byStatus = {
    decide: rows(gaps, "Waiting for a decision"),
    open: rows(gaps, "Open"),
    fixed: rows(gaps, "Fixed"),
  };

  it("numbers every gap once", () => {
    const ids = Object.values(byStatus).flatMap((list) => list.map(([id]) => id));
    expect(ids.every((id) => /^IA-\d+$/.test(id!))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(Object.entries(byStatus))("keeps %s gaps in their own table", (status, list) => {
    for (const row of list) expect(row.at(-1)).toBe(status);
  });
});

describe("links in ia/", () => {
  it.each(fs.readdirSync(path.join(WEB, "ia")))("%s links to files that exist", (file) => {
    for (const [, target] of read(`ia/${file}`).matchAll(/\]\((?!https?:)([^)#]+)[^)]*\)/g)) {
      expect(fs.existsSync(path.join(WEB, "ia", target!))).toBe(true);
    }
  });
});
