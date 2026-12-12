import { helmChartRef } from "./site-links";
import { softwareVersion } from "./software-version";

/**
 * The Helm command the marketing site and the docs home quote, one line each.
 * `iam.appUrl` is the one value the chart cannot do without. Rendered by
 * scripts/check-helm-commands.mjs, which reads the strings below.
 */
export const helmInstallLines = [
  "helm install classifyre \\",
  `  ${helmChartRef} \\`,
  "  --namespace classifyre --create-namespace \\",
  `  --version ${softwareVersion} \\`,
  "  --set iam.appUrl=https://classifyre.example.com",
];
