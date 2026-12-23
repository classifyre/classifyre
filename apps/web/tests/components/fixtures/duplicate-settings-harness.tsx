"use client";

import * as React from "react";
import { DuplicateSettings } from "@/components/duplicates/duplicate-settings";
import { InstanceSettingsProvider } from "@/components/instance-settings-provider";
import { NamespaceProvider } from "@/components/namespace-provider";
import { ServerConfigContext } from "@/components/server-config-provider";

/** The Duplicates tab as Settings mounts it: inside a workspace. */
export function DuplicateSettingsHarness() {
  return (
    <ServerConfigContext.Provider
      value={{
        logsPersisted: false,
        fileUploadsEnabled: true,
        fileUploadsDisabledReason: null,
      }}
    >
      <InstanceSettingsProvider>
        <NamespaceProvider slug="acme">
          <DuplicateSettings />
        </NamespaceProvider>
      </InstanceSettingsProvider>
    </ServerConfigContext.Provider>
  );
}
