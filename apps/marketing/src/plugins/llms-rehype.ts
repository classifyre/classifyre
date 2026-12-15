/**
 * Cleans the built HTML before @signalwire/docusaurus-plugin-llms-txt turns
 * it into Markdown (`beforeDefaultRehypePlugins`). The marketing and the
 * documentation site each have this file; keep the two copies identical.
 *
 * - Links to other pages become absolute URLs of the HTML page. The plugin's
 *   own rewrite to `.md` doubles a base path and appends `.md` after the
 *   trailing slash (`/de/de/support/.md`); the canonical page is also what an
 *   assistant should cite. `basePath` (the in-app docs under /docs/) is cut
 *   off, so links name the public site.
 * - Text in stacked blocks gets a space between the blocks, so "Deploy in
 *   minutes." and "Scale on your cluster." do not run together in a heading.
 * - Code drawn as one block per line keeps its line breaks.
 * - Comments React leaves between text nodes, heading "#" links, aria-hidden
 *   elements and controls (buttons, inputs) are dropped.
 */

type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
};

const DROP_TAGS = new Set([
  "button",
  "input",
  "select",
  "svg",
  "noscript",
  "style",
  "script",
]);
const SPACED_PARENTS = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "td",
  "th",
  "a",
  "li",
  "dt",
  "dd",
  "summary",
  "figcaption",
]);
const BLOCK_TAGS = new Set([
  "div",
  "p",
  "section",
  "header",
  "footer",
  "ul",
  "ol",
  "li",
  "br",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);

function classes(node: Node): string[] {
  const value = node.properties?.className;
  return Array.isArray(value)
    ? value.map(String)
    : typeof value === "string"
      ? value.split(/\s+/)
      : [];
}

function isBlockish(node: Node): boolean {
  if (node.type !== "element") return false;
  if (BLOCK_TAGS.has(node.tagName ?? "")) return true;
  const list = classes(node);
  return (
    list.includes("block") || list.includes("flex") || list.includes("grid")
  );
}

function shouldDrop(node: Node): boolean {
  if (node.type === "comment") return true;
  if (node.type !== "element") return false;
  if (DROP_TAGS.has(node.tagName ?? "")) return true;
  // The "#" link Docusaurus puts after each heading.
  if (node.tagName === "a" && classes(node).includes("hash-link")) return true;
  const hidden = node.properties?.ariaHidden;
  return hidden === true || hidden === "true";
}

/** Where a node sits: in running text that needs spaces between blocks, or in code that needs line breaks. */
type Context = "flow" | "spaced" | "code";

export default function llmsRehype(options: {
  origin: string;
  basePath?: string;
}) {
  const origin = options.origin.replace(/\/$/, "");
  const basePath = (options.basePath ?? "/").replace(/\/$/, "");

  function visit(node: Node, context: Context): void {
    if (!node.children) return;
    node.children = node.children.filter((child) => !shouldDrop(child));

    if (node.tagName === "a" && typeof node.properties?.href === "string") {
      const href = node.properties.href;
      if (href.startsWith("/") && !href.startsWith("//")) {
        const path =
          basePath && href.startsWith(`${basePath}/`)
            ? href.slice(basePath.length)
            : href;
        node.properties.href = `${origin}${path}`;
      }
    }

    const inner: Context =
      context === "code" || node.tagName === "pre"
        ? "code"
        : context === "spaced" || SPACED_PARENTS.has(node.tagName ?? "")
          ? "spaced"
          : "flow";
    if (inner !== "flow") {
      // Code lines rendered as one block each (the docker run box) need a
      // line break; text in stacked blocks needs a space. A <br> already is one.
      const separator = inner === "code" ? "\n" : " ";
      const out: Node[] = [];
      node.children.forEach((child, index) => {
        const previous = node.children![index - 1];
        if (
          previous &&
          child.tagName !== "br" &&
          previous.tagName !== "br" &&
          (isBlockish(child) || isBlockish(previous))
        ) {
          out.push({ type: "text", value: separator });
        }
        out.push(child);
      });
      node.children = out;
    }
    for (const child of node.children) visit(child, inner);
  }

  return (tree: Node) => {
    visit(tree, "flow");
  };
}
