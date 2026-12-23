"use client";

import * as React from "react";
import { CleanupCard } from "@/components/maintenance/cleanup-card";
import {
  DEFAULT_SERVER_CONFIG,
  ServerConfigContext,
} from "@/components/server-config-provider";
import { InstanceSettingsProvider } from "@/components/instance-settings-provider";

/**
 * Drives the card the way the settings page does: demo mode off everywhere,
 * instance settings loading from the (stubbed) API like production.
 */
export function CleanupCardHarness() {
  return (
    <ServerConfigContext.Provider
      value={{ ...DEFAULT_SERVER_CONFIG, logsPersisted: false }}
    >
      <InstanceSettingsProvider>
        <CleanupCard />
      </InstanceSettingsProvider>
    </ServerConfigContext.Provider>
  );
}
