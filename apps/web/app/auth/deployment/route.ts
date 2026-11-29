import { NextResponse } from "next/server";
import { deploymentInfo } from "@/lib/deployment-info";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read by the "How to update" dialog. Under `/auth/` because that prefix is
 * already served by this app as it is (no locale rewrite, no proxy).
 */
export function GET() {
  return NextResponse.json(deploymentInfo(process.env), {
    headers: { "Cache-Control": "no-store" },
  });
}
