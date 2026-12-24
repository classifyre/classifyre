import path from "node:path";
import { Config } from "@remotion/cli/config";
import { enableTailwind } from "@remotion/tailwind-v4";

Config.setEntryPoint("./src/index.ts");
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
// Steel (src/borrow/steel.tsx) is WebGL; without this a headless render has none.
Config.setChromiumOpenGlRenderer("angle");

// Every script that reaches this file runs from apps/studio.
const apps = path.resolve(process.cwd(), "..");
const shim = (name: string) => path.resolve(process.cwd(), "src/borrow", name);

/*
 * A video may film a component where it lives in apps/web
 * (`require.context` on its file, see src/borrow/README.md). That app writes
 * its imports as `@/…`, so the alias is set for it: it applies to the imports
 * of files under apps/web and to nothing else. The few modules that cannot run
 * outside Next are swapped for a stand-in from src/borrow.
 */
const borrowed = [
  {
    include: path.join(apps, "web"),
    resolve: {
      alias: {
        "@/hooks/use-translation$": shim("web-translation.ts"),
        "@": path.join(apps, "web"),
      },
    },
  },
];

Config.overrideBundlerConfig((config) => {
  // The product's theme is Tailwind v4 (`@workspace/ui/globals.css`); without
  // this the shared components render unstyled.
  const styled = enableTailwind(config);
  return {
    ...styled,
    resolve: {
      ...styled.resolve,
      alias: {
        ...styled.resolve?.alias,
        // The steel scenes of the website (src/borrow/steel.tsx).
        "@site/src/components/poster/machine$": shim("steel-machine.ts"),
        "@site": path.join(apps, "marketing"),
      },
    },
    module: {
      ...styled.module,
      rules: [...(styled.module?.rules ?? []), ...borrowed],
    },
    // The studio preview names an imported file after its path. Mr. Fyre's
    // sprites live outside this app (`../../blender`), and a name that climbs
    // out of the bundle cannot be fetched: he would be missing from the
    // preview and present in the render. Name files by their content instead.
    output: { ...styled.output, assetModuleFilename: "[name]-[hash][ext]" },
  };
});
