import type { NotificationResponseDto } from "@workspace/api-client";

export const SEVERITY_BADGE_VARIANT: Record<
  NotificationResponseDto["severity"],
  "critical" | "high" | "medium" | "low" | "info"
> = {
  CRITICAL: "critical",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
  INFO: "info",
};

export function formatEnumLabel(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}

/** A page of this app: a browser reads `//host` and `/\host` as other sites. */
export function isAppPath(path: string | null | undefined): path is string {
  return typeof path === "string" && /^\/(?![/\\])\P{Cc}*$/u.test(path);
}
