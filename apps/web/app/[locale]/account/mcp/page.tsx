import type { Metadata } from "next";
import { AccountMcpPage } from "@/components/mcp/account-mcp-page";
import { NO_INDEX } from "@/lib/seo-metadata";

export const metadata: Metadata = { title: "MCP connections", robots: NO_INDEX };

export default function AccountMcpRoute() {
  return <AccountMcpPage />;
}
