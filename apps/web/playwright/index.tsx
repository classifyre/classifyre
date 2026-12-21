import * as React from "react";
import { beforeMount } from "@playwright/experimental-ct-react/hooks";
import { InstanceSettingsProvider } from "@/components/instance-settings-provider";

/**
 * `pathname`: the route the component is mounted on (`/` without it).
 * `search`: its query parameters, as `useSearchParams` gives them.
 */
export type HooksConfig = { pathname?: string; search?: string };

beforeMount<HooksConfig>(async ({ App, hooksConfig }) => {
  const ct = window as { __ctPathname?: string; __ctSearch?: string };
  ct.__ctPathname = hooksConfig?.pathname;
  ct.__ctSearch = hooksConfig?.search;
  return (
    <InstanceSettingsProvider>
      <App />
    </InstanceSettingsProvider>
  );
});
