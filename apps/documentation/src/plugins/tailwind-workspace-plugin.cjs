const path = require("node:path");

const repoRoot = path.resolve(__dirname, "../../../..");
const workspaceDirs = [
  path.join(repoRoot, "packages/ui/src"),
  path.join(repoRoot, "packages/schemas/src"),
  path.join(repoRoot, "packages/case-board/src"),
];

/**
 * Integrates Tailwind CSS v4 (@tailwindcss/postcss) with Docusaurus 3.10
 * and ensures Rspack/Webpack transpiles monorepo TypeScript packages under packages/*.
 */
module.exports = function tailwindWorkspacePlugin() {
  return {
    name: "classifyre-tailwind-workspace-plugin",
    configurePostCss(postcssOptions) {
      postcssOptions.plugins.push(require("@tailwindcss/postcss"));
      return postcssOptions;
    },
    configureWebpack(config) {
      // Allow Docusaurus's JS/TS loader (SWC / Babel) to compile TS/TSX inside workspace packages
      if (config.module && Array.isArray(config.module.rules)) {
        for (const rule of config.module.rules) {
          if (
            rule &&
            typeof rule === "object" &&
            rule.test instanceof RegExp &&
            (rule.test.test("file.tsx") || rule.test.test("file.ts"))
          ) {
            if (typeof rule.exclude === "function") {
              const origExclude = rule.exclude;
              rule.exclude = (filePath) => {
                if (workspaceDirs.some((dir) => filePath.startsWith(dir))) {
                  return false;
                }
                return origExclude(filePath);
              };
            } else if (rule.exclude) {
              const prevExclude = rule.exclude;
              rule.exclude = (filePath) => {
                if (workspaceDirs.some((dir) => filePath.startsWith(dir))) {
                  return false;
                }
                if (prevExclude instanceof RegExp) {
                  return prevExclude.test(filePath);
                }
                return false;
              };
            }
          }
        }
      }

      return {
        resolve: {
          alias: {
            "@": path.resolve(__dirname, ".."),
          },
        },
      };
    },
  };
};
