import * as React from "react";
import { beforeMount } from "@playwright/experimental-ct-react/hooks";
import { InstanceSettingsProvider } from "@/components/instance-settings-provider";

/** `pathname`: the route the component is mounted on (`/` without it). */
export type HooksConfig = { pathname?: string };

beforeMount<HooksConfig>(async ({ App, hooksConfig }) => {
  (window as { __ctPathname?: string }).__ctPathname = hooksConfig?.pathname;
  return (
    <InstanceSettingsProvider>
      <App />
    </InstanceSettingsProvider>
  );
});
